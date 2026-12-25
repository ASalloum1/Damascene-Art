"""Fit visible rail ends at fine scale and compensate for focal falloff."""

import cv2 as cv, numpy as np
from .register import lattice, blur, basis
from scipy import sparse
from scipy.sparse.linalg import spsolve


def edgefit(obs, d, flow, train, scale):
    h, w = obs.shape
    p = max(9, round(scale * 0.8))
    nx = (w - 1) // p + 4
    ny = (h - 1) // p + 4
    N = nx * ny
    y, x = np.where(train)
    if len(x) < 100:
        return flow
    B = basis(x, y, nx, ny, p)
    lap = lattice(nx, ny)
    R = 0.012 * lap + 0.009 * (lap @ lap) + 0.0008 * sparse.eye(N)
    R = sparse.block_diag([R, R], format="csr")
    uv = np.zeros((N, 2))
    q = np.c_[x, y] + flow[y, x]
    for sigma in [2.0, 1.1, 0.7]:
        # Normalized filtering of only the intact side, no grey halo at the break.
        den = blur(train, sigma)
        gg = blur(obs * train, sigma)[y, x] / np.maximum(0.001, den[y, x]) / 255.0
        dd = blur(d, sigma) / 255.0
        grad = np.dstack(
            [
                dd,
                cv.Sobel(dd, -1, 1, 0, scale=0.125),
                cv.Sobel(dd, -1, 0, 1, scale=0.125),
            ]
        )
        for _ in range(3):
            sample = np.float32(q + B @ uv)
            val, dx, dy = np.concatenate(
                [
                    cv.remap(grad, v[:, None], None, cv.INTER_LINEAR)[:, 0]
                    for v in np.array_split(sample, 1 + len(q) // 22000)
                ]
            ).T
            error = gg - val
            wt = (1 + (error / 0.37) ** 2) ** (-0.55)
            J = sparse.hstack(
                [B.multiply(dx[:, None]), B.multiply(dy[:, None])], format="csr"
            )
            upd = (
                spsolve(
                    J.T @ J.multiply(wt[:, None]) + R,
                    J.T @ (error * wt) - R @ uv.T.ravel(),
                )
                .reshape(2, N)
                .T
            )
            uv += upd * np.minimum(
                1, 1.8 / np.maximum(np.linalg.norm(upd, axis=1, keepdims=True), 0.001)
            )
    Y, X = np.mgrid[: h + 3 : 3, : w + 3 : 3]
    delta = basis(X.ravel().clip(0, w - 1), Y.ravel().clip(0, h - 1), nx, ny, p) @ uv
    grid = np.dstack(np.indices((h, w), dtype="f")[::-1])
    add = cv.remap(
        np.float32(delta.reshape(*X.shape, 2)), grid / 3, None, cv.INTER_CUBIC
    )
    return flow + add


def rail_lock(g, seen, src, coords, Q, pitch):
    # The last visible row of the interlace is bracketed by the matching trim.
    end = int(np.median([np.where(col)[0][-1] for col in src.T if col.any()]))
    col = src[end].sum()
    if pitch < 8 or col < 0.33 * src.any(axis=0).sum():
        return Q
    span = round(1.45 * pitch)

    def profile(u):
        z = g[max(0, u - span) : u + span]
        v = seen[max(0, u - span) : u + span]
        return (z * v).sum(1) / np.maximum(1, v.sum(1))

    e = round(np.median(coords[end, :, 1]))
    a = profile(e)
    center = round(np.median(Q[end, src[end], 1]))
    if min(center, e) < span or max(center, e) + span >= len(g):
        return Q
    b = profile(center)
    # A bright inner fillet flanked by the dark keyline and patterned panel.
    reach = round(0.67 * pitch)
    i = np.argmax(a[span - reach : span + reach]) + span - reach
    j = np.argmax(b[span - reach : span + reach]) + span - reach
    if a[i] < 160 or b[j] < 160 or a[i] - a[i + 5 : i + 13].min() < 52:
        return Q
    ref = (center + j - span) + (e + i - span) - coords[end, :, 1]
    correction = np.clip(ref - Q[end, :, 1], -pitch * 0.9, pitch * 0.9)
    weight = np.clip(1 - abs(coords[:, :, 1] - coords[end, :, 1]) / (pitch * 5), 0, 1)
    Q[:, :, 1] += correction * weight
    return Q


def detail(im, darkness):
    # Suppress ringing in flat mother-of-pearl, use higher gain for blurred donors.
    z = np.float32(im)
    low = blur(z, 1.55)
    strength = np.clip((blur(np.abs(z - low).mean(2), 2.6) - 1.5) / 8, 0, 1)
    shade = blur(z, 5)
    gain = (0.20 + 1.07 * darkness) * strength
    headroom = np.clip(np.minimum(z, 255 - z) / 54, 0.07, 1.0)
    signal = np.clip(gain[:, :, None] * (z - low) + 0.09 * (z - shade), -55, 55)
    return np.uint8(np.clip(z + signal * headroom, 0, 255))


def bridge(raw, far):
    """Recover fine inlays on the softer half of a panel."""
    z = np.float32(raw)
    # A short regularized inverse of the blur on distant donors.
    smooth = blur(z, 1.22)
    residual = blur(z - smooth, 0.62)
    deblur = z + np.clip(residual, -30, 30) * (0.9 * far**1.5)[:, :, None]
    crisp = detail(deblur, far)
    return crisp
