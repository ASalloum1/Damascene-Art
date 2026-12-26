"""Rescue only the faces declined by the frozen detector. No box IDs or image paths."""

import json
from pathlib import Path
import cv2 as cv, numpy as np
from auto_face import polygon, valid, rectify
from .planes import propose, project, regular, octfit, chamfer
from .rim import trim
from .orbit import align

CFG = json.loads(Path(__file__).with_name("settings.json").read_text())


def make_face(mask, p, H, size, error, kind, diagnostics):
    inside = polygon(mask.shape, p)
    count = int((mask & ~inside).sum())
    if (
        not valid(p, mask.shape)
        or count > (1 - CFG["min_supported_mask"]) * mask.sum()
        or mask[inside].mean() > 0.8
        or not np.isfinite(error)
        or error > CFG["max_fit_fraction"]
    ):
        return None
    depth = p @ H[2, :2] + H[2, 2]
    if depth.min() * depth.max() <= 0 or np.abs(depth).max() > 3 * np.abs(depth).min():
        return None
    inv = np.linalg.inv(H)
    rt = np.linalg.norm(project(project(p, H), inv) - p, axis=1).max()
    if not np.isfinite(rt) or rt > 0.05:
        return None
    return dict(
        status="detected",
        whole_box_eligibility="unknown",
        corners=p.tolist(),
        side_count=len(p),
        method=kind,
        image_size=list(mask.shape[::-1]),
        mask_outside_face=count,
        rectified_size=list(size),
        image_to_face=H.tolist(),
        face_to_image=inv.tolist(),
        fit_error_fraction=float(error),
        roundtrip_px=float(rt),
        evidence=diagnostics,
    )


def detect(photo, mask, previous):
    if mask.dtype != bool or mask.shape != photo.shape[:2] or not mask.any():
        raise ValueError("Invalid mask")
    if previous["status"] == "detected":
        return previous, None
    if previous.get("reason") in ("Competing face boundaries", "Multiple possible side walls"):
        return previous, None
    p = np.float32(previous.get("rejected_candidate", {}).get("corners", []))
    if (
        len(p) == 8
        and min(previous["edge_support"]) >= CFG["min_oct_edge"]
        and min(previous["visible_fraction"]) > 0.38
    ):
        z = octfit(p)
        if z:
            H, size, err, ab = z
            q = project(p, H)
            ideal = chamfer(*ab) * (np.array(size) - 1)
            fit = min(
                np.max(np.linalg.norm(q - np.roll(ideal, i, 0), axis=1)) for i in range(8)
            ) / max(size)
            info = dict(
                bevel_fractions=ab, edge_support=previous["edge_support"], native_fit_fraction=err
            )
            face = make_face(mask, p, H, size, max(fit, err), "joint_bevel_fit", info)
            if face:
                return face, None
    gray = cv.cvtColor(photo, cv.COLOR_BGR2GRAY)
    gray[mask] = 127
    hidden = cv.dilate(np.uint8(mask), np.ones((9, 9), np.uint8)) > 0
    ops, _ = propose(gray, hidden, mask, CFG["max_hex_candidates"])
    if not ops:
        return previous, None
    score, inner, lengths, edges, vis = ops[0]
    robust = (lengths > CFG["min_nested_strength"]) & (edges > CFG["min_inner_edge"]) & (vis > 0.35)
    if robust.sum() < CFG["min_common_sides"]:
        return previous, None
    other_mask = polygon(mask.shape, inner)
    for val, p2, *_ in ops[1:]:
        if score - val > 0.08:
            break
        other = polygon(mask.shape, p2)
        overlap = (other & other_mask).sum()
        # Concentric pinstripes on the same lid are corroboration, not another face.
        nested = overlap >= 0.98 * min(other.sum(), other_mask.sum()) and np.linalg.norm(
            p2.mean(0) - inner.mean(0)
        ) < 0.055 * np.sqrt(other_mask.sum())
        if not nested and overlap < 0.79 * (other | other_mask).sum():
            return previous, None
    rim = trim(gray, hidden, inner)
    if rim is None:
        return previous, None
    p, data = rim
    projected = rectify(p)
    if projected is None:
        return previous, None
    H, size, err = projected
    orbit = align(gray, mask, inner)
    if orbit is None or orbit[1]["quality"] < CFG["min_orbit_score"]:
        return previous, None
    B, check = orbit
    evidence = dict(
        inner_corners=inner.tolist(),
        line_support=lengths.tolist(),
        edge_support=edges.tolist(),
        visible=vis.tolist(),
        trim=data,
        angular_test=check,
    )
    face = make_face(mask, p, H, size, err, "nested_hexagon", evidence)
    if not face:
        return previous, None
    # The physical domain never expands when a second, motif-based normalization is tested.
    q = project(regular(6) * (data["median_scale"] - 0.025), B)
    second = rectify(q) if valid(q, mask.shape) else None
    alt = None
    if second and np.linalg.norm(q - p, axis=1).max() < 0.11 * np.sqrt(cv.contourArea(p)):
        M, sz, _ = second
        alt = dict(
            face,
            image_to_face=M.tolist(),
            face_to_image=np.linalg.inv(M).tolist(),
            rectified_size=list(sz),
            method="inlay_coordinates_with_same_domain",
        )
    return face, alt
