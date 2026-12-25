"""Append a symmetric design option. Retain the verified v1.27 baseline and the conservative composite."""

from pathlib import Path
import json
import cv2 as cv
import numpy as np
from local import sha, verify, write_image
from adaptive.seam import repair
from .detect import detect, extended
from .render import synthesize


def jump(image, old, wood):
    values = []
    for axis in (0, 1):
        cut = (
            np.diff(old, axis=axis)
            & np.take(wood, range(1, wood.shape[axis]), axis=axis)
            & np.take(wood, range(wood.shape[axis] - 1), axis=axis)
        )
        if cut.any():
            values.append(np.abs(np.diff(np.float32(image), axis=axis)[cut]).mean(1))
    return float(np.concatenate(values).mean()) if values else None


def propose(photo, mask, pending, prior, meta):
    raw = photo.copy()
    raw[mask] = 127
    geom, why = detect(raw, mask, pending)
    if geom is None and why == "no_pending_pair":
        return why
    ans = None
    if geom is not None:
        ans, why = synthesize(raw, mask, mask, geom)
    if ans is None and why in ("no_inset", "weak_rotation_or_rail", "off_axis_unit"):
        fallback = extended(raw, mask, pending)
        if fallback is not None:
            geom = fallback
            ans, why = synthesize(raw, mask, mask, geom)
            meta["extended_frame"] = True
    if ans is None:
        return why
    values, source, detail = ans
    changed = source > 0
    if np.any(changed & ~mask) or not np.array_equal(changed, geom[0]):
        return "incomplete_pair"
    out = prior.copy()
    out[changed] = values[changed]
    wood = source == 32
    depth = cv.distanceTransform(np.uint8(mask), cv.DIST_L2, 5)
    out = repair(out, mask, wood, depth, detail["units"][0]["radius"])
    keep = out.copy()
    old = changed & ~pending
    keep[old] = prior[old]
    before = jump(keep, old, wood)
    after = jump(out, old, wood)
    # Reblend only prior low-contrast wood patches when doing so reduces the
    # discontinuity. Never replace a previously proposed ornament by this step.
    revise = False
    if old.any():
        grey = cv.cvtColor(prior, cv.COLOR_BGR2GRAY)[old]
        revise = bool(
            wood[old].mean() >= 0.98
            and not (source[old] == 33).any()
            and np.ptp(np.percentile(grey, [1, 99])) < 65
            and before is not None
            and after < 0.88 * before
        )
        if not revise:
            out = keep.copy()
            source[old] = 0
    meta.update(
        geometry=detail,
        interpretation="Proposed repetition of a visible unit. Identity of missing motifs unverified.",
        join_before=before,
        join_after=after,
        reblend_wood=revise,
    )
    return out, source, keep


def finish(image, mask_file, prev, dest):
    old = json.loads((prev / "report.json").read_text())
    if (
        old["version"] != "1.27"
        or sha(image) != old["image_sha256"]
        or sha(mask_file) != old["mask_sha256"]
        or sha(prev / "restored.png") != old["restored_sha256"]
    ):
        raise ValueError("baseline mismatch")
    photo = cv.imread(str(image))
    mask = cv.imread(str(mask_file), 0) > 0
    before = cv.imread(str(prev / "restored.png"))
    verify(photo, mask, before)
    route = cv.imread(str(prev / "route.png"), 0)
    src = cv.imread(str(prev / "restored_source.png"), -1)
    pending = mask & (route == 0)
    if (
        pending.sum() != old["unresolved_pixels"]
        or not np.array_equal(src > 0, route > 0)
        or route[~mask].any()
    ):
        raise ValueError("baseline source mismatch")
    out = before.copy()
    meta = dict(
        version="1.28",
        image_sha256=sha(image),
        mask_sha256=sha(mask_file),
        whole_box_eligibility="unknown",
        baseline_sha256=old["restored_sha256"],
        previous_coverage=old["coverage"],
        source_key="route 128 = proposed repetition. 32 wood, 33 local tile, 34 inlay strip. Earlier labels retained elsewhere.",
    )
    ans = (
        propose(photo, mask, pending, before, meta)
        if pending.any()
        else "previous_complete"
    )
    if isinstance(ans, str):
        meta["decision"] = ans
    else:
        out, codes, keep = ans
        verify(before, pending, keep)
        write_image(dest / "preserve_previous.png", keep)
        take = codes > 0
        src[take] = codes[take]
        route[take] = 128
        meta["decision"] = "proposed_local_repeat"
    left = mask & (route == 0)
    verify(photo, mask, out)
    for name, value in [
        ("restored", out),
        ("restored_source", src),
        ("route", route),
        ("unresolved_final", np.uint8(left) * 255),
    ]:
        write_image(dest / (name + ".png"), value)
    final = cv.imread(str(dest / "restored.png"))
    verify(photo, mask, final)
    if not np.array_equal(final, out):
        raise IOError("PNG verification failed")
    meta.update(
        restored_sha256=sha(dest / "restored.png"),
        coverage=1 - float(left.sum() / mask.sum()),
        mask_pixels=int(mask.sum()),
        unresolved_pixels=int(left.sum()),
        outside_changed=0,
        previous_changed=int(((~pending) & np.any(out != before, axis=2)).sum()),
        added=int((pending & (route == 128)).sum()),
        status=(
            "complete"
            if not left.any()
            else "partial" if route.any() else "needs_review"
        ),
    )
    (dest / "report.json").write_text(json.dumps(meta, allow_nan=False, indent=2))
    return meta
