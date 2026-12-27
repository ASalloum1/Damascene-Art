"""One restoration in its own process: `python -I -B app/worker.py <jobdir>`.

The job folder holds `photo`, `mask.png` and optionally `corners.json`. The answer is
`response.json` and, when the code is `ready`, `restored.png`. Whoever starts the
worker sets TMPDIR and the thread limits, stops it when it takes too long, and deletes
the job folder. `--probe` loads the engine and prints its version and build.
"""

import json
import os
import sys
import time
import traceback
from pathlib import Path

import cv2 as cv
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "engine"))
import active

# Lengths below are in pixels of a photo this long. They grow with a longer one.
SIDE = 1120
# How many pixels the painted damage grows before the work starts. A mask painted on a
# phone-sized preview misses the outermost damaged pixels. The engine can also miss a
# pattern at one width and find it at another, so the rest are second tries. The wider one
# goes first: it is the one that most often helped.
WIDTHS = (4, 8, 2)
# No further width when the job has run this many seconds, so that it ends within the time limit.
# A try at the smaller size is shorter, so it may start later.
LAST_TRY, LAST_SMALL_TRY = 240, 360
# How often the engine gets the damage before the search for the lid.
LOOKS = 3
# The engine refuses more than 64 separate marks.
MAX_MARKS = 60

CODES = {"area_limit": "damage_too_large", "uncertain_area": "damage_too_large"}
# Nothing found to copy from. Another width may help, and then a smaller photo.
TRY_AGAIN = ("no_match", "boundary", "partial")
# The engine may leave damaged pixels grey. They are closed from both sides, so what counts
# is how deep the deepest one lies. Up to SLIT nobody sees it. Up to MAX_GAP it is a small
# smear, taken when no other width leaves less. Anything deeper is a hole, not a result.
SLIT, MAX_GAP = 4, 7
# From this share of the lid on, a hole says that too much of the pattern is missing. Below
# it, that this photo does not show the pattern well enough.
LARGE = 0.10
# How deep a middle has to be lost on every side of the lid, as a part of its shorter side, before
# a star from another box goes there first. The engine does not refuse such a middle each time:
# it can also fill it with something that no box has.
LOST = 0.05
# The largest share of the lid that may be gone for such a star. That is more than the engine
# takes, because it does not have to continue anything over the star's place.
MOST = 0.45


class Refused(Exception):
    def __init__(self, reason, code=None, share=None):
        super().__init__(reason)
        self.reason, self.code, self.share = reason, code, share


def scaled(length, shape):
    return round(length * max(1, max(shape[:2]) / SIDE))


def widen(mask, width):
    size = 2 * width + 1
    wide = cv.dilate(np.uint8(mask), cv.getStructuringElement(cv.MORPH_ELLIPSE, (size, size)))
    count, labels, stats, _ = cv.connectedComponentsWithStats(wide)
    if count - 1 <= MAX_MARKS:
        return wide > 0
    # Stray specks beside the strokes may go. A cloud of dots is not a painted damage.
    order = np.argsort(-stats[1:, cv.CC_STAT_AREA]) + 1
    kept = np.isin(labels, order[:MAX_MARKS])
    if kept.sum() < 0.98 * wide.sum():
        raise Refused("too_many_marks", "image_unsuitable")
    return kept


def read(job):
    photo = cv.imread(str(job / "photo"))
    if photo is None:
        raise Refused("invalid_image", "image_unsuitable")
    mask = cv.imread(str(job / "mask.png"), cv.IMREAD_GRAYSCALE)
    if mask is None or mask.shape != photo.shape[:2]:
        raise Refused("invalid_mask", "error")
    mask = mask >= 128
    if not mask.any():
        raise Refused("missing_mask", "error")
    marked = job / "corners.json"
    return photo, mask, json.loads(marked.read_text()) if marked.exists() else None


