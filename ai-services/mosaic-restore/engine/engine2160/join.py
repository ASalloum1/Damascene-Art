"""Small edge corrections constrained by visible material on a single panel."""

import numpy as np
import cv2 as cv
from scipy.interpolate import RBFInterpolator
from engine2140.band import mapped, sample
from translation.align import normcorr


def adjust(g, loss, T, d):
    h, w = g.shape
    warped = cv.warpPerspective(
        g, T, (w, h), flags=cv.INTER_LINEAR | cv.WARP_INVERSE_MAP
    )
    dist = cv.distanceTransform(np.uint8(~loss), 2, 5)
    valid = (dist >= max(6, 0.037 * d)) & (dist <= 0.21 * d)
    valid[:4] = valid[-4:] = False
    valid[:, :4] = valid[:, -4:] = False
    yy, xx = np.where(valid)
    pts = np.float32(np.c_[xx, yy])
    core = cv.findContours(np.uint8(loss), cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE)[0]
    contour = max(core, key=cv.contourArea)[:, 0]
    ref = g[yy, xx]
    sm = cv.GaussianBlur(warped, (0, 0), 1.2)
    grad = np.dstack(
        [
            cv.Sobel(sm, cv.CV_32F, 1, 0, scale=0.125),
            cv.Sobel(sm, cv.CV_32F, 0, 1, scale=0.125),
        ]
    )
    steps = []
    for p in contour[:: max(1, len(contour) // 40)]:
        rr = np.sum((pts - p) ** 2, axis=1)
        keep = rr < (0.195 * d) ** 2
        if keep.sum() < 80:
            continue
        a = ref[keep]
        q = pts[keep]
        if a.std() < 18:
            continue
        weights = np.exp(-rr[keep] / (0.135 * d) ** 2)
        delta = np.zeros(2, dtype="f")
        for _ in range(14):
            b = sample(sm, q + delta)
            J = sample(grad, q + delta)
            err = a - b
            err -= np.median(err)
            wt = weights / np.maximum(abs(err) / 25, 1)
            H = (J.T * wt) @ J
            step = np.linalg.solve(H + np.eye(2) * len(q) * 0.6, (J.T * wt) @ err)
            delta += step
            if np.linalg.norm(step) < 0.07:
                break
        before = normcorr(a, sample(sm, q))
        after = normcorr(a, sample(sm, q + delta))
        if (
            after > 0.45
            and after >= before - 0.005
            and np.linalg.norm(delta) < 0.07 * d
        ):
            steps.append((p, delta))
    if len(steps) < 9:
        return None
    u, v = map(np.float32, zip(*steps))
    xy = np.where(loss)
    center = np.array([xy[1].mean(), xy[0].mean()])
    rbf = RBFInterpolator(
        np.vstack([u, center]) / d, np.vstack([v, [0, 0]]), smoothing=0.008
    )

    def warp(pts):
        delta = rbf(pts / d)
        return mapped(*(pts + delta).T, T)

    return warp


def tone(s, donor, xy, edge, observed, pred, offset):
    """Match local wood shades using nearby rim pixels of similar donor color."""
    from scipy.spatial import cKDTree

    value = sample(s, donor, cv.INTER_CUBIC).astype("f")
    diff = observed - pred - offset
    # Exclude pairs from opposite sides of high-contrast boundaries.
    good = np.max(abs(diff), 1) < 65
    radius = np.clip(np.sqrt(len(xy)) * 0.075, 4, 22)
    result = value + offset
    if good.sum() >= 60:
        tree = cKDTree(np.c_[edge[good] / radius, pred[good] / 32.0])
        for k in range(0, len(value), 8192):
            sl = slice(k, k + 8192)
            dist, idx = tree.query(np.c_[xy[sl] / radius, value[sl] / 32.0], k=36)
            weight = np.exp(-0.6 * dist**2)
            shift = (diff[good][idx] * weight[:, :, None]).sum(1) / (
                weight.sum(1)[:, None] + 0.25
            )
            result[sl] += np.clip(shift, -36, 36)
    return np.uint8(np.clip(np.rint(result), 0, 255))
