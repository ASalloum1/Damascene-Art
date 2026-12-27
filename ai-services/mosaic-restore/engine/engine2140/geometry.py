"""Estimate a lower face from parallel rails bounding a row of missing motifs."""

import cv2 as cv
import numpy as np
from .pipeline import require
from inlay.limit import classify


def locate(s, r):
    n, labels, stats, pts = cv.connectedComponentsWithStats(np.uint8(r))
    require(3 <= n <= 13, "Expected separate marks")
    x, y = pts[1:].T
    size = float(np.median(stats[1:, cv.CC_STAT_HEIGHT]))
    require(size >= 14 and np.ptp(x) > 1.3 * size, "No horizontal row")
    slope, offset = np.polyfit(x, y, 1)
    require(
        abs(slope) < 0.65 and max(abs(y - slope * x - offset)) < 0.32 * size,
        "Not a single band",
    )
    gray = cv.cvtColor(s, cv.COLOR_BGR2GRAY)
    raw = cv.createLineSegmentDetector(0).detect(gray)[0]
    require(raw is not None, "No rails")
    lines = []
    mid = x.mean()
    for seg in raw[:, 0].reshape(-1, 2, 2):
        (u, v), (j, k) = sorted(seg, key=lambda p: p[0])
        if j - u < 1.6 * size:
            continue
        a = (k - v) / (j - u)
        if abs(a - slope) > 0.085:
            continue
        b = v - a * u
        d = ((a - slope) * mid + b - offset) / size
        lines.append((d, float(u), float(j), float(a), float(b)))
    require(3 <= len(lines) <= 512, "Insufficient rail support")
    # Recover the interrupted lower silhouette from collinear segments.
    bottoms = []
    for d, l, h, a, b in lines:
        if not 0.25 < d < 0.99:
            continue
        group = [
            (u, j, p, q)
            for _, u, j, p, q in lines
            if abs(p - a) < 0.028
            and max(abs((p - a) * z + q - b) for z in (u, j)) < max(2, 0.05 * size)
        ]
        points = [(z, p * z + q) for u, j, p, q in group for z in (u, j)]
        l, h = min(points)[0], max(points)[0]
        if (
            h - l < max(5 * size, np.ptp(x) + size)
            or l > x.min() - 0.35 * size
            or h < x.max() + 0.35 * size
        ):
            continue
        a, b = np.polyfit(*np.array(points).T, 1)
        # A visible edge must separate timber from the plain backdrop.
        xx = np.arange(int(l) + 2, int(h) - 1)
        yy = np.rint(a * xx + b).astype(int)
        delta = max(3, round(0.13 * size))
        if min(yy) < delta or max(yy) + delta >= r.shape[0]:
            continue
        clean = ~(r[yy - delta, xx] | r[yy + delta, xx])
        if clean.sum() < 0.38 * len(xx):
            continue
        high = s[yy - delta, xx][clean].astype(float)
        low = s[yy + delta, xx][clean].astype(float)
        if (
            np.median(low.mean(1) - high.mean(1)) < 35
            or np.median(np.ptp(low, axis=1)) > 32
        ):
            continue
        bottoms.append((h - l, l, h, a, b))
    require(bottoms, "Missing lower edge")
    width, l, h, a, b = max(bottoms)
    # Choose the longest unbroken rail near the top of the panel.
    tops = []
    for d, u, j, p, q in lines:
        gap = np.array([(a - p) * z + b - q for z in (l, h)])
        if not (
            0.94 * size < min(gap)
            and max(gap) < 2.55 * size
            and 0.88 * width < j - u < 1.25 * width
            and max(abs(l - u), abs(h - j)) < 0.18 * width
            and min(gap) > 0.76 * max(gap)
            and d < -0.54
        ):
            continue
        tops.append((j - u, u, j, p, q))
    require(tops, "Missing upper rail")
    _, u, j, p, q = max(tops)
    quad = np.float32([[u, p * u + q], [j, p * j + q], [h, a * h + b], [l, a * l + b]])
    require(
        cv.isContourConvex(quad) and (quad >= 0).all() and (quad < r.shape[::-1]).all(),
        "Invalid panel",
    )
    W = round(width)
    H = round((quad[2:, 1].sum() - quad[:2, 1].sum()) / 2)
    require(W >= 3 * H and W <= 5000 and H >= 24, "Unsupported band proportions")
    hom = cv.getPerspectiveTransform(quad, np.float32([[0, 0], [W, 0], [W, H], [0, H]]))
    yy, xx = np.where(r)
    uv = cv.perspectiveTransform(np.float32([np.c_[xx, yy]]), hom)[0]
    require(
        np.min(uv) > 0
        and max(uv[:, 0]) < W
        and max(uv[:, 1]) < H + 0.17 * size
        and (uv[:, 1] > H).mean() < 0.07,
        "Loss crosses another face",
    )
    spill = np.zeros_like(r)
    spill[yy, xx] = uv[:, 1] > H
    return quad, hom, W, H, spill


def bound(quad, hom, r):
    # Use one inset patch as a lower bound for total area. Count even the
    # small overhang as loss, once, to keep the simulated estimate conservative.
    body = cv.fillConvexPoly(
        np.zeros(r.shape, "uint8"), np.rint(quad).astype("int32"), 1
    )

    def mass(mask):
        y, x = np.where(mask)
        z = hom[2, 0] * x + hom[2, 1] * y + hom[2, 2]
        require(z.size and z.min() > 0 and z.max() < z.min() * 2, "Unstable projection")
        return float(np.sum(z**-3))

    bottom = mass(cv.erode(body, np.ones((13, 13), "uint8")))
    upper = min(1.0, mass(cv.dilate(np.uint8(r), np.ones((5, 5), "uint8"))) / bottom)
    return dict(
        status=classify(0, upper),
        upper=upper,
        lower=0.0,
        estimated=True,
        basis="simulated_union_over_inset_front",
        assumes="no additional loss on remaining surfaces",
    )
