"""Optional v1.35 seam repair. Never overwrite the protected v1.34 image."""

import json
import cv2 as cv
import numpy as np
from local import sha, verify, write_image
from inlay.pipeline import preflight
from inlay.limit import polygon
from join_light.repair import blend, clamp
from .repeat import strips, oblique
from .diamonds import diamonds


def interface(a, mask):
    # Axial pairs spanning the internal contact between inherited and new work.
    result = []
    for axis in (0, 1):
        left, right = (
            [np.s_[:-1, :], np.s_[1:, :]]
            if axis == 0
            else [np.s_[:, :-1], np.s_[:, 1:]]
        )
        y, x = np.nonzero((a[left] != a[right]) & mask[left] & mask[right])
        result.append(((y, x), (y + int(axis == 0), x + int(axis == 1))))
    return result


def jump(im, pairs):
    return float(
        np.mean(
            np.concatenate([abs(im[p].astype("f") - im[q]).mean(1) for p, q in pairs])
        )
    )


def propose(photo, mask, before, route, face, prev, info):
    def keep(reason):
        info["decision"] = "unchanged"
        info["reason"] = reason
        return before, np.zeros_like(route)

    a = route == 134
    if (
        not a.any()
        or not face
        or face.get("mask_outside_face", 1) != 0
        or np.any(mask & (route == 0))
    ):
        return keep("no_supported_interface")
    h, w = mask.shape
    size = tuple(face["rectified_size"])
    if min(size) < 180 or np.prod(size) > 4500000:
        return keep("scale")
    H = np.array(face["image_to_face"])

    def warp(val):
        return cv.warpPerspective(val, H, size)

    invalid = mask | ~polygon(mask.shape, np.float32(face["corners"]))
    safe = photo.copy()
    safe[invalid] = 127
    m = warp(np.float32(mask)) > 0
    im = warp(safe)
    old = warp(before)
    part = warp(np.float32(a)) > 0.5
    mode = prev["decision"]
    methods = {
        "designed_chain": (diamonds, 45, "aligned_diamonds"),
        "local_symmetry": (oblique, 44, "aligned_rails"),
        "designed_strips": (strips, 46, "repeat_pitch"),
    }
    if mode not in methods:
        return keep("other")
    method, code, label = methods[mode]
    result = method(im, m, old, part, prev["partial"], info)
    if result is None:
        return keep("insufficient_support")
    tile, valid = result
    inv = np.linalg.inv(H)
    candidate = cv.warpPerspective(tile, inv, (w, h), flags=cv.INTER_CUBIC)
    active = (
        cv.warpPerspective(np.uint8(valid), inv, (w, h), flags=cv.INTER_NEAREST) > 0
    ) & mask
    # Limit changes to connected repairs that physically touch both methods.
    n, labels, st, _ = cv.connectedComponentsWithStats(np.uint8(mask))
    for j in np.unique(labels[active]):
        cc = labels == j
        if not (cc & a).any() or not (cc & ~a).any():
            active[cc] = False
    pairs = interface(a, mask)
    count = sum(len(p[0]) for p, q in pairs)
    if count < 30 or not active.any():
        return keep("no_contact")
    roi = cv.boundingRect(np.uint8(active))
    x, y, b, d = roi
    if min(x, y, w - x - b, h - y - d) < 1:
        return keep("no_margin")
    block = np.s_[max(0, y - 54) : y + d + 54, max(0, x - 54) : x + b + 54]
    out = before.copy()
    patch = candidate[block].astype("f")
    # Recover modest contrast lost in the perspective round trip.
    patch += 0.32 * (patch - cv.GaussianBlur(patch, (0, 0), 1.05))
    val = clamp(blend(patch, before[block], active[block], 14))
    out[block][active[block]] = val[active[block]]
    info.update(
        contact_edges=count, join_old=jump(before, pairs), join_new=jump(out, pairs)
    )
    if (
        info["join_new"] > 0.93 * info["join_old"]
        or np.all(out[active] == 127, axis=1).mean() > 0.001
    ):
        return keep("unstable_boundary")
    info["decision"] = label
    return out, np.uint8(active) * code


def finish(image, mask_file, prev, dest, *, synthetic=False, physical=None):
    photo, mask, area, face = preflight(
        image, mask_file, synthetic=synthetic, physical=physical
    )
    if area["status"] != "eligible":
        raise ValueError("Area outside scope or uncertain")
    old = json.loads((prev / "report.json").read_text())
    if (
        old["version"] != "1.34"
        or old["area"] != area
        or old["image_sha256"] != sha(image)
        or old["mask_sha256"] != sha(mask_file)
        or sha(prev / "restored.png") != old["restored_sha256"]
    ):
        raise ValueError("Baseline mismatch")
    protected = prev / "restored.png"
    before = cv.imread(str(protected))
    route = cv.imread(str(prev / "route.png"), 0)
    source = cv.imread(str(prev / "restored_source.png"), -1)
    pending = mask & (route == 0)
    verify(photo, mask, before)
    if (
        not mask.any()
        or not np.array_equal(source > 0, route > 0)
        or route[~mask].any()
        or pending.sum() != old["unresolved_pixels"]
        or not np.array_equal(
            pending, cv.imread(str(prev / "unresolved_final.png"), 0) > 0
        )
        or not np.array_equal(route == 134, cv.imread(str(prev / "revised.png"), 0) > 0)
        or not np.array_equal(route == 134, np.isin(source, [40, 41, 42, 43]))
    ):
        raise ValueError("Invalid baseline route")
    meta = {}
    out, codes = propose(photo, mask, before, route, face, old, meta)
    region = codes > 0
    if (region & (~mask | pending)).any():
        raise ValueError("Out of scope revision")
    verify(before, region, out)
    route[region] = 135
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
        version="1.35",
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
        source_key="135: 44 realigned rails, 45 redesigned diamond joints, 46 repeated strip. Earlier routes retained.",
        decision=meta["decision"],
        status=(
            "complete"
            if not left.any()
            else ("partial" if route.any() else "needs_review")
        ),
        seams=meta,
    )
    (dest / "report.json").write_text(json.dumps(data, indent=2, allow_nan=False))
    return data
