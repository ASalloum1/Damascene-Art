"""Automatic component and surface routing. No clean data or manual annotations."""

import json
from pathlib import Path
import cv2 as cv
import numpy as np
from local import sha, write_image, verify
from .front import recover

cfg = json.loads(Path(__file__).with_name("config.json").read_text())


def read_candidate(path, version, image_hash, mask_hash, photo, mask):
    report = json.loads((path / "report.json").read_text())
    f = path / "restored.png"
    if (
        report["version"] != version
        or report["image_sha256"] != image_hash
        or report["mask_sha256"] != mask_hash
        or sha(f) != report["restored_sha256"]
    ):
        raise ValueError("Candidate belongs to another run or was altered")
    im = cv.imread(str(f))
    src = cv.imread(str(path / "restored_source.png"), -1)
    left = cv.imread(str(path / "unresolved_final.png"), 0)
    verify(photo, mask, im)
    if (
        src is None
        or src.shape != mask.shape
        or src[~mask].any()
        or left is None
        or not np.array_equal(left > 0, mask & (src == 0))
        or not np.all(im[left > 0] == 127)
        or int((left > 0).sum()) != report["unresolved_pixels"]
    ):
        raise ValueError("Inconsistent candidate masks")
    return im, src, report


def quality(obs, mask, region, image, src):
    # Compare only visible-to-restored transitions. Never score the neutral placeholder.
    take = region & (src > 0)
    if not take.any():
        return None
    cover = float(take.sum() / region.sum())
    x, y, b, h = cv.boundingRect(np.uint8(region))
    roi = np.s_[max(0, y - 6) : y + h + 6, max(0, x - 6) : x + b + 6]
    active = take[roi]
    known = ~mask[roi]
    base = obs[roi]
    a = base.copy()
    a[active] = image[roi][active]
    gray = cv.cvtColor(a, cv.COLOR_BGR2GRAY)
    edge = cv.Canny(gray, 50, 130) > 0
    kernel = np.ones((3, 3), "uint8")
    inside = cv.erode(np.uint8(active), kernel) > 0
    outside = cv.erode(np.uint8(known), kernel) > 0

    def band(side):
        return side & (cv.dilate(np.uint8(~side), np.ones((5, 5), "uint8")) > 0)

    def matched(side, other):
        e = (
            band(side)
            & edge
            & (cv.dilate(np.uint8(other), np.ones((11, 11), "uint8")) > 0)
        )
        hits = e & (cv.dilate(np.uint8(other & edge), np.ones((9, 9), "uint8")) > 0)
        return int(hits.sum()), int(e.sum())

    hits, count = np.sum([matched(inside, outside), matched(outside, inside)], axis=0)
    continuity = float((hits + 4) / (count + 8))
    steps = []
    for axis in (0, 1):
        for direction in [-1, 1]:
            use = active & np.roll(known, direction, axis)
            idx = [slice(None)] * 2
            idx[axis] = 0 if direction == 1 else -1
            use[tuple(idx)] = False
            if use.any():
                steps.append(
                    abs(a[use].astype(float) - np.roll(a, direction, axis)[use]).mean(1)
                )
    jump = float(np.median(np.concatenate(steps))) if steps else None
    tone = 0.5 if jump is None else float(np.exp(-jump / 45.0))
    score = (
        cfg["coverage_weight"] * cover
        + cfg["edge_weight"] * continuity
        + cfg["tone_weight"] * tone
    )
    return dict(
        coverage=cover,
        edge_proximity=continuity,
        edge_samples=int(count),
        median_jump=jump,
        score=score,
    )


def select(options):
    if not options:
        return 0
    if len(options) == 1:
        return next(iter(options))
    # Do not discard a complete, accepted component for a small fragment.
    full = [v for v, r in options.items() if r["coverage"] == 1]
    if len(full) == 1:
        return full[0]
    a, b = options[124], options[125]
    if abs(a["score"] - b["score"]) < cfg["tie_margin"]:
        return 125 if b["coverage"] > a["coverage"] else 124
    return max(options, key=lambda k: options[k]["score"])


