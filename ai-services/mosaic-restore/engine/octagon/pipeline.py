"""Append an octagonal central proposal only for confirmed unresolved centers."""

import sys, json
from pathlib import Path
import numpy as np
import cv2 as cv
from local import sha, verify, write_image
import auto_center
from .geometry import detect, cfg
from .symmetry import estimate
from .inlay import color_core


def propose(photo, mask, pending, meta):
    raw = photo.copy()
    raw[mask] = 127
    face = detect(raw, mask)
    if not face:
        return "no_valid_octagon"
    meta["octagon"] = face
    sym = estimate(raw, mask, face)
    meta["symmetry"] = sym
    if not sym or sym["status"] != "detected":
        return "uncertain_symmetry"
    if not pending.any():
        return "previous_complete"
    if sym["order"] not in auto_center.v1.CFG["orders"]:
        return "unsupported_design_order"
    x, y = np.rint(sym["center_xy"]).astype(int)
    if not (0 <= x < mask.shape[1] and 0 <= y < mask.shape[0] and pending[y, x]):
        return "not_central"
    face_mask = auto_center.polygon(mask.shape, face["corners"])
    n, labels = cv.connectedComponents(np.uint8(mask))
    area = labels == labels[y, x]
    if (area & ~face_mask).any() or area.sum() > face_mask.sum() * cfg["max_gap_area"]:
        return "extent_unverified"
    if (area & pending).sum() < area.sum() * cfg["min_hidden_area"]:
        return "already_mostly_restored"
    settings = json.loads(auto_center.CONFIG.read_text())
    rr = dict(face=face, symmetry=sym)
    pose, reason = auto_center.locate(raw, mask, area, rr, settings)
    if pose is None:
        return reason
    meta["flank_fit"] = pose
    if pose["sector_votes"] < cfg["min_supported_rays"] * pose["order"]:
        return "weak_ray_fit"
    ans, reason = auto_center.render(raw, mask, area, rr, pose, settings)
    if ans is None:
        return reason
    use, colors, med, info = ans
    if not np.array_equal(use, area) or not med.any():
        return "incomplete_central_design"
    colors, pal = color_core(
        raw, face_mask & ~mask, use, colors, pose, np.array(sym["plane_px"]), info
    )
    meta.update(
        design=info,
        accent_bgr=pal,
        interpretation="Aesthetic Designed Center v1 with local v2 palette. Original center unknown.",
    )
    return use, colors, med


def finish(image, mask_file, prev, dest):
    old = json.loads((prev / "report.json").read_text())
    if (
        old["version"] != "1.26"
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
        version="1.27",
        image_sha256=sha(image),
        mask_sha256=sha(mask_file),
        whole_box_eligibility="unknown",
        baseline_sha256=old["restored_sha256"],
        previous_coverage=old["coverage"],
        source_key="route 127 = aesthetic central proposal, source 4 transition, 5 medallion. Previous labels retained.",
    )
    ans = propose(photo, mask, pending, meta)
    if isinstance(ans, str):
        meta["decision"] = ans
    else:
        use, colors, med = ans
        take = use & pending
        out[take] = colors[pending[use]]
        route[take] = 127
        src[take] = np.where(med[pending[use]], 5, 4)
        meta["decision"] = "aesthetic_center"
    left = mask & (route == 0)
    verify(before, pending, out)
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
        added=int((route == 127).sum()),
        status=(
            "complete"
            if not left.any()
            else "partial" if route.any() else "needs_review"
        ),
    )
    (dest / "report.json").write_text(json.dumps(meta, allow_nan=False, indent=2))
    return meta
