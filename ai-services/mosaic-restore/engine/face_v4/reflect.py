"""Estimate a single projective mirror from disjoint same-lid SIFT pairs."""

import numpy as np, cv2 as cv
from scipy.optimize import least_squares
from .plane import project, unit


def mirrors(photo, mask, p):
    H = cv.getPerspectiveTransform(p, unit)
    l = np.linalg.norm(np.roll(p, 1, 0) - p, axis=1)
    ratio = np.clip(np.sqrt(l[1] * l[3] / (l[0] * l[2])), 0.38, 2.7)
    w, h = np.rint(1050 * np.array([min(1, ratio), min(1, 1 / ratio)])).astype(int)
    D = np.float64([[w / 2, 0, w / 2], [0, h / 2, h / 2], [0, 0, 1]])
    A = D @ H

    def warp(x):
        return cv.warpPerspective(x, A, (w, h))

    g = warp(cv.cvtColor(photo, cv.COLOR_BGR2GRAY))
    good = cv.erode(
        np.uint8(warp(np.float32(~mask)) > 0.99999),
        np.ones((29, 29), np.uint8),
        borderValue=0,
    )

    def keys(a, v):
        k, z = cv.SIFT_create(nfeatures=3500, contrastThreshold=0.022).detectAndCompute(
            a, v * 255
        )
        if len(k) < 32:
            return None, None
        return project(np.float32([a.pt for a in k]), np.linalg.inv(D)), z

    l, z = keys(g, good)
    if z is None:
        return
    r, b = keys(cv.flip(g, 1), cv.flip(good, 1))
    if b is None:
        return
    r[:, 0] = -r[:, 0] - 2 / w
    cand = cv.BFMatcher().knnMatch(z, b, k=12)
    for axis in (0, 1):
        P = np.eye(3) if not axis else np.eye(3)[[1, 0, 2]]
        x = l[:, [axis, 1 - axis]]
        y = r[:, [axis, 1 - axis]]
        pairs = []
        for i, ls in enumerate(cand):
            if x[i, 0] < 0.07:
                continue
            for j in ls:
                t = j.trainIdx
                if j.distance > 255:
                    break
                if (
                    y[t, 0] < -0.07
                    and abs(x[i, 0] + y[t, 0]) < 0.43
                    and abs(x[i, 1] - y[t, 1]) < 0.27
                ):
                    pairs.append((i, t))
                    break
        if len(pairs) < 20:
            continue
        i, j = np.array(pairs).T
        a = x[i]
        b1 = y[j]
        test = ((np.floor((a[:, 0] + 1) * 6) + np.floor((a[:, 1] + 1) * 6)) % 4) == 0
        if (~test).sum() < 14 or test.sum() < 5:
            continue
        src = np.vstack([a[~test], b1[~test]])
        dst = np.vstack([b1[~test], a[~test]])
        M, v = cv.findHomography(src * 400, dst * 400, cv.USAC_MAGSAC, 8, maxIters=6000)
        if M is None or v.sum() < 24:
            continue
        ok = v.ravel() > 0

        def reflection(z):
            direction = np.array([1.0, z[0], z[1]])
            line = np.array([1.0, z[2], z[3]])
            return np.eye(3) - 2 * np.outer(direction, line) / (direction @ line)

        def diff(z, x, y):
            tmp = x.astype(float) @ reflection(z)[:, :2].T + reflection(z)[:, 2]
            return tmp[:, :2] / np.maximum(0.3, tmp[:, 2:]) - y

        t = least_squares(
            lambda z: diff(z, src[ok], dst[ok]).ravel(),
            np.zeros(4),
            loss="soft_l1",
            f_scale=0.005,
            bounds=(-0.32, 0.32),
        ).x
        err = np.linalg.norm(diff(t, a, b1), axis=1)
        check = test & (err < 0.018)
        goodfit = (err < 0.021) & ~test
        hull = (
            cv.convexHull(np.vstack([a[goodfit], b1[goodfit]]))
            if goodfit.sum()
            else None
        )
        if check.sum() < 5 or goodfit.sum() < 12 or cv.contourArea(hull) < 0.65:
            continue
        T = P @ H
        Z = np.linalg.inv(T) @ reflection(t) @ T
        yield "mirror_" + str(axis), Z, dict(
            checks=int(check.sum()),
            fit=int(goodfit.sum()),
            span=cv.contourArea(hull) / 4,
            median=float(np.median(err[check])),
        )
