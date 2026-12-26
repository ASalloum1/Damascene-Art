"""One-sided registration from the boundary values, regularized over adjacent inlays."""

import cv2 as cv
import numpy as np
from scipy.spatial.distance import cdist


def warp_inside(image, mask, area, depth, pitch):
    y, x = np.where(area & (depth < 1.46))
    h, w = area.shape
    valid = (y > 4) & (y < h - 5) & (x > 4) & (x < w - 5)
    y, x = y[valid], x[valid]
    zero = np.zeros((h, w, 2), "f")
    if len(y) < 35 or len(y) > 5200:
        return image, zero
    # Compare one-sided colour extrapolations along the physical break.
    z = image.astype("f")
    obs = np.float32(~mask)
    den = cv.GaussianBlur(obs, (0, 0), 1.25)
    expected = cv.GaussianBlur(obs[:, :, None] * z, (0, 0), 1.25) / np.maximum(
        0.001, den[:, :, None]
    )
    pts = np.float32(np.c_[x, y])
    radius = np.clip(pitch * 0.39, 3, 7)
    d = np.arange(-round(radius), round(radius) + 1)
    offsets = np.float32(np.stack(np.meshgrid(d, d), -1).reshape(-1, 2))
    loc = pts[:, None] + offsets
    ok = cv.remap(np.float32(area), loc, None, cv.INTER_NEAREST) > 0
    values = cv.remap(z, loc, None, cv.INTER_LINEAR)

    def robust(a):
        return np.sqrt(np.mean(a * a, -1) + 12**2) - 12

    errors = robust(values - expected[y, x][:, None])
    base = robust(z[y, x] - expected[y, x])
    # Small inward shifts may repair an orphan dot. Never sample outside the permitted area.
    gain = np.where(ok, base[:, None] - errors, 0)
    step = max(1, round(pitch * 0.19))
    picks = np.arange(0, len(x), step)
    D = cdist(pts[picks], pts, "sqeuclidean")
    kernel = np.exp(-D / (2 * (pitch * 0.45) ** 2))
    kernel /= kernel.sum(1, keepdims=True)
    quality = (
        kernel @ gain
        - 16 * (1 - kernel @ np.float32(ok))
        - 0.68 * np.sum(offsets**2, axis=1)
    )
    best = quality.argmax(1)
    weight = np.clip((quality.max(1) - 1) / 13, 0, 1)
    delta = offsets[best] * weight[:, None]
    # Spread the displacement smoothly and let it taper into the lid.
    cy, cx = np.where(area & (depth < 1.65 * pitch))
    field = zero
    for part in np.array_split(np.arange(len(cx)), 1 + len(cx) // 1200):
        weights = np.exp(
            -cdist(np.c_[cx[part], cy[part]], pts[picks], "sqeuclidean")
            / (2 * (pitch * 0.44) ** 2)
        )
        shift = (weights @ delta) / np.maximum(0.25, weights.sum(1, keepdims=True))
        field[cy[part], cx[part]] = (
            shift
            * np.exp(-0.5 * (depth[cy[part], cx[part]] / (pitch * 0.67)) ** 2)[:, None]
        )
    # Bound local stretch to protect the size of the square inlays.
    field *= 0.76
    sx = cv.Sobel(field, -1, 1, 0, scale=0.125)
    sy = cv.Sobel(field, -1, 0, 1, scale=0.125)
    inside = cv.erode(np.uint8(area), np.ones((3, 3), np.uint8), borderValue=0) > 0
    if not inside.any():
        return image, np.zeros_like(field)
    peak = np.max(np.hypot(sx, sy)[inside])
    field *= min(1.0, 0.43 / max(0.0001, peak))
    grid = np.dstack(np.indices(area.shape, dtype="f")[::-1])
    safe = cv.remap(np.float32(area), grid + field, None, cv.INTER_LINEAR) > 0.99999
    field[~safe] = 0
    return cv.remap(image, grid + field, None, cv.INTER_LINEAR), field
