"""Fit local symmetry transforms using only observed pixels and disjoint spatial tiles."""

import cv2 as cv, numpy as np
from join_light.fit import project, pull as remap


def smooth(a, s):
    return cv.GaussianBlur(a, (0, 0), s)


def alignment(im, m, component, sx, sy, dx=0, dy=0):
    h, w = m.shape
    x, y, ww, hh = cv.boundingRect(component.astype("uint8"))
    size = max(ww, hh)
    cx, cy = x + ww / 2, y + hh / 2
    scale = max(size, 100)
    pad = int(0.61 * scale)
    valid = cv.distanceTransform(np.uint8(~m), cv.DIST_L2, 5)
    step = max(2, int(scale / 82))
    Y, X = np.mgrid[
        max(y - pad, 0) : min(y + hh + pad, h) : step,
        max(x - pad, 0) : min(x + ww + pad, w) : step,
    ].astype("f")
    keep = (
        (valid[Y.astype(int), X.astype(int)] > 4)
        & (X > w * 0.047)
        & (X < w * 0.953)
        & (Y > h * 0.047)
        & (Y < h * 0.953)
    )
    X, Y = X[keep], Y[keep]
    if len(X) < 350:
        return
    test = (X // 21 + 2 * (Y // 21)) % 4 == 0
    a = (X - cx) / scale
    b = (Y - cy) / scale
    u = X * sx + ((w - 1) if sx < 0 else 0) + dx
    v = Y * sy + ((h - 1) if sy < 0 else 0) + dy
    gray = cv.cvtColor(im, cv.COLOR_BGR2GRAY).astype("f")
    d = valid[Y.astype(int), X.astype(int)]
    p = np.zeros(6)

    def calc():
        return u + p[0] + p[1] * a + p[2] * b, v + p[3] + p[4] * a + p[5] * b

    def sample(u, v):
        return (
            (pull(valid, u, v).ravel() > guard)
            & (d > guard)
            & (u > 0.039 * w)
            & (u < 0.961 * w)
            & (v > 0.039 * h)
            & (v < 0.961 * h)
        )

    def score(u, v, t):
        ok = sample(u, v) & (test == t)
        if ok.sum() < 100:
            return -1
        L = base[ok]
        R = pull(sig, u[ok], v[ok]).ravel()
        if min(L.std(), R.std()) < 3:
            return -1
        return float(np.corrcoef(L, R)[0, 1])

    for s in [4.0, 2.2, 1.15]:
        sig = smooth(gray, s) - smooth(gray, s * 3.3)
        guard = max(s * 2.25, 4)
        base = sig[Y.astype(int), X.astype(int)]
        if s == 4:
            _, p[0], p[3] = max(
                (score(u + i, v + j, False) - 0.001 * (abs(i) + abs(j)), i, j)
                for i in range(-24, 25, 4)
                for j in range(-24, 25, 4)
            )
        gx = cv.Sobel(sig, cv.CV_32F, 1, 0, scale=0.125)
        gy = cv.Sobel(sig, cv.CV_32F, 0, 1, scale=0.125)
        for n in range(20):
            U, V = calc()
            idx = sample(U, V) & ~test
            if idx.sum() < 220:
                return

            def take(q):
                return pull(q, U[idx], V[idx]).ravel()

            xg, yg = take(gx), take(gy)
            r = base[idx] - take(sig)
            weight = 1 / (1 + (r / 24) ** 2) / (1 + 2 * (a[idx] ** 2 + b[idx] ** 2))
            jac = np.stack(
                [xg, xg * a[idx], xg * b[idx], yg, yg * a[idx], yg * b[idx]], 1
            )
            A = jac.T * weight
            damping = np.diag([18, 270, 270] * 2)
            dp = np.linalg.solve(A @ jac + damping, A @ r - damping @ p)
            p += np.clip(0.85 * dp, -3, 3)
            if max(abs(dp)) < 0.015:
                break
    U, V = calc()
    fit = score(U, V, False)
    check = score(U, V, True)
    sig = smooth(gray, 3.1) - smooth(gray, 10)
    base = sig[Y.astype(int), X.astype(int)]
    guard = 7.0
    coarse = score(U, V, True)
    q = sample(U, V) & ~test
    pts = np.stack([X[q], Y[q]], 1).astype("int32")
    if len(pts) < 3:
        return
    support = cv.fillConvexPoly(np.zeros_like(m, "uint8"), cv.convexHull(pts), 1)
    if np.max(abs(p[[1, 2, 4, 5]])) > scale * 0.135 or max(abs(p)) > 44:
        return
    T = np.array(
        [
            [
                sx + p[1] / scale,
                p[2] / scale,
                p[0] + dx + (w - 1 if sx < 0 else 0) - (p[1] * cx + p[2] * cy) / scale,
            ],
            [
                p[4] / scale,
                sy + p[5] / scale,
                p[3] + dy + (h - 1 if sy < 0 else 0) - (p[4] * cx + p[5] * cy) / scale,
            ],
            [0.0, 0.0, 1.0],
        ]
    )
    yy, xx = np.where(component)
    tx, ty = project(T, xx, yy)
    usable = pull(valid, tx, ty).ravel() > 2
    return dict(
        coarse=round(coarse, 4),
        support=float(support[component].mean()),
        transform=T.tolist(),
        fit=round(fit, 4),
        check=round(check, 4),
        samples=int((test & sample(U, V)).sum()),
        available=float(usable.mean()),
        flip=[sx, sy],
    )


def reflect(raw, mask, before, remaining, H, size, report):
    from .register import adjust

    warp = lambda q: cv.warpPerspective(q, H, size)
    m = warp(mask.astype("f")) > 0
    plane = warp(raw)
    a = warp(remaining.astype("f")) > 0
    cnt, regions, stats, _ = cv.connectedComponentsWithStats(np.uint8(a))
    out = before.copy()
    filled = np.zeros_like(mask)
    src = np.zeros_like(mask, dtype="uint8")
    y, x = np.nonzero(remaining)
    u, v = project(H, x, y)
    idx = pull(regions.astype("f"), u, v, cv.INTER_NEAREST).ravel()
    valid = cv.distanceTransform((~mask).astype("uint8"), cv.DIST_L2, 5)
    for i in range(1, cnt):
        if stats[i, 4] < 200:
            continue
        component = regions == i
        choices = [
            alignment(plane, m, component, sx, sy)
            for sx, sy in [(-1, 1), (1, -1), (-1, -1)]
        ]
        choices = [r for r in choices if r]
        report.append(choices)
        for r in sorted(
            choices, key=lambda p: p["available"] + 0.55 * p["check"], reverse=True
        ):
            if r["available"] < 0.34 or r["support"] < 0.98:
                continue
            if min(r["fit"], r["check"]) < 0.26 and not (
                r["coarse"] > 0.23 and r["fit"] > 0.21 and r["check"] > 0.08
            ):
                continue
            T = np.linalg.inv(H) @ np.array(r["transform"]) @ H
            tx, ty = project(T, x, y)
            ix, iy = project(np.array(r["transform"]), u, v)
            pick = (
                (idx == i)
                & ~filled[y, x]
                & (pull(valid, tx, ty).ravel() > 3)
                & (ix >= 2)
                & (iy >= 2)
                & (ix < size[0] - 3)
                & (iy < size[1] - 3)
            )
            yy, xx = y[pick], x[pick]
            if not len(xx):
                continue
            out[yy, xx] = adjust(raw, before, mask, remaining, T, yy, xx, r)
            filled[yy, xx] = True
            src[yy, xx] = 40
    return out, src


def pull(a, x, y, mode=cv.INTER_LINEAR):
    if x.ndim == 1 and len(x) > 30000:
        return np.concatenate(
            [
                remap(a, x[i : i + 30000], y[i : i + 30000], mode)
                for i in range(0, len(x), 30000)
            ]
        )
    return remap(a, x, y, mode)
