"""v1.34 candidate. Extend only previously unresolved regions on an eligible face."""

import json
import cv2 as cv
import numpy as np
from local import sha, verify, write_image
from inlay.pipeline import preflight
from inlay.limit import polygon
from translation.pipeline import seam
from join_light.repair import blend, clamp
from .reflect import reflect
from .units import chain, columns


def propose(photo, mask, before, pending, face, info):
    src = np.zeros_like(mask, "uint8")
    info["decision"] = "unchanged"
    if not pending.any() or not face or face.get("mask_outside_face", 1) != 0:
        return before, src
    size = tuple(face["rectified_size"])
    w, h = size
    if w * h > 4500000 or min(size) < 180:
        return before, src
    H = np.array(face["image_to_face"])

    def warp(a):
        return cv.warpPerspective(a, H, size)

    raw = photo.copy()
    invalid = mask | (polygon(mask.shape, np.float32(face["corners"])) == 0)
    raw[invalid] = 127
    base = before.copy()
    base[pending] = 127
    a = warp(pending.astype("f")) > 0
    m = warp(invalid.astype("f")) > 0
    stats = [
        r for r in cv.connectedComponentsWithStats(np.uint8(a))[2][1:] if r[-1] > 200
    ]
    patch = None
    if len(stats) == 2 and sum(r[-1] for r in stats) == a.sum():
        if (
            w / h < 0.46
            and all(
                abs(x + b * 0.5 - w * 0.5) < 0.065 * w
                and (y + d < 0.46 * h or y > 0.54 * h)
                for x, y, b, d, _ in stats
            )
            and stats[0][1] < h * 0.46 < stats[1][1]
        ):
            patch = chain(warp(raw), m, warp(base), a, info)
            code = 41
        elif (
            w / h > 1.45
            and all(
                d < 0.20 * h and abs(x + b * 0.5 - w * 0.5) > 0.2 * w
                for x, y, b, d, _ in stats
            )
            and min(r[0] for r in stats) < w / 2 < max(r[0] for r in stats)
        ):
            patch = columns(
                warp(raw),
                m,
                warp(base),
                cv.dilate(np.uint8(a), np.ones((7, 7), "uint8")) > 0,
                stats,
                info,
            )
            code = 42
    if patch is not None:
        back = cv.warpPerspective(
            patch, np.linalg.inv(H), mask.shape[::-1], flags=cv.INTER_CUBIC
        )
        out = before.copy()
        out[pending] = back[pending]
        src[pending] = code
        info["decision"] = "designed_chain" if code == 41 else "designed_strips"
    else:
        info["candidates"] = []
        out, src = reflect(raw, invalid, base, pending, H, size, info["candidates"])
        out[pending & (src == 0)] = before[pending & (src == 0)]
        if not src.any():
            return before, src
        info["decision"] = "local_symmetry"
        rest = pending & (src == 0)
        if (
            0 < rest.sum() <= min(150, pending.sum() * 0.025)
            and cv.distanceTransform(np.uint8(rest), cv.DIST_L2, 5).max() <= 3
        ):
            out[rest] = cv.inpaint(out, np.uint8(rest) * 255, 3, cv.INPAINT_TELEA)[rest]
            src[rest] = 43
    zone = src > 0
    x, y, b, d = cv.boundingRect(np.uint8(zone))
    roi = np.s_[max(0, y - 45) : y + d + 45, max(0, x - 45) : x + b + 45]
    if not (zone[[0, -1]].any() or zone[:, [0, -1]].any() or (pending & ~zone).any()):
        out[roi] = clamp(blend(out[roi].astype("f"), base[roi], zone[roi], 11))
    if np.all(out[zone] == 127, axis=1).mean() > 0.001:
        info["decision"] = "unsupported"
        return before, np.zeros_like(src)
    info.update(join_old=seam(before, zone), join_new=seam(out, zone))
    return out, src


def finish(
    image, mask_file, prev, dest, *, synthetic=False, physical=None, protected=None
):
    photo, mask, area, face = preflight(
        image, mask_file, synthetic=synthetic, physical=physical
    )
    if area["status"] != "eligible":
        raise ValueError("Area outside scope or uncertain")
    old = json.loads((prev / "report.json").read_text())
    if (
        old["version"] != "1.33"
        or old["area"] != area
        or old["image_sha256"] != sha(image)
        or old["mask_sha256"] != sha(mask_file)
        or sha(prev / "restored.png") != old["restored_sha256"]
    ):
        raise ValueError("Baseline mismatch")
    if protected is None:
        protected = prev / "guarded.png"
        guard = json.loads((prev / "guard.json").read_text())
        if guard["base_report"] != sha(prev / "report.json") or guard[
            "output_sha256"
        ] != sha(protected):
            raise ValueError("Guard mismatch")
    before = cv.imread(str(protected))
    route = cv.imread(str(prev / "route.png"), 0)
    source = cv.imread(str(prev / "restored_source.png"), -1)
    pending = mask & (route == 0)
    verify(photo, mask, before)
    verify(cv.imread(str(prev / "restored.png")), route == 133, before)
    if (
        not mask.any()
        or not np.array_equal(source > 0, route > 0)
        or route[~mask].any()
        or pending.sum() != old["unresolved_pixels"]
        or not np.array_equal(
            pending, cv.imread(str(prev / "unresolved_final.png"), 0) > 0
        )
    ):
        raise ValueError("Invalid baseline route")
    meta = {}
    out, codes = propose(photo, mask, before, pending, face, meta)
    region = codes > 0
    if (region & ~pending).any():
        raise ValueError("Out of scope revision")
    verify(before, region, out)
    route[region] = 134
    source[region] = codes[region]
    left = mask & (route == 0)
    for name, val in [
        ("restored", out),
        ("restored_source", source),
        ("route", route),
        ("revised", region.astype("uint8") * 255),
        ("unresolved_final", left.astype("uint8") * 255),
    ]:
        write_image(dest / (name + ".png"), val)
    verify(photo, mask, cv.imread(str(dest / "restored.png")))
    data = dict(
        version="1.34",
        image_sha256=sha(image),
        mask_sha256=sha(mask_file),
        baseline_sha256=sha(protected),
        restored_sha256=sha(dest / "restored.png"),
        mask_pixels=int(mask.sum()),
        unresolved_pixels=int(left.sum()),
        coverage=1 - float(left.sum() / mask.sum()),
        previous_coverage=old["coverage"],
        added=int(pending.sum() - left.sum()),
        previous_changed=int(np.sum((mask & ~pending) & np.any(out != before, axis=2))),
        outside_changed=0,
        whole_box_eligibility=area["status"],
        area=area,
        requires_visual_review=bool(
            region.any() or old["requires_visual_review"] or left.any()
        ),
        source_key="134: 40 local symmetry, 41 designed chain, 42 strip extension, 43 narrow gap. Earlier routes retained.",
        decision=meta["decision"],
        status=(
            "complete"
            if not left.any()
            else ("partial" if route.any() else "needs_review")
        ),
        partial=meta,
    )
    (dest / "report.json").write_text(json.dumps(data, indent=2, allow_nan=False))
    return data
