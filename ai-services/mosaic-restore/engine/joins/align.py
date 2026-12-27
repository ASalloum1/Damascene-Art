"""Refine a previously verified turn on the visible inner ring in symmetry coordinates."""

import cv2 as cv
import numpy as np
from scipy.optimize import least_squares


def turn(angle):
    a = np.deg2rad(angle)
    return np.float64([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1.0]])


def fit(raw, known, H, R, angle):
    # Deterministic disjoint spatial blocks for fitting and verification.
    s = 96
    mid = round(2.6 * s)
    B = np.float64([[s / R, 0, mid], [0, s / R, mid], [0, 0, 1.0]])
    P = B @ np.linalg.inv(H)
    size = (2 * mid + 1,) * 2
    lum = cv.warpPerspective(cv.cvtColor(raw, cv.COLOR_BGR2GRAY), P, size).astype("f")
    good = cv.warpPerspective(np.float32(known), P, size) > 0.99999
    dist = cv.distanceTransform(good.astype("uint8"), cv.DIST_L2, 5)
    y, x = np.mgrid[-mid : mid + 1 : 2, -mid : mid + 1 : 2]
    rad = np.hypot(x, y)
    keep = (rad > 0.45 * s) & (rad < 1.78 * s) & (dist[::2, ::2] > 6)
    points = np.column_stack([x[keep], y[keep]]).astype("f")
    if len(points) < 650:
        return None
    z0 = points @ turn(-angle)[:2, :2].T

    def sample(im, xy):
        return cv.remap(im, np.float32(xy + mid)[:, None], None, cv.INTER_LINEAR)[:, 0]

    valid = sample(dist, z0) > 8
    src = points[valid]
    target = z0[valid]
    hold = np.mod(np.floor(src[:, 0] / 18) + 2 * np.floor(src[:, 1] / 18), 4) == 0
    if hold.sum() < 150 or (~hold).sum() < 450:
        return None

    def warp(t, q):
        return q + q @ t[:4].reshape(2, 2).T / s + t[4:]

    def blur(a, sigma):
        return cv.GaussianBlur(a, (0, 0), sigma)

    u = target[~hold]
    v = src[~hold]
    t = np.zeros(6)
    for sigma in [3.8, 1.75]:
        img = blur(lum, sigma)
        obs = sample(img, v)
        gx = cv.Sobel(img, -1, 1, 0, scale=0.125)
        gy = cv.Sobel(img, -1, 0, 1, scale=0.125)

        def fun(t):
            xy = warp(t, u)
            return np.r_[np.where(sample(dist, xy) > 4, sample(img, xy) - obs, 0), t * 2]

        def jac(t):
            xy = warp(t, u)
            dx, dy = sample(gx, xy), sample(gy, xy)
            vals = np.column_stack([u * dx[:, None] / s, u * dy[:, None] / s, dx, dy])
            vals[sample(dist, xy) <= 4] = 0
            return np.vstack([vals, np.eye(6) * 2])

        t = least_squares(
            fun, t, jac=jac, bounds=(-9, 9), loss="soft_l1", f_scale=26, max_nfev=24
        ).x
    xy = warp(t, target)
    check = (sample(dist, xy) > 5) & hold
    if check.sum() < 130:
        return None
    im = blur(lum, 1.75)

    def metric(sel):
        a, b = sample(im, src[sel]), sample(im, xy[sel])
        a -= a.mean()
        b -= b.mean()
        return float((a @ b) / np.sqrt(max(1.0, (a @ a) * (b @ b))))

    corr = metric(check)
    inner = check & (np.linalg.norm(src, axis=1) < 1.36 * s)
    A = np.eye(3)
    A[:2, :2] += t[:4].reshape(2, 2) / s
    A[:2, 2] = t[4:] * R / s
    T = H @ A @ turn(-angle) @ np.linalg.inv(H)
    hull = cv.convexHull(src[~hold]).reshape(-1, 2)
    spread = cv.contourArea(hull) / (np.pi * (1.78 * s) ** 2)
    contour = cv.perspectiveTransform((hull * R / s)[:, None], H)[:, 0]
    return T, dict(
        spread=float(spread),
        hull=contour.tolist(),
        inner_checks=int(inner.sum()),
        angle=angle,
        check=corr,
        pairs=int(check.sum()),
        inner=metric(inner) if inner.sum() > 60 else None,
        adjust=t.tolist(),
    )
