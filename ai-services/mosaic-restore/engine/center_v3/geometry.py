"""Coordinates and support for central aesthetic proposals, never for a side wall."""

from pathlib import Path
import cv2 as cv
import numpy as np
import json

CFG = json.loads(Path(__file__).with_name("settings.json").read_text())


def project(H, xy):
    return cv.perspectiveTransform(np.ascontiguousarray(xy, dtype="f").reshape(-1, 1, 2), H)[:, 0]


def sample(image, H, xy, mode=cv.INTER_LINEAR):
    q = project(H, xy)
    # Chunk large remaps to respect OpenCV's dimension limit.
    return np.concatenate(
        [
            cv.remap(image, b[:, None], None, mode)[:, 0]
            for b in np.array_split(q, 1 + len(q) // 28000)
        ]
    )


def locate(mask, src, face, pose):
    left = mask & (src == 0)
    if not left.any():
        return None, "already_filled"
    if (mask & ~face).any():
        return None, "mask_crosses_face"
    if (
        pose.get("status") != "detected"
        or pose.get("order") not in CFG["orders"]
        or pose.get("center_score", 0) < CFG["min_center_score"]
    ):
        return None, "unsupported_pose"
    x, y = np.rint(pose["center_xy"]).astype(int)
    if not (0 <= x < mask.shape[1] and 0 <= y < mask.shape[0] and left[y, x]):
        return None, "not_a_central_loss"
    n, labels, stat, _ = cv.connectedComponentsWithStats(left.astype("uint8"))
    use = labels == labels[y, x]
    if (
        use.sum() > CFG["max_gap_fraction_of_face"] * face.sum()
        or (src == 1).sum() < mask.sum() * CFG["min_rotation_share"]
    ):
        return None, "insufficient_visible_structure"
    collar = (cv.dilate(use.astype("uint8"), np.ones((7, 7), np.uint8)) > 0) & ~use
    if (collar & (~face | left | ((src > 0) & (src != 1) & (src != 6)))).any():
        return None, "unsupported_boundary"
    H = np.array(pose["plane_px"], float)
    if H.shape != (3, 3) or not np.isfinite(H).all() or abs(np.linalg.det(H)) < 1e-8:
        return None, "invalid_plane"
    pts = np.column_stack(np.where(use)[::-1])
    uv = project(np.linalg.inv(H), pts)
    if not np.isfinite(uv).all():
        return None, "invalid_coordinates"
    lo, hi = np.percentile(uv, [0.3, 99.7], axis=0)
    center = (lo + hi) / 2
    extent = (hi - lo) / 2
    if min(extent) < CFG["min_center_radius"] or np.linalg.norm(center) > 0.34 * min(extent):
        return None, "unsupported_extent"
    axis = int(np.argmax(extent))
    aspect = max(extent) / min(extent)
    width = np.linalg.norm(uv - center, axis=1)
    if (pose["order"] == 2 and not 1.24 < aspect < 3.4) or (pose["order"] != 2 and aspect > 1.32):
        return None, "shape_mismatch"
    # A complete central neighbourhood is required, not a cut through disconnected holes.
    r = float(np.quantile(width, 0.97))
    contour = cv.findContours(use.astype("uint8"), cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE)[0][0][
        :, 0
    ]
    border = project(np.linalg.inv(H), contour) - center
    inner = float(np.percentile(np.linalg.norm(border, axis=1), 3))
    if inner < 0.53 * r or np.min(np.linalg.norm(border, axis=1)) < 0.4 * r:
        return None, "irregular_loss"
    return (use, H, uv, center, extent, inner, r, axis), None
