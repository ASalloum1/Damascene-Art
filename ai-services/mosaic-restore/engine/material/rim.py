"""Small residuals across a seam, restricted to continuing smooth surfaces."""

import numpy as np
import cv2 as cv
from scipy.spatial import cKDTree
from .evidence import clipping


def match_rim(z, m, fill, inside, r, delta):
    out = np.zeros_like(z)
    d = cv.distanceTransform(np.uint8(fill), cv.DIST_L2, 5)
    ext = cv.distanceTransform(np.uint8(~m), cv.DIST_L2, 5)
    gy, gx = np.gradient(cv.GaussianBlur(d - ext, (0, 0), 2))
    y, x = np.where((d > 0) & (d < 1.42))
    normal = np.c_[gx[y, x], gy[y, x]]
    normal /= np.maximum(1e-4, np.linalg.norm(normal, axis=1, keepdims=True))
    center = np.c_[x, y]
    off = max(2, round(r * 0.004))
    p = np.rint(center + normal * off).astype(int)
    q = np.rint(center - normal * (off + 1)).astype(int)
    ok = ((np.minimum(p, q) >= 0) & (np.maximum(p, q) < m.shape[::-1])).all(1)
    x, y = p[ok].T
    u, v = q[ok].T
    g = z[:, :, 0]
    variation = cv.dilate(g, np.ones((3, 3), np.uint8)) - cv.erode(
        g, np.ones((3, 3), np.uint8)
    )
    a = z[y, x] + delta[y, x]
    b = z[v, u]
    keep = (
        (ext[v, u] >= 2)
        & (d[y, x] >= 2)
        & inside[v, u]
        & (variation[y, x] < 11)
        & (variation[v, u] < 11)
    )
    keep &= (abs(a[:, 0] - b[:, 0]) < 25) & (
        np.linalg.norm(a[:, 1:] - b[:, 1:], axis=1) < 15
    )
    keep &= (np.minimum(a[:, 0], b[:, 0]) > 7) & (np.maximum(a[:, 0], b[:, 0]) < 97)
    if keep.sum() < 20:
        return out

    def feat(x, y, c):
        return np.c_[x / (0.064 * r), y / (0.064 * r), c / [12, 7, 8]]

    tree = cKDTree(feat(x[keep], y[keep], a[keep]))
    diff = (b - a)[keep]
    yy, xx = np.where((d > 0) & (d < 0.105 * r))
    for ix in np.array_split(np.arange(len(xx)), 1 + len(xx) // 9000):
        x = xx[ix]
        y = yy[ix]
        dist, j = tree.query(feat(x, y, z[y, x] + delta[y, x]), k=min(20, len(diff)))
        weight = np.exp(-0.6 * dist**2)
        val = (diff[j] * weight[:, :, None]).sum(1) / np.maximum(
            weight.sum(1)[:, None], 3
        )
        val = np.clip(val, [-12, -5, -6], [12, 5, 6])
        out[y, x] = val * (0.87 * clipping(1 - d[y, x] / (0.105 * r)))[:, None]
    return out