def restore(photo, mask, corners, work, stars=None):
    """A star over a lost middle and the engine for the other damage, else the engine alone."""
    start = time.monotonic()
    laid, facts = with_star(photo, mask, corners, stars) if stars else (None, None)
    if laid and laid.lost > LOST:
        rest = widen(mask, scaled(WIDTHS[0], mask.shape)) & ~laid.hole
        if not rest.any():
            return laid.picture, facts
        return by_engine(laid.picture, rest, corners, work, start)[0], facts
    try:
        return by_engine(photo, mask, corners, work, start)
    except Refused as no:
        alone = laid and not (widen(mask, scaled(WIDTHS[0], mask.shape)) & ~laid.hole).any()
        if not alone or no.reason not in TRY_AGAIN:
            raise
        return laid.picture, facts


def with_star(photo, mask, corners, folder):
    """The photo with a star over its lost middle, and what to say about it."""
    import lid
    import middle

    try:
        damage = widen(mask, scaled(WIDTHS[0], mask.shape))
        face = lid.from_corners(mask.shape, corners) if corners else lid.shown(photo, damage)
        if face is None or middle.hole_in_the_middle(damage, face) is None:
            return None, None
        share, _ = lid.lost_share(photo, lid.cut(damage, face), face)
        if share is None or share > MOST:
            return None, None
        laid = middle.lay(photo, damage, face, *middle.read(folder))
    except Refused:
        return None, None
    except Exception:
        # The engine may still do without a star, or it says what is wrong.
        traceback.print_exc()
        return None, None
    if laid is None:
        return None, None
    own = 1 - laid.left.sum() / damage.sum()
    return laid, dict(detail="star", coverage=float(own), damage_share=share)


def by_engine(photo, mask, corners, work, start):
    """The best result at the photo's size, else at SIDE, else the first reason why there is none."""
    try:
        return tries(photo, mask, corners, work / "full", WIDTHS, start + LAST_TRY)[:2]
    except Refused as no:
        if no.reason in TRY_AGAIN and max(mask.shape) > SIDE:
            try:
                return smaller(photo, mask, corners, work / "small", start + LAST_SMALL_TRY)
            except Refused:
                pass
        raise


def smaller(photo, mask, corners, work, deadline):
    """Damage that the engine cannot complete in a large photo can succeed in a smaller one.
    The result is less sharp, so this is the last resort, and at two widths only: it makes
    everybody in the line wait."""
    scale = SIDE / max(mask.shape)
    size = tuple(round(length * scale) for length in mask.shape[::-1])
    small = cv.resize(photo, size, interpolation=cv.INTER_AREA)
    # Every pixel that holds some damage counts.
    damage = cv.resize(np.float32(mask), size, interpolation=cv.INTER_AREA) > 0
    corners = corners and [[x * scale, y * scale] for x, y in corners]
    result, facts, _, changed = tries(
        small, damage, corners, work, (WIDTHS[0], WIDTHS[-1]), deadline
    )
    full = mask.shape[::-1]
    changed = cv.resize(np.uint8(changed), full, interpolation=cv.INTER_NEAREST) > 0
    out = photo.copy()
    out[changed] = cv.resize(result, full, interpolation=cv.INTER_CUBIC)[changed]
    return out, facts


def tries(photo, mask, corners, work, widths, deadline):
    """The best attempt over the mask's widths, or the first reason why there is none."""
    best = refusal = None
    for width in widths:
        folder = work / f"width-{width}"
        folder.mkdir(parents=True)
        try:
            wide = widen(mask, scaled(width, mask.shape))
            found = attempt(photo, wide, corners, folder)
            if found[2] <= scaled(SLIT, photo.shape):
                return found
            if best is None or found[2] < best[2]:
                best = found
            refusal = refusal or Refused("partial")
        except Refused as no:
            refusal = refusal or no
        if refusal.reason not in TRY_AGAIN or time.monotonic() > deadline:
            break
    if best is None:
        raise refusal
    return best


