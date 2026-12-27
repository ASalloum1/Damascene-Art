import numpy as np
import cv2 as cv
from . import CONFIG


def soft(x):
    t = np.clip(x, 0.0, 1.0)
    return t * t * (3 - 2 * t)


def blend(b, c, ids, grid, info, depth):
    """Select the upper track locally. Protect shell contacts and pre-existing detail."""
    pitch = info["pitch"]
    panel = cv.perspectiveTransform(grid, np.float64(info["panel"]))
    weight = np.zeros(ids.shape, "f")
    level = cv.cvtColor(b, cv.COLOR_BGR2GRAY).astype("f")
    contrast = cv.GaussianBlur(
        abs(level - cv.GaussianBlur(level, (0, 0), 1.2)), (0, 0), 1.1
    )
    for n in info["nodes"]:
        if not n["pixels"] or n["trace"] in ("ambiguous", "conflict"):
            continue
        pos = ids == n["id"] + 1
        if not pos.any():
            continue
        u = n["upper"]
        v = n["lower"]
        points = panel[pos] - n["center"]

        def dist(angle):
            angle = np.deg2rad(angle)
            return abs(points @ np.array([-np.sin(angle), np.cos(angle)]))

        side = dist(n["upper_track_angle"]) / n["widths"][u]
        across = dist(n["angles"][v]) / n["widths"][v]
        # Prioritize the overlap of the two bands and fade out on the intact arms.
        core = soft((1.45 - across) / 1.07)
        ambiguity = soft((0.44 - n["local_margin"]) / 0.37)
        trust = 1 if n["trace"] == "confirmed" else 0.74
        w = CONFIG["base_weight"] + CONFIG["crossing_weight"] * core * trust
        w += 0.18 * ambiguity * core
        # A bright edge can be shell. Limit template transfer outside the black shoulders.
        rim = soft((side - 0.36) / 0.2)
        w *= 1 - 0.56 * rim
        w *= 1 - 0.32 * soft((contrast[pos] - 14) / 25) * (1 - ambiguity)
        w *= soft((depth[pos] - 0.4) / (0.46 * pitch))
        weight[pos] = np.clip(w, 0, 0.94)
    # Recover small surface variations in the old material, not residual double edges.
    diff = np.float32(c) - np.float32(b)
    high = diff - cv.GaussianBlur(diff, (0, 0), 0.84)
    mixed = np.float32(b) + weight[:, :, None] * (diff - 0.42 * np.clip(high, -13, 13))
    return np.uint8(np.clip(mixed + 0.5, 0, 255)), weight
