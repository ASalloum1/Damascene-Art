"""Refine a half-turn on visible, mutually consistent corner patches only."""

import cv2 as cv
import numpy as np
from scipy.spatial.distance import cdist
from auto_face import polygon
from .field import invert
from .rim import matches


def kernel(a, b):
    d = cdist(a, b, "sqeuclidean")
    return np.exp(-d / 4000) + 0.45 * np.exp(-d / 490)


def anchors(a, b, safe):
    # Feature patches are separate from the unknown pixels in both views.
    v = cv.erode(np.uint8(safe), np.ones((23, 23), np.uint8), borderValue=0)
    pts = cv.goodFeaturesToTrack(a, 700, 0.006, 12, mask=v)
    if pts is None:
        return

    def search(g, h, x, y):
        window = 11
        rad = 20
        u = max(0, x - window - rad)
        w = max(0, y - window - rad)
        t = g[y - window : y + window + 1, x - window : x + window + 1]
        scores = cv.matchTemplate(
            h[w : y + window + rad + 1, u : x + window + rad + 1],
            t,
            cv.TM_CCOEFF_NORMED,
        )
        _, score, _, (i, j) = cv.minMaxLoc(scores)
        return i + u + window, j + w + window, score

    for x, y in np.int32(pts[:, 0]):
        i, j, s = search(a, b, x, y)
        if s < 0.68 or not v[j, i] or np.hypot(i - x, j - y) > 18:
            continue
        X, Y, t = search(b, a, i, j)
        if np.hypot(X - x, Y - y) > 1.5:
            continue
        yield [x, y, i - x, j - y]


def align(photo, mask, p, model):
    scale = 800 / max(mask.shape)
    wh = np.rint(np.array(mask.shape[::-1]) * scale).astype(int)
    g = cv.resize(
        cv.cvtColor(photo, cv.COLOR_BGR2GRAY), wh, interpolation=cv.INTER_AREA
    )
    seen = polygon(mask.shape, p) & ~mask
    valid = cv.resize(np.float32(seen), wh, interpolation=cv.INTER_AREA) > 0.99999
    # Invert the smooth distortion on a regular grid, then interpolate coordinates.
    yy, xx = np.mgrid[: wh[1] + 4 : 4, : wh[0] + 4 : 4]
    pts = np.c_[xx.ravel(), yy.ravel()]
    src, err = invert(pts / scale, model)
    grid = np.float32((src * scale).reshape(*xx.shape, 2))

    def dense(arr):
        return cv.remap(
            np.float32(arr),
            np.indices(g.shape, dtype="f")[::-1].transpose(1, 2, 0) / 4,
            None,
            cv.INTER_LINEAR,
        )

    xy = dense(grid)
    safe = (
        valid
        & (cv.remap(np.float32(valid), xy, None, cv.INTER_LINEAR) > 0.99999)
        & (dense(err.reshape(xx.shape)) < 0.001)
    )
    donor = cv.remap(g, xy, None, cv.INTER_LINEAR)
    dvalid = (cv.remap(np.float32(valid), xy, None, cv.INTER_LINEAR) > 0.99999) & (
        dense(err.reshape(xx.shape)) < 0.001
    )
    hole = cv.resize(np.uint8(mask), wh, interpolation=cv.INTER_NEAREST) > 0
    extra = list(matches(g, donor, valid, dvalid, hole))
    pts = np.array(list(anchors(g, donor, safe)) + extra, float)
    if len(pts) < 40:
        return
    X, D = pts[:, :2], pts[:, 2:]
    test = np.arange(len(X)) % 4 == 0
    A, V = X[~test], D[~test]
    near = np.argsort(cdist(A, A), 1)[:, 1:7]
    ok = np.linalg.norm(V - np.median(V[near], axis=1), axis=1) < 4.0
    A, V = A[ok], V[ok]
    if len(A) < 32:
        return
    W = np.linalg.solve(kernel(A, A) + np.eye(len(A)) * 0.12, V)
    e = np.linalg.norm(kernel(X[test], A) @ W - D[test], axis=1)
    original = np.linalg.norm(D[test], axis=1)
    q = float(np.quantile(e, 0.9))
    good = e < 4
    info = dict(
        rim_matches=len(extra),
        fit=len(A),
        checks=len(e),
        inliers=int(good.sum()),
        median=float(np.median(e)),
        p90=q,
        median_before=float(np.median(original)),
        scale=scale,
    )
    if (
        q > 800 * 0.023
        or good.mean() < 0.65
        or np.median(e) > np.median(original) + 0.4
    ):
        return
    # Require the target to be bracketed by the matched patches.
    hull = cv.convexHull(np.float32(A / scale))
    support = polygon(mask.shape, hull[:, 0])
    info["bracketed"] = float(support[mask].mean())
    if info["bracketed"] < 0.93:
        return
    return (A, W, scale), info, support


def transfer(photo, mask, p, model, warp, support):
    A, W, scale = warp
    seen = np.float32(polygon(mask.shape, p) & ~mask)
    y, x = np.where(mask & support & polygon(mask.shape, p))
    out = photo.copy()
    add = np.zeros_like(mask)
    if not len(y):
        return out, add
    # Interpolate the residual motion, then sample the original image only once.
    x0, y0 = x.min(), y.min()
    yy, xx = np.mgrid[y0 : y.max() + 10 : 8, x0 : x.max() + 10 : 8]
    d = (kernel(np.c_[xx.ravel(), yy.ravel()] * scale, A) @ W / scale).reshape(
        *xx.shape, 2
    )
    for idx in np.array_split(np.arange(len(y)), 1 + len(y) // 18000):
        pts = np.c_[x[idx], y[idx]]
        delta = cv.remap(
            np.float32(d),
            np.float32((pts - [x0, y0]) / 8)[:, None],
            None,
            cv.INTER_LINEAR,
        )[:, 0]
        src, err = invert(pts + delta, model)
        uv = np.float32(src[:, None])
        ok = (
            (cv.remap(seen, uv, None, cv.INTER_LINEAR)[:, 0] > 0.99999)
            & (err < 0.0005)
            & (np.linalg.norm(delta, axis=1) * scale < 18)
        )
        t = idx[ok]
        out[y[t], x[t]] = cv.remap(photo, uv, None, cv.INTER_LINEAR)[:, 0][ok]
        add[y[t], x[t]] = True
    return out, add
