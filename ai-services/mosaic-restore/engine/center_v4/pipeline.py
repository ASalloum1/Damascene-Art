"""Designed Center v4. Infer geometry from the visible ring of an existing design."""

import json
import cv2 as cv
import numpy as np
from local import sha, verify, write_image
from translation.pipeline import seam
from .geometry import (
    cfg,
    project,
    normalize,
    order,
    triangle_fit,
    frame_fit,
    refine_frame,
    accents,
)
from .render import radial_uv, paint


def design(photo, mask, H, n, meta):
    fit = triangle_fit(photo, ~mask, H, n)
    if fit:
        meta["triangle"] = fit
        if (
            min(fit["train"], fit["check"]) >= cfg["min_triangle_corr"]
            and fit["check_points"] >= 12
            and np.diff(fit["tones"], axis=0).mean() >= cfg["min_contrast"]
        ):
            return dict(fit, mode="triangular")
    fit = frame_fit(photo, ~mask, H, n)
    if fit:
        meta["frame"] = fit.copy()
        if (
            min(fit["train"], fit["check"]) >= cfg["min_frame_gain"]
            and fit["check_points"] >= 10
            and fit["sector_count"] * 2 >= n
        ):
            colors = accents(photo, ~mask, H)
            if colors and refine_frame(photo, ~mask, H, n, fit):
                return dict(fit, mode="framed", accents=colors)


def propose(photo, mask, before, source, pose, meta):
    def refuse(reason):
        meta["decision"] = reason
        return before, np.zeros_like(mask)

    if not mask.any() or not np.isin(source[mask], [9, 10]).any():
        return refuse("no_prior_center")
    if pose.get("status") != "detected" or "plane_px" not in pose:
        return refuse("unverified_pose")
    base = np.asarray(pose["plane_px"], float)
    if (
        base.shape != (3, 3)
        or not np.isfinite(base).all()
        or abs(np.linalg.det(base)) < 1e-9
        or abs(base[2, 2]) < 1e-8
    ):
        return refuse("invalid_pose")
    base /= base[2, 2]
    x, y = np.rint(base[:2, 2]).astype(int)
    if (
        not (
            0 <= x < mask.shape[1]
            and 0 <= y < mask.shape[0]
            and mask[y, x]
            and source[y, x] in (9, 10)
        )
        or mask.all()
    ):
        return refuse("unsupported_center")
    _, cc = cv.connectedComponents(mask.astype("uint8"))
    zone = cc == cc[y, x]
    if zone.sum() > 780000:
        return refuse("memory_guard")
    H = normalize(mask, base)
    jac = H[:2, :2] - np.outer(H[:2, 2], H[2, :2])
    if (
        np.linalg.svd(jac, compute_uv=False).min() < cfg["min_inner_px"]
        or np.linalg.norm(H[2, :2]) > 0.22
    ):
        return refuse("unstable_projection")
    meta["plane"] = H.tolist()
    photo = photo.copy()
    photo[mask] = 127
    n = order(photo, ~mask, H, meta)
    if not n:
        return refuse("no_local_order")
    meta["order"] = n
    desc = design(photo, mask, H, n, meta)
    if not desc:
        return refuse("weak_geometry")
    meta["design"] = desc
    _, rad, inset = radial_uv(
        np.float32(np.c_[np.where(zone)[::-1]]), np.linalg.inv(H), desc, n
    )
    use = np.isin(source[zone], [0, 4, 9, 10]) & (rad < 1.78)
    if desc["mode"] == "triangular":
        use |= (inset > -0.11) & np.isin(source[zone], [1, 2, 3])
    region = np.zeros_like(mask)
    region[zone] = use
    if (
        not region.any()
        or region.sum() > 400000
        or (np.sum((inset < 0.05) & use) > 135000)
    ):
        return refuse("unsafe_extent")
    out = paint(photo, mask, before, H, n, desc, region)
    prior_jump = seam(before, region)
    new_jump = seam(out, region)
    meta.update(join_old=prior_jump, join_new=new_jump)
    if new_jump > cfg["max_join_ratio"] * prior_jump:
        return refuse("join_rejected")
    meta["decision"] = desc["mode"]
    return out, region


def previous_pose(prev):
    # Use the same single-face pose that generated the old center, never a front face.
    folder = prev / "baseline_1_28/baseline_1_27/baseline_1_26/baseline_1_24"
    options = list(folder.rglob("rotation.json"))
    if len(options) != 1:
        return {}
    return json.loads(options[0].read_text()).get("symmetry") or {}


def finish(image, mask_file, prev, dest):
    old = json.loads((prev / "report.json").read_text())
    if (
        old["version"] != "1.29"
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
    if not mask.any():
        raise ValueError("empty mask")
    meta = {}
    pose = previous_pose(prev) if np.isin(source[mask], [9, 10]).any() else {}
    out, region = propose(photo, mask, before, source, pose, meta)
    verify(photo, mask, out)
    verify(before, region, out)
    route[region] = 130
    source[region] = 36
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
        version="1.30",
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
        source_key="route 130, source 36 = inferred aesthetic center and collar",
        decision=meta["decision"],
        status=(
            "complete"
            if not left.any()
            else ("partial" if route.any() else "needs_review")
        ),
        center=meta,
    )
    (dest / "report.json").write_text(json.dumps(data, indent=2, allow_nan=False))
    return data
