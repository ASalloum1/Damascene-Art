"""Model midpoints of opposite inlays as an even field in half-displacement coordinates."""

import cv2 as cv, numpy as np
from auto_face import polygon
from face_v2.orbit import normalized


def basis(u):
    x, y = u.T
    return np.stack(
        (
            np.ones_like(x),
            x * x,
            x * y,
            y * y,
            x**4,
            x**3 * y,
            x * x * y * y,
            x * y**3,
            y**4,
        ),
        1,
    )


def estimate(photo, mask, p, center):
    scale = 580 / max(mask.shape)
    shape = tuple(np.rint(np.array(mask.shape[::-1]) * scale).astype(int))
    g = cv.cvtColor(photo, cv.COLOR_BGR2GRAY)
    g[mask] = 127
    visible = polygon(mask.shape, p) & ~mask
    g = cv.resize(np.float32(g), shape, interpolation=cv.INTER_AREA)
    v = np.float32(
        cv.resize(np.float32(visible), shape, interpolation=cv.INTER_AREA) > 0.99999
    )
    c = np.array(center) * scale
    span = np.ptp(p, axis=0).max() * 0.5 * scale
    a, b = np.split(np.float64(p) * scale, 2)
    u = (a - b) / (2 * span)
    target = ((a + b) / 2 - c) / span
    F = basis(u)
    z = np.linalg.solve(
        F.T @ F + np.diag([20, 0.025, 0.025, 0.025, 1, 1, 1, 1, 1]), F.T @ target
    )
    yy, xx = np.mgrid[-1:1:0.009, 0:1:0.009]
    uv = np.c_[xx.ravel(), yy.ravel()]
    uv = uv[np.linalg.norm(uv, axis=1) < 1.07]
    B = basis(uv)
    check = (np.floor(uv[:, 0] * 8) + np.floor(uv[:, 1] * 8)) % 4 == 0
    z0 = z.copy()
    for sigma in [5, 3, 1.8, 1.1]:
        im = normalized(g, v, sigma)
        r = 2 * int(np.ceil(sigma)) + 3
        safe = cv.erode(v, np.ones((r, r), np.uint8))
        field = np.dstack(
            [
                im,
                safe,
                cv.Sobel(im, -1, 1, 0, scale=span / 8),
                cv.Sobel(im, -1, 0, 1, scale=span / 8),
            ]
        )

        def sample(x):
            return cv.remap(
                field, np.float32(c + span * x)[:, None], None, cv.INTER_LINEAR
            )[:, 0]

        for it in range(25):
            d = B @ z
            a1 = sample(d + uv)
            a2 = sample(d - uv)
            ok = (a1[:, 1] > 0.99999) & (a2[:, 1] > 0.99999)
            take = ok & ~check
            if take.sum() < 750:
                return None
            delta = (a1[take, 0] - a2[take, 0]).astype(float)
            j = ((a1[take, 2:] - a2[take, 2:])[:, None, :] * B[take, :, None]).reshape(
                -1, 18
            )
            w = 1 / (1 + (delta / 1.1) ** 2)
            ridge = np.repeat(np.array([5, 1, 1, 1, 4, 4, 4, 4, 4]) * len(delta), 2)
            step = np.linalg.solve(
                (j.T * w) @ j + np.diag(ridge),
                -j.T @ (delta * w) - ridge * (z - z0).ravel(),
            ).reshape(9, 2)
            z += step * min(0.92, 0.018 / max(1e-8, np.abs(B @ step).max()))
            if np.linalg.norm(step) < 0.00015:
                break
        test = check & ok
        if test.sum() < 300:
            return None
        quality = float(np.corrcoef(a1[test, 0], a2[test, 0])[0, 1])
    return z, quality, center, span / scale


def invert(points, model):
    z, _, c, scale = model
    pts = (points - c) / scale
    u = pts.copy()
    for _ in range(20):
        u = np.clip(pts - basis(u) @ z, -1.45, 1.45)
    error = np.linalg.norm(u + basis(u) @ z - pts, axis=1)
    return points - 2 * u * scale, error
