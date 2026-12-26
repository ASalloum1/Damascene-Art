"""Append accepted same-image translations to a verified v1.28 result."""

import json
import cv2 as cv, numpy as np
from local import sha, verify, write_image
from adaptive.seam import repair
from .propose import propose
from .detect import cfg


def seam(a, part):
    diffs = []
    for axis in (0, 1):
        m = np.diff(part, axis=axis)
        if m.any():
            diffs.append(np.abs(np.diff(a.astype("f"), axis=axis)[m]).mean(1))
    return float(np.mean(np.concatenate(diffs))) if diffs else 0.0


def apply(photo, mask, prior, route, source):
    out = prior.copy()
    keep = prior.copy()
    pending = mask & (route == 0)
    codes = np.zeros(mask.shape, "uint8")
    results = []
    audit = {}
    n, cc, stat, _ = cv.connectedComponentsWithStats(mask.astype("uint8"))
    for i in range(1, n):
        x, y, w, h, area = [int(v) for v in stat[i]]
        zone = cc == i
        left = zone & pending
        count = int(left.sum())
        info = dict(id=i, pending=count, pixels=area)
        results.append(info)
        if not count:
            info["decision"] = "previous_complete"
            continue
        if count < max(256, cfg["min_unresolved"] * area) or min(w, h) < 22:
            info["decision"] = "insufficient_gap"
            continue
        if area > 780000 or w * h > 1500000 or max(w, h) > 1800:
            info["decision"] = "memory_guard"
            continue
        ans = propose(photo, mask, zone, info)
        if ans is None:
            info["decision"] = "no_verified_translation"
            continue
        roi, target, rgb, ids, maps = ans
        chosen = info["attempts"][-1]
        z = zone[roi][target]
        new = left[roi][target]
        patch = prior[roi][target]
        # Verify the full 4x4 bicubic source footprint against every hole.
        allowed = cv.erode(
            (~mask).astype("uint8"),
            np.ones((5, 5), "uint8"),
            borderType=cv.BORDER_CONSTANT,
            borderValue=0,
        )
        if not np.all(cv.remap(allowed, maps, None, cv.INTER_NEAREST)[z]):
            raise ValueError("invalid translation source")
        candidate = patch.copy()
        candidate[z] = rgb[z]
        depth = cv.distanceTransform(z.astype("uint8"), cv.DIST_L2, 5)
        candidate = repair(
            candidate, mask[roi][target], z, depth, np.linalg.norm(chosen["period"])
        )
        safe = patch.copy()
        safe[new] = candidate[new]
        keep[roi][target][new] = safe[new]
        old = z & ~new
        before = seam(safe, old)
        after = seam(candidate, old)
        # Revisit a minority of previous proposals only for a measurable seam improvement.
        revise = bool(
            0 < old.sum() <= 0.30 * area
            and after < 0.82 * before
            and seam(candidate, z) <= seam(safe, z) + 1
        )
        use = z if revise else new
        out[roi][target][use] = candidate[use]
        codes[roi][target][use] = ids[use]
        route[roi][target][use] = 129
        source[roi][target][use] = 35
        dest = np.stack(np.where(use)[::-1], axis=1)
        dest += np.array(
            [roi[1].start + target[1].start, roi[0].start + target[0].start]
        )
        audit[str(i) + "_xy"] = dest
        audit[str(i) + "_source_xy"] = maps[use]
        info.update(
            decision="translation",
            before=before,
            after=after,
            revised=revise,
            added=count,
            strict_outer_jump=seam(safe, z),
            candidate_outer_jump=seam(candidate, z),
        )
    return out, keep, codes, audit, results


def finish(image, mask_file, prev, dest):
    old = json.loads((prev / "report.json").read_text())
    if (
        old["version"] != "1.28"
        or old["image_sha256"] != sha(image)
        or old["mask_sha256"] != sha(mask_file)
        or sha(prev / "restored.png") != old["restored_sha256"]
    ):
        raise ValueError("baseline/input mismatch")
    photo = cv.imread(str(image))
    mask = cv.imread(str(mask_file), 0) > 0
    before = cv.imread(str(prev / "restored.png"))
    verify(photo, mask, before)
    route = cv.imread(str(prev / "route.png"), 0)
    source = cv.imread(str(prev / "restored_source.png"), -1)
    pending = mask & (route == 0)
    if (
        pending.sum() != old["unresolved_pixels"]
        or not np.array_equal(source > 0, route > 0)
        or route[~mask].any()
    ):
        raise ValueError("invalid baseline route")
    out, keep, codes, audit, regions = apply(photo, mask, before, route, source)
    verify(photo, mask, out)
    verify(before, pending, keep)
    verify(before, codes > 0, out)
    if audit:
        np.savez_compressed(dest / "donors.npz", **audit)
        write_image(dest / "preserve_previous.png", keep)
    left = mask & (route == 0)
    for name, val in [
        ("restored", out),
        ("restored_source", source),
        ("route", route),
        ("tiles", codes),
        ("unresolved_final", left.astype("uint8") * 255),
    ]:
        write_image(dest / (name + ".png"), val)
    verify(photo, mask, cv.imread(str(dest / "restored.png")))
    data = dict(
        version="1.29",
        image_sha256=sha(image),
        mask_sha256=sha(mask_file),
        baseline_sha256=old["restored_sha256"],
        restored_sha256=sha(dest / "restored.png"),
        mask_pixels=int(mask.sum()),
        unresolved_pixels=int(left.sum()),
        coverage=1 - float(left.sum() / mask.sum()),
        previous_coverage=old["coverage"],
        added=int(pending.sum() - left.sum()),
        previous_changed=int(np.sum((mask & ~pending) & np.any(out != before, axis=2))),
        outside_changed=0,
        whole_box_eligibility="unknown",
        source_key="route 129, source 35 = inferred translation. tiles indexes donor shifts in the accepted attempt.",
        decision=(
            "translation"
            if audit
            else (
                "previous_complete" if not pending.any() else "no_verified_translation"
            )
        ),
        status=(
            "complete"
            if not left.any()
            else ("partial" if route.any() else "needs_review")
        ),
        regions=regions,
    )
    (dest / "report.json").write_text(json.dumps(data, indent=2, allow_nan=False))
    return data
