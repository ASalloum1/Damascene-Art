"""One-sided residual matching at the visible ends of braid fragments."""

import cv2 as cv, numpy as np
from .register import lattice, basis, blur
from scipy import sparse
from scipy.sparse.linalg import spsolve


def refine(g, d, field, hole, seen, safe, pitch):
    dist = cv.distanceTransform(np.uint8(~hole), cv.DIST_L2, 5)
    h, w = g.shape
    rp = round(pitch)
    p = round(1.2 * pitch)
    # Estimate motion at regular intervals along the broken ends.
    train = seen & (dist > 2.5) & (dist < 3.1 * pitch)
    anchors = []
    for cnt in cv.findContours(np.uint8(hole), cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE)[
        0
    ]:
        for x, y in cnt[:: max(3, rp // 3), 0]:
            r = round(1.60 * pitch)
            q = round(0.98 * pitch)
            if min(x, y, w - x, h - y) < r + q + 1:
                continue
            t = np.s_[y - r : y + r + 1, x - r : x + r + 1]
            weight = np.float32(train[t]) * np.exp(
                -np.float32(dist[t]) / (0.73 * pitch)
            )
            src = np.float32(g[t])
            if weight.sum() < 32:
                continue
            src = src - (src * weight).sum() / weight.sum()
            norm = (src**2 * weight).sum() ** 0.5
            if norm < 32 * weight.sum() ** 0.5:
                continue
            region = np.s_[y - r - q : y + r + q + 1, x - r - q : x + r + q + 1]
            img = np.float32(d[region])

            def dot(a, b):
                return cv.matchTemplate(a, b, cv.TM_CCORR)

            contrast = np.sqrt(
                np.maximum(
                    1, dot(img * img, weight) - dot(img, weight) ** 2 / weight.sum()
                )
            )
            scores = dot(img, src * weight) / (norm * contrast)
            scores[dot(np.float32(safe[region]), weight) < weight.sum() - 0.2] = -1
            yy, xx = np.mgrid[-q : q + 1, -q : q + 1]
            score = scores - 0.08 * (xx * xx + yy * yy) / q**2
            j, i = np.unravel_index(score.argmax(), score.shape)
            if scores[j, i] < 0.49 or min(i, j, q * 2 - i, q * 2 - j) < 1:
                continue

            def offset(l, c, r):
                return np.clip(0.5 * (l - r) / min(-1.0e-6, l + r - 2 * c), -0.5, 0.5)

            u = i - q + offset(*scores[j, i - 1 : i + 2])
            v = j - q + offset(*scores[j - 1 : j + 2, i])
            anchors.append([x, y, u, v, scores[j, i], scores[q, q]])
    if len(anchors) < 12:
        return field, []
    a = np.array(anchors)
    nx = (w - 1) // p + 4
    ny = (h - 1) // p + 4
    N = nx * ny
    B = basis(*a[:, :2].T, nx, ny, p)
    lap = lattice(nx, ny)
    wt = np.clip((a[:, 4] - 0.42) * 2, 0.1, 1) ** 2
    reg = 0.13 * lap + 0.079 * (lap @ lap) + 0.003 * sparse.eye(N)
    du = spsolve(B.T @ B.multiply(wt[:, None]) + reg, B.T @ (a[:, 2:4] * wt[:, None]))
    Y, X = np.mgrid[: h + 5 : 5, : w + 5 : 5]
    delta = basis(X.ravel().clip(0, w - 1), Y.ravel().clip(0, h - 1), nx, ny, p) @ du
    grid = np.dstack(np.indices((h, w), dtype="f")[::-1])
    add = cv.remap(
        np.float32(delta.reshape(*X.shape, 2)), grid / 5, None, cv.INTER_CUBIC
    )
    return cv.remap(field, grid + add, None, cv.INTER_LINEAR) + add, a
