"""Elastic registration of whole crossings. Fit both transverse edges together."""

import cv2 as cv, numpy as np
from scipy import sparse
from scipy.sparse.linalg import spsolve


def basis(x, y, nx, ny, p):
    x = x / p + 1
    y = y / p + 1

    def spline(v):
        t = v - np.floor(v)
        return [
            (1 - t) ** 3 / 6,
            (4 - 6 * t**2 + 3 * t**3) / 6,
            (1 + 3 * t + 3 * t * t - 3 * t**3) / 6,
            t**3 / 6,
        ]

    ix, iy = np.int32(x) - 1, np.int32(y) - 1
    wx, wy = spline(x), spline(y)
    idx = np.stack([(iy + j) * nx + ix + i for j in range(4) for i in range(4)], 1)
    weights = np.stack([a * b for b in wy for a in wx], 1)
    return sparse.csr_matrix(
        (weights.ravel(), idx.ravel(), np.arange(len(x) + 1) * 16),
        shape=(len(x), ny * nx),
    )


def blur(x, s):
    return cv.GaussianBlur(np.float32(x), (0, 0), s)


def rails(g, pitch):
    k = int(round(pitch * 0.38)) * 2 + 1
    # Close bright perforations in dark ribbons without joining neighbouring rails.
    return cv.morphologyEx(
        np.clip((166 - np.float32(g)) / 115, 0, 1),
        cv.MORPH_CLOSE,
        cv.getStructuringElement(cv.MORPH_ELLIPSE, (k, k)),
    )


def lattice(nx, ny):
    N = nx * ny
    t = np.arange(N).reshape(ny, nx)
    i = np.r_[t[:, :-1].ravel(), t[:-1, :].ravel()]
    j = np.r_[t[:, 1:].ravel(), t[1:, :].ravel()]
    lap = sparse.coo_matrix(
        (
            np.tile([1.0, -1.0, -1.0, 1.0], len(i)),
            (
                np.column_stack([i, i, j, j]).ravel(),
                np.column_stack([i, j, i, j]).ravel(),
            ),
        ),
        shape=(N, N),
    ).tocsr()
    return lap


def align(g, donor, train, pitch):
    h, w = g.shape
    p = max(14, round(1.7 * pitch))
    nx = (w - 1) // p + 4
    ny = (h - 1) // p + 4
    y, x = np.where(train)
    y, x = y[::3], x[::3]
    if len(y) < 300:
        return
    B = basis(x, y, nx, ny, p)
    N = nx * ny
    du = np.zeros((N, 2))
    lap = lattice(nx, ny)
    # Penalties on slope and curvature preserve the width and common direction through a crossing.
    I = sparse.eye(N, format="csr")
    L = 0.024 * lap + 0.056 * (lap @ lap) + 0.00013 * I
    reg = sparse.block_diag([L, L], format="csr")
    ga, da = rails(g, pitch), rails(donor, pitch)
    for sigma, weight, steps in [
        (0.41, 0.1, 8),
        (0.23, 0.24, 7),
        (0.108, 0.48, 6),
        (0.058, 0.70, 4),
    ]:
        smooth = max(0.72, pitch * sigma)
        gg = blur(ga * (1 - weight) + (1 - np.float32(g) / 255) * weight, smooth)
        dd = blur(da * (1 - weight) + (1 - np.float32(donor) / 255) * weight, smooth)
        grad = np.dstack(
            [
                dd,
                cv.Sobel(dd, -1, 1, 0, scale=0.125),
                cv.Sobel(dd, -1, 0, 1, scale=0.125),
            ]
        )
        for _ in range(steps):
            sample = np.float32(np.c_[x, y] + B @ du)
            val, dx, dy = np.concatenate(
                [
                    cv.remap(grad, q[:, None], None, cv.INTER_LINEAR)[:, 0]
                    for q in np.array_split(sample, 1 + len(x) // 24000)
                ]
            ).T
            error = gg[y, x] - val
            wt = (1 + (error / (0.17 + sigma * 0.45)) ** 2) ** (-0.55)
            J = sparse.hstack(
                [B.multiply(dx[:, None]), B.multiply(dy[:, None])], format="csr"
            )
            R = reg * (0.44 if sigma > 0.3 else 1.0)
            update = (
                spsolve(
                    J.T @ J.multiply(wt[:, None]) + R + 0.00008 * sparse.eye(2 * N),
                    J.T @ (error * wt) - R @ du.T.ravel(),
                )
                .reshape(2, N)
                .T
            )
            du += update * np.minimum(
                1,
                0.32
                * pitch
                / np.maximum(np.linalg.norm(update, axis=1, keepdims=True), 0.001),
            )
            if abs(update).max() < 0.045:
                break
    Y, X = np.mgrid[: h + 5 : 5, : w + 5 : 5]
    delta = basis(X.ravel().clip(0, w - 1), Y.ravel().clip(0, h - 1), nx, ny, p) @ du
    field = cv.remap(
        np.float32(delta.reshape(*X.shape, 2)),
        np.dstack(np.indices((h, w), dtype="f")[::-1]) / 5,
        None,
        cv.INTER_CUBIC,
    )
    return field
