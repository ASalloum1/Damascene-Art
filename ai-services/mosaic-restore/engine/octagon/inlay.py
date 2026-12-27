"""Keep Designed Center v1's geometry and collar; sample contrasting woods with v2."""

import numpy as np
from center_v2.facets import palette
from central_design_02 import design
from .geometry import project


def color_core(photo, known, use, colors, p, plane, meta):
    r = p["gap_radius"]
    tones = palette(photo, known, np.array(plane) @ np.diag([r, r, 1.0]))
    if tones is None:
        return colors, None
    # Anchor the palette to observed dark outlines, red wood and golden veneer.
    tones = tones[[0, 1, 6, 3, 7, 5]]
    if np.linalg.norm(tones[2] - tones[1]) < 10:
        return colors, None
    xy = np.float32(np.column_stack(np.where(use)[::-1]))
    angle = p["phase_rad"]
    c, s = np.cos(angle), np.sin(angle)
    inv = np.array([[c, s, 0], [-s, c, 0], [0, 0, p["tip_radius"]]]) @ np.linalg.inv(
        plane
    )
    # Reuse small visible wood texture samples. Avoid streaks from contrasting rails.
    textures = np.broadcast_to(tones[:, None, None, :], (6, 9, 9, 3)).copy()
    import cv2 as cv

    raw = photo.copy()
    raw[~known] = 0
    gray = cv.cvtColor(raw, cv.COLOR_BGR2GRAY).astype("f")
    good = cv.erode(known.astype("uint8"), np.ones((9, 9), np.uint8)) > 0
    yy, xx = np.where(good)
    uv = project(np.linalg.inv(plane), np.column_stack([xx, yy]))
    active = np.linalg.norm(uv, axis=1) < p["tip_radius"] * 1.45
    yy, xx = yy[active], xx[active]
    if len(yy) > 20:
        for i, col in enumerate(tones):
            dist = np.linalg.norm(raw[yy, xx] - col, axis=1)
            j = dist.argmin()
            y, x = yy[j], xx[j]
            if y >= 4 and x >= 4 and y + 4 < len(gray) and x + 4 < gray.shape[1]:
                grain = gray[y - 4 : y + 5, x - 4 : x + 5]
                grain = (grain - grain.mean()) * min(1.0, 6 / max(1.0, grain.std()))
                textures[i] += grain[:, :, None]
    total = np.zeros_like(colors, dtype=float)
    cover = np.zeros(len(colors))
    for dx in [-0.33, 0, 0.33]:
        for dy in [-0.33, 0, 0.33]:
            uv = project(inv, xy + np.float32([dx, dy]))
            col, alpha = design.medallion(
                uv, p["order"], meta["design_core_fraction"], textures
            )
            total += col * alpha[:, None] / 9
            cover += alpha / 9
    return (
        np.uint8(
            np.clip(
                np.rint(total * 0.88 + (1 - 0.88 * cover[:, None]) * colors), 0, 255
            )
        ),
        tones.tolist(),
    )
