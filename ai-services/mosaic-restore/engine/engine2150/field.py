"""One smooth calibration field for all supported symmetries.

For visible correspondences (p,q) with symmetry G, solve f(q)=G f(p).
A bending penalty transports frame alignment across fully hidden strips.
"""

import numpy as np
import cv2 as cv
from scipy.sparse import csr_matrix, kron, eye, vstack, diags, block_diag
from scipy.sparse.linalg import spsolve
from .symmetry import xy, group
from .corner import require


def basis(uv, n=9):
    u, v = (np.clip(uv, 0, 999) * (n - 1) / 999).T
    i, j = np.minimum(u.astype(int), n - 2), np.minimum(v.astype(int), n - 2)
    a, b = u - i, v - j
    weights = np.column_stack(((1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b))
    cols = (j * n + i)[:, None] + np.array([0, 1, n, n + 1])
    return csr_matrix(
        (weights.ravel(), cols.ravel(), np.arange(0, 4 * len(u) + 1, 4)),
        shape=(len(u), n * n),
    )


def calibrate(frame, shape, records):
    M = np.array(frame)
    ops = group(shape, True)
    n = 9
    matrices = []
    goals = []
    conf = []
    for name, (p, q, quality) in records.items():
        G = ops[name]
        # Interleaved x,y coefficients.
        matrices.append(kron(basis(q, n), eye(2)) - kron(basis(p, n), G[:2, :2]))
        goals.append((xy(G @ M, p) - xy(M, q)).ravel())
        conf.append(np.repeat(quality, 2))
    A = vstack(matrices, format="csr")
    b = np.concatenate(goals)
    confidence = np.concatenate(conf) ** 3
    d = diags([1, -2, 1], [0, 1, 2], (n - 2, n), dtype=float)
    grad = diags([-1, 1], [0, 1], (n - 1, n), dtype=float)
    R = kron(
        vstack([kron(d, eye(n)), kron(eye(n), d), kron(grad, grad), eye(n * n) * 0.23]),
        eye(2),
    )
    prior = R.T @ R
    c = np.zeros(A.shape[1])
    for scale in [8, 6, 4, 3, 2.5, 2, 2]:
        delta = (A @ c - b).reshape(-1, 2)
        w = confidence * np.repeat(1 / (1 + (delta**2).sum(1) / scale**2), 2)
        At = A.T @ diags(w)
        c = spsolve(At @ A + prior * 1.35, At @ b)
    require(np.max(np.abs(c)) < 60, "Unstable field")
    # Evaluate the correction on a fine mesh and invert by fixed-point iteration.
    y, x = np.mgrid[0:1000:4, 0:1000:4]
    pts = np.float32(np.c_[x.ravel(), y.ravel()])

    def offset(p):
        return (basis(p, n) @ c.reshape(-1, 2)).astype("f")

    uv = xy(M, pts) + offset(pts)
    inv = np.linalg.inv(M)
    maps = {}
    for name in records:
        dest = xy(ops[name], uv)
        z = xy(inv, dest)
        for _ in range(4):
            z = xy(inv, dest - offset(z))
        shift = (z - pts).reshape((*x.shape, 2))
        # Sample at the true mesh origin, with one-sided boundary continuation.
        shift = cv.copyMakeBorder(shift, 0, 1, 0, 1, cv.BORDER_REPLICATE)
        maps[name] = cv.resize(shift, (1004, 1004))[2:1002, 2:1002].copy()
    return maps


def lock_edges(gray, pred, known, available, mask):
    """Match small patches immediately outside the cut, propagating only local offsets."""
    h, w = mask.shape
    d = cv.distanceTransform(np.uint8(~mask), 2, 5)
    safe = cv.distanceTransform(np.uint8(available), 2, 5)
    anchors = []
    moves = []
    strength = []
    r = 7
    for y, x in np.argwhere(((d > 10) & (d < 28) & known & (safe > 10))[::6, ::6]) * 6:
        if min(y, x, h - y, w - x) < r + 1:
            continue
        region = np.s_[y - r : y + r + 1, x - r : x + r + 1]
        patch = gray[region]
        if patch.std() < 10:
            continue
        u, v = max(0, x - 19), max(0, y - 19)
        area = pred[v : y + 20, u : x + 20]
        res = cv.matchTemplate(area, patch, cv.TM_CCOEFF_NORMED)
        rows, cols = res.shape
        Y, X = np.ogrid[v + r : v + r + rows, u + r : u + r + cols]
        conf = res - 0.0013 * ((Y - y) ** 2 + (X - x) ** 2)
        conf[safe[v + r : v + r + rows, u + r : u + r + cols] < 9] = -1
        j, i = np.unravel_index(conf.argmax(), conf.shape)
        if conf[j, i] < 0.66:
            continue
        anchors.append((x, y))
        moves.append((i + u + r - x, j + v + r - y))
        strength.append(conf[j, i])
    if len(anchors) < 12:
        return np.zeros((*mask.shape, 2), "f")
    from scipy.spatial import cKDTree

    tree = cKDTree(anchors)
    Y, X = np.mgrid[0:h:5, 0:w:5]
    distance, indices = tree.query(np.c_[X.ravel(), Y.ravel()], k=10)
    wt = np.asarray(strength)[indices] ** 6 / (distance**2 + 14**2) ** 1.5
    delta = np.asarray(moves)[indices]
    wt /= 1 + np.sum((delta - np.median(delta, axis=1)[:, None]) ** 2, axis=2) / 20
    flow = (wt[..., None] * delta).sum(1) / (wt.sum(1)[:, None] + 0.000001)
    return cv.resize(flow.reshape((*X.shape, 2)).astype("f"), (w, h))
