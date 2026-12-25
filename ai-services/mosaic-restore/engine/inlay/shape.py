"""Fit projected diamond tips using opposing straight segments in the visible face."""

import numpy as np, cv2 as cv, json
from pathlib import Path

cfg = json.loads(Path(__file__).with_name("config.json").read_text())


def geom(im, m, n, log):
    h, w = m.shape
    flat = n in (4, 8) and 1.35 < w / h < 2.65
    if not flat and not (n == 6 and 0.97 < w / h < 1.32):
        return
    g = cv.cvtColor(im, cv.COLOR_BGR2GRAY)
    veto = cv.dilate(np.uint8(m), np.ones((7, 7), "uint8"))
    lines = cv.createLineSegmentDetector().detect(g)[0]
    if lines is None:
        return
    pts = []
    for sign in [-1, 1]:
        arms = []
        for x, y, X, Y in lines.reshape(-1, 4).astype(float):
            if x > X:
                x, X, y, Y = X, x, Y, y
            a = (Y - y) / (X - x + 1e-9)
            if not ((0.29 < abs(a) < 0.56) if flat else (0.81 < abs(a) < 1.31)):
                continue
            if X - x < max(14, w * 0.018) or not 0.32 * h < (y + Y) / 2 < 0.65 * h:
                continue
            if (
                veto[round((y + Y) / 2), round((x + X) / 2)]
                or not 0.11 * w < sign * ((x + X - w) / 2) < 0.43 * w
            ):
                continue
            arms.append((X - x, x if sign < 0 else X, a, y - a * x))
        pairs = []
        for l, tip, a, b in arms:
            for L, end, A, B in arms:
                if a < 0 or A > 0 or abs(A + a) > 0.13 * abs(a):
                    continue
                X = (B - b) / (a - A)
                Y = X * a + b
                if (
                    not 0.19 * w < (X - w * 0.5) * sign < 0.426 * w
                    or abs(Y - h * 0.49) > 0.062 * h
                ):
                    continue
                mismatch = max(abs(X - tip), abs(X - end))
                if mismatch > 0.032 * w:
                    continue
                score = (
                    min(l, L)
                    + 0.24 * (l + L)
                    - 0.66 * mismatch
                    + 0.07 * (X - w * 0.5) * sign
                )
                pairs.append((score, X, Y, (a - A) / 2))
        if pairs:
            pts.append(max(pairs))
    log["tip_evidence"] = pts
    if flat:
        if not pts:
            return
        if len(pts) == 2:
            (_, x, y, a), (_, X, Y, A) = pts
            if (
                abs(a - A) > 0.075
                or abs((x + X) / 2 - w / 2) > 0.04 * w
                or abs(Y - y) > 0.05 * h
            ):
                return
            cx, cy = (X + x) / 2, (Y + y) / 2
            rx = (X - x) / 2
            ry = rx * (a + A) * 0.5
            slope = (Y - y) / (X - x)
        else:
            score, x, y, a = pts[0]
            if score < w * 0.023 or not 0.22 < abs(x / w - 0.5) < 0.41:
                return
            cx, cy = w / 2, y
            rx = abs(x - cx)
            ry = rx * a
            slope = 0.0
        if not 0.136 < ry / h < 0.355:
            return
    else:
        # A measured apex plus reflections of an even polygon. Require
        # contrast on both halves of the visible ring for the pose.
        if not pts:
            return
        _, x, y, a = max(pts)
        cx, cy = w / 2, y
        rx = abs(x - cx)
        ry = rx * a
        slope = 0
        if not 0.21 < rx / w < 0.35 or not 0.23 < ry / h < 0.40:
            return
    return np.array([cx, cy, rx, ry, slope])


def refine(im, m, d, info):
    """Coarse-to-fine half-turn registration, with disjoint visible control strips."""
    cx, cy, rx, ry, s = d
    gray = cv.cvtColor(im, cv.COLOR_BGR2GRAY)
    gray = cv.GaussianBlur(gray, (5, 5), 1.2)
    gray = gray.astype("f") - 0.9 * cv.GaussianBlur(gray, (0, 0), 10).astype("f")
    valid = cv.erode(np.uint8(~m), np.ones((9, 9), "uint8"))
    h, w = m.shape
    y, x = np.mgrid[0:h:4, 0:w:4]
    ok = (
        (valid[y, x] > 0)
        & (abs(y - cy) < ry * 1.4)
        & (abs(x - cx) < min(rx * 1.6, 0.42 * w))
        & (x < cx)
    )
    y, x = y[ok], x[ok]
    if len(y) < 320:
        return

    def score(a, b, holdout):
        tx, ty = int(round(a * 2)) - x, int(round(b * 2)) - y
        g = (
            (tx >= 0)
            & (tx < w)
            & (ty >= 0)
            & (ty < h)
            & (((y // 24) % 3 == 0) == holdout)
        )
        idx = np.flatnonzero(g)
        idx = idx[valid[ty[idx], tx[idx]] > 0]
        if len(idx) < 120:
            return -1.0
        l = gray[y[idx], x[idx]].astype(float)
        r = gray[ty[idx], tx[idx]].astype(float)
        if min(l.std(), r.std()) < 9:
            return -1.0
        return float(np.corrcoef(l, r)[0, 1])

    a, b = cx, cy
    for step in [3.0, 0.5]:
        f, a, b = max(
            (score(i, j, False), i, j)
            for i in np.round(a * 2) / 2 + np.arange(-4, 5) * step
            for j in np.round(b * 2) / 2 + np.arange(-4, 5) * step
        )
    check = score(a, b, True)
    info["half_turn"] = [f, check, a, b]
    if f < 0.39 or check < 0.26:
        return
    if len(info["tip_evidence"]) == 1:
        _, x, y, t = info["tip_evidence"][0]
        rx = abs(x - a)
        ry = rx * t
        if abs(y - b) > 0.15 * ry:
            return
    return np.array([a, b, rx, ry, s])
