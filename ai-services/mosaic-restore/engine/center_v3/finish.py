"""Small-scale transitions inside the unresolved component only."""

import cv2 as cv
import numpy as np
from scipy.ndimage import distance_transform_edt


def collar(before, use, colors, mode):
    x, y, w, h = cv.boundingRect(np.uint8(use))
    roi = np.s_[max(y - 12, 0) : y + h + 12, max(x - 12, 0) : x + w + 12]
    m = use[roi]
    old = before[roi].astype("f")
    now = old.copy()
    now[m] = colors
    if mode == "eight_point_medallion":
        # Match the camera's point spread, retaining full control over native edges.
        return np.uint8(np.clip(cv.GaussianBlur(now, (5, 5), 0.53)[m] + 0.5, 0, 255))
    if mode == "hexagonal_inlay":
        d, idx = distance_transform_edt(m, return_indices=True)
        a = old[tuple(idx)]
        # Extrapolate the incoming material colour over the narrow veneer surround.
        for sigma in (1.2, 2.4, 4.0):
            b = cv.GaussianBlur(a, (0, 0), sigma)
            a = np.where((d > sigma)[:, :, None], b, a)
        light = cv.cvtColor(now, cv.COLOR_BGR2GRAY)
        w = np.clip((light - 98) / 48, 0, 1) * np.exp(-np.maximum(d - 1, 0) / 3.8) * 0.89
        now += w[:, :, None] * (a - now)
    return np.uint8(np.clip(now[m] + 0.5, 0, 255))