def finish(image, mask_file, single, dual, dest):
    photo = cv.imread(str(image))
    mask = cv.imread(str(mask_file), 0) > 0
    ih, mh = sha(image), sha(mask_file)
    obs = photo.copy()
    obs[mask] = 127
    variants = {
        i: read_candidate(p, v, ih, mh, photo, mask)
        for i, p, v in [(124, single, "1.24"), (125, dual, "1.25")]
    }
    zones = cv.imread(str(dual / "labels.png"), 0)
    if (
        zones is None
        or zones.shape != mask.shape
        or zones[~mask].any()
        or not np.isin(zones, [0, 1, 2]).all()
    ):
        raise ValueError("Invalid ownership")
    pair = variants[125][2]["faces"]
    if any(
        int((zones == i).sum()) != pair.get(n, {}).get("pixels", 0)
        for i, n in [(1, "lid"), (2, "front")]
    ):
        raise ValueError("Inconsistent face assignment")
    out = obs.copy()
    route = np.zeros_like(zones)
    source = np.zeros_like(zones)
    regions = []
    for label in [1, 2] if pair else [0]:
        n, components, stats, _ = cv.connectedComponentsWithStats(
            np.uint8(mask & (zones == label))
        )
        for j in range(1, n):
            x, y, b, h, size = map(int, stats[j])
            region = components == j
            options = {}
            for v, (im, src, _) in variants.items():
                # On a confirmed front only use transfers validated on that front.
                if label == 2 and v == 124:
                    continue
                q = quality(obs, mask, region, im, src)
                if q is not None:
                    options[v] = q
            choice = select(options)
            regions.append(
                dict(
                    surface=["single_or_unknown", "lid", "front"][label],
                    bbox=[x, y, b, h],
                    pixels=size,
                    candidates=options,
                    choice=choice,
                )
            )
            if choice:
                im, src, _ = variants[choice]
                take = region & (src > 0)
                out[take] = im[take]
                route[take] = choice
                source[take] = src[take]
    extra = {"reason": "dual_geometry_confirmed"}
    if not pair:
        prior = next(single.rglob("baseline_1_17/report.json"), None)
        rescue, extra = recover(
            obs, mask, route > 0, json.loads(prior.read_text()) if prior else {}, cfg
        )
        if rescue is not None:
            im, take, target, _ = rescue
            if route[take].any() or (take & ~target).any():
                raise ValueError("Secondary front overwrote prior")
            out[take] = im[take]
            route[take] = 126
            source[take] = 21
            zones[target] = 2
            regions.append(
                dict(
                    surface="front_recovery",
                    pixels=int(target.sum()),
                    choice=126,
                    filled=int(take.sum()),
                )
            )
    left = mask & (route == 0)
    if (
        route[~mask].any()
        or not np.array_equal(source > 0, route > 0)
        or not np.all(out[left] == 127)
    ):
        raise ValueError("Invalid composition")
    for name, value in [
        ("restored", out),
        ("restored_source", source),
        ("route", route),
        ("labels", zones),
        ("unresolved_final", np.uint8(left) * 255),
    ]:
        write_image(dest / (name + ".png"), value)
    verify(photo, mask, cv.imread(str(dest / "restored.png")))
    return dict(
        version=cfg["version"],
        status=(
            ("partial" if left.any() else "complete") if route.any() else "needs_review"
        ),
        whole_box_eligibility="unknown",
        coverage=float((route > 0).sum() / mask.sum()),
        outside_changed=0,
        unresolved_pixels=int(left.sum()),
        mask_pixels=int(mask.sum()),
        regions=regions,
        secondary_front=extra,
        route_pixels={
            str(i): int((route[mask] == i).sum()) for i in [0, 124, 125, 126]
        },
        source_key="Read route.png with restored_source.png. 124 and 125 use original source maps. 126 is verified front reflection. 0 is unresolved or outside.",
        inputs={str(i): r["restored_sha256"] for i, (_, _, r) in variants.items()},
        image_sha256=ih,
        mask_sha256=mh,
        restored_sha256=sha(dest / "restored.png"),
    )
