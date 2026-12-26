"""Refine a hexagonal reference plane from the visible repeated texture only."""

import numpy as np, cv2 as cv
from .planes import project, regular
from auto_face import polygon


def grid(check=False):
    a = np.linspace(0, np.pi / 3, 58, endpoint=False) + np.pi / 3 * np.arange(6)[:, None]
    r = np.linspace(0.15, 0.91, 86)
    r = r[(np.arange(len(r)) // 6) % 2 == int(check)]
    return (
        np.stack((r[:, None, None] * np.cos(a), r[:, None, None] * np.sin(a)), axis=3)
        .reshape(-1, 6 * 58, 2)
        .astype("f")
    )


def matrix(z):
    x, y, a, b, c, d = z
    return np.array([[1 + a, b, x], [b, 1 - a, y], [c, d, 1.0]])


def normalized(image, valid, sigma):
    def blur(a, s):
        return cv.GaussianBlur(a, (0, 0), s)

    def mean(a, s):
        return blur(a * valid, s) / np.maximum(0.00001, blur(valid, s))

    raw = mean(image, sigma)
    avg = mean(raw, sigma * 4)
    signal = (raw - avg) / np.sqrt(np.maximum(0, mean(raw**2, sigma * 4) - avg**2) + 180.0)
    return np.float32(signal)


def calc(z, im, v, uv, fit=False):
    xy = cv.perspectiveTransform(uv, matrix(z))
    coord = xy * 224 + 244

    def at(a):
        return cv.remap(a, coord, None, cv.INTER_LINEAR).reshape(len(uv), 6, 58)

    valid = at(v) > 0.99999
    val = at(im)
    if fit:
        x, y = np.moveaxis(xy, 2, 0)
        u, w = np.moveaxis(uv, 2, 0)
        gx, gy = [
            at(cv.Sobel(im, -1, i, 1 - i, ksize=3, scale=28)).reshape(x.shape) for i in [1, 0]
        ]
        dot = gx * x + gy * y
        J = (
            np.stack([gx, gy, gx * u - gy * w, gx * w + gy * u, -dot * u, -dot * w], -1)
            / (1 + z[4] * u + z[5] * w)[..., None]
        )
        J = J.reshape(len(uv), 6, 58, 6)
    errors = []
    derivs = []
    scores = []
    for k in (1, 2, 3):
        both = valid & np.roll(valid, k, 1)
        if k == 3:
            both[:, 3:] = False
        if both.sum() < 120:
            return None
        a = val[both]
        b = np.roll(val, k, 1)[both]
        scores.append(float(2 * (a * b).sum() / max(0.001, (a * a + b * b).sum())))
        if fit:
            errors.append(a - b)
            derivs.append(J[both] - np.roll(J, k, 1)[both])
    if not fit:
        return scores
    r = np.concatenate(errors).astype(float)
    j = np.vstack(derivs).astype(float)
    weight = (1 / (1 + (r / 1.2) ** 2))[:, None]
    return np.linalg.solve((j * weight).T @ j + np.eye(6) * 1e3, -(j * weight).T @ r)


def align(gray, mask, p):
    unit = regular(6)
    B, _ = cv.findHomography(unit, p)
    N = np.array([[224.0, 0, 244.0], [0, 224.0, 244.0], [0, 0, 1.0]])
    T = N @ np.linalg.inv(B)
    visible = polygon(mask.shape, p) & ~mask

    def warp(im):
        return cv.warpPerspective(im, T, (489, 489))

    image = warp(np.float32(np.where(visible, gray, 0)))
    v = np.float32(warp(np.float32(visible)) > 0.99999)
    train = grid()
    test = grid(True)
    z = np.zeros(6)
    initial = z.copy()
    for sigma in [4.5, 2.4, 1.3]:
        im = normalized(image, v, sigma)
        safe = cv.erode(v, np.ones((7, 7), np.uint8))
        for _ in range(13):
            move = calc(z, im, safe, train, True)
            if move is None:
                return None
            z += move * min(0.93, 0.025 / max(1e-8, np.linalg.norm(move)))
            if np.linalg.norm(move) < 0.00025:
                break
            if max(np.linalg.norm(z[:2]), np.linalg.norm(z[2:4]), np.linalg.norm(z[4:])) > 0.13:
                return None
    before = calc(initial, im, safe, test)
    after = calc(z, im, safe, test)
    if after is None or before is None:
        return None
    quality = float(np.median(after))
    return B @ matrix(z), dict(initial=before, check=after, quality=quality, correction=z.tolist())