def attempt(photo, mask, corners, work):
    """The restored photo, what the engine says about it, how deep its deepest gap was, and
    which pixels it changed."""
    import lid

    if corners is None:
        # The engine knows the lid and the sides of a box, and damage on several of them. So it
        # decides first, on the damage as it is painted. A few pixels over the box's outline are
        # enough to make it refuse, and the widening alone can add them: then without those. The
        # damage hides some of the outline, so the next look can place it a little differently.
        damage = mask
        for look in range(LOOKS):
            if look:
                damage = lid.on_sides(photo, damage)
            if damage is None:
                break
            try:
                return run(photo, damage, work / f"box-{look}")
            except Refused as no:
                if no.reason != "geometry":
                    raise
    try:
        job = lid.prepare(photo, mask, corners)
    except lid.Refused as no:
        raise Refused(no.reason, share=no.share)
    with lid.known(job.face):
        return run(photo, job.mask, work / "lid", job.share)


def run(photo, mask, work, share=None):
    # The engine takes damage as pure black paint in a lossless picture.
    work.mkdir()
    painted = photo.copy()
    painted[mask] = 0
    files = work / "painted.png", work / "damage.png"
    for path, picture in zip(files, (painted, np.uint8(mask) * 255)):
        if not cv.imwrite(str(path), picture):
            raise OSError("Cannot write " + path.name)
    dest = work / "result"
    report = active.run("restore", *files, dest, synthetic=True, painted=True)
    if share is None:
        # Known for damage on one face: the lid, or the side when the photo shows only that.
        share = report.get("area", {}).get("estimated_face_fraction")
    if report["code"]:
        raise Refused(report["code"], share=share)
    result = cv.imread(str(dest / "restored.png"))
    gaps = mask & (cv.imread(str(dest / "unresolved_final.png"), 0) > 0)
    gap = deepest(gaps)
    if gap > scaled(MAX_GAP, photo.shape):
        raise Refused("partial", share=share)
    facts = dict(detail=report["status"], coverage=report["coverage"], damage_share=share)
    return closed(photo, mask, result, gaps), facts, gap, mask


def deepest(gaps):
    # Zeros around the picture, so that a gap on its edge has a depth too.
    return cv.distanceTransform(np.uint8(np.pad(gaps, 1)), cv.DIST_L2, 5).max()


def closed(photo, mask, result, gaps):
    """The photo with the result on the damage, and what is left of the gaps smeared shut."""
    if gaps.any():
        result = cv.inpaint(result, np.uint8(gaps) * 255, 3, cv.INPAINT_TELEA)
    out = photo.copy()
    out[mask] = result[mask]
    return out


def process(job):
    cv.setNumThreads(2)
    work = job / "tmp"
    work.mkdir(exist_ok=True)
    os.environ["MOSAIC_RESULTS"] = str(work / "results")
    answer = dict(
        code="ready", detail=None, coverage=None, damage_share=None, width=None, height=None
    )
    corners = None
    # The engine has a way of its own to borrow a middle, from a folder of this name. It lays it
    # as it is, in the other box's colours, so it does not get the folder.
    stars = os.environ.pop("MOSAIC_ORNAMENTS_DIR", None)
    try:
        active.load()
        photo, mask, corners = read(job)
        answer.update(width=photo.shape[1], height=photo.shape[0])
        out, facts = restore(photo, mask, corners, work, stars and Path(stars))
        answer.update(facts)
        if not cv.imwrite(str(job / "restored.png"), out):
            raise OSError("Cannot write the result")
    except Refused as no:
        code = no.code or CODES.get(no.reason, "image_unsuitable")
        # Marked corners may help, unless they were already given.
        if no.reason == "geometry" and corners is None:
            code = "corners_not_found"
        if no.reason == "partial" and no.share and no.share > LARGE:
            code = "damage_too_large"
        answer.update(code=code, detail=no.reason, damage_share=no.share)
    except Exception as err:
        traceback.print_exc()
        mixed = isinstance(err, active.ReleaseError)
        answer.update(code="error", detail="engine_mismatch" if mixed else "processing")
    return dict(answer, **active.identity())


def main(arguments):
    if arguments == ["--probe"]:
        active.load()
        print(json.dumps(active.identity()))
        return
    job = Path(arguments[0]).resolve()
    (job / "response.json").write_text(json.dumps(process(job)))


if __name__ == "__main__":
    main(sys.argv[1:])
