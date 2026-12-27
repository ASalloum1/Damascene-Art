"""Fit opposite motif pairs in a rectified panel and test on disjoint locations."""

import cv2 as cv, numpy as np
from .plane import project, unit, polygon
from scipy.optimize import least_squares


def paired(photo, mask, p, rectified=True):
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
    if not rectified:
        scale = 1024 / max(mask.shape)
        g = cv.resize(
            cv.cvtColor(photo, cv.COLOR_BGR2GRAY),
            None,
            fx=scale,
            fy=scale,
            interpolation=cv.INTER_AREA,
        )
        good = cv.erode(
            np.uint8(
                cv.resize(
                    np.float32((~mask) & polygon(mask.shape, p)),
                    g.shape[::-1],
                    interpolation=cv.INTER_AREA,
                )
                > 0.99999
            ),
            np.ones((23, 23), np.uint8),
        )
        D = np.diag([scale, scale, 1.0]) @ np.linalg.inv(H)
    k, z = cv.SIFT_create(nfeatures=4400, contrastThreshold=0.022).detectAndCompute(
        g, good * 255
    )
    if len(k) < 50:
        return
    x = np.float32([a.pt for a in k])
    ang = np.float32([a.angle for a in k])
    pts = project(x, np.linalg.inv(D))
    cand = cv.BFMatcher().knnMatch(z, z, k=12)
    pairs = []
    for i, ls in enumerate(cand):
        for j in ls[1:]:
            t = j.trainIdx
            if j.distance > 255:
                break
            if (
                abs(abs(ang[i] - ang[t]) - 180) < 28
                and np.linalg.norm(pts[i] + pts[t]) < 0.53
                and np.linalg.norm(pts[i] - pts[t]) > 0.23
            ):
                pairs.append(tuple(sorted([i, t])))
                break
    if len(pairs) < 20:
        return
    a, b = pts[np.array(sorted(set(pairs))).T]
    # Do not let the reverse of a held-out pair appear in the fitting set.
    a, b = np.where((a[:, 0] > b[:, 0])[:, None], a, b), np.where(
        (a[:, 0] > b[:, 0])[:, None], b, a
    )
    test = ((np.floor((a[:, 0] + 1) * 6) + np.floor((a[:, 1] + 1) * 6)) % 4) == 0
    if (~test).sum() < 14 or test.sum() < 5:
        return
    src = np.vstack([a[~test], b[~test]])
    dst = np.vstack([b[~test], a[~test]])
    M, v = cv.findHomography(src * 400, dst * 400, cv.USAC_MAGSAC, 8.8, maxIters=5000)
    if M is None or v.sum() < 26:
        return
    ok = v.ravel() > 0

    def diff(z, x, y):
        e = x - z[:2]
        return z[:2] - e / np.maximum(0.3, 1 + e @ z[2:, None]) - y

    t = least_squares(
        lambda z: diff(z, src[ok], dst[ok]).ravel(),
        np.zeros(4),
        loss="soft_l1",
        f_scale=0.005,
        bounds=(-0.4, 0.4),
    ).x
    errors = np.linalg.norm(diff(t, a, b), axis=1)
    check = test & (errors < 0.017)
    hull = cv.convexHull(src[ok])
    if (
        check.sum() < 5
        or cv.contourArea(hull) < 0.65
        or np.linalg.norm(t[:2]) > 0.30
        or np.linalg.norm(t[2:]) > 0.35
    ):
        return
    T = np.eye(3)
    T[:2, 2] = -t[:2]
    T[2, :2] = t[2:] / 2
    T[2, 2] = 1 - t[2:] @ t[:2] / 2
    R = T @ H
    return R, dict(
        checks=int(check.sum()),
        fit=int(ok.sum() // 2),
        span=cv.contourArea(hull) / 4,
        median=float(np.median(errors[check])),
    )
