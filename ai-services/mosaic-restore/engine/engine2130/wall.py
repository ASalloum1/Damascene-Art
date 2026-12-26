"""Single synthetic loss on upright neighboring timber panels."""

import json
import cv2 as cv
import numpy as np
from .pipeline import require
from engine2100.wall_geometry import segments
from engine2120.transfer import edge_tone
from engine2100.restore import rotation, CONFIG
from engine270.panels import corr
from auto_face import polygon
from inlay.limit import classify


def proposals_for(s, r):
    L = segments(s, r)
    x, y, w, h = cv.boundingRect(np.uint8(r))
    cx, cy = x + w / 2, y + h / 2
    gray = cv.cvtColor(s, cv.COLOR_BGR2GRAY)
    raw = cv.createLineSegmentDetector(0).detect(gray)[0]
    require(raw is not None, "Missing edges")
    raw = raw[:, 0, :]
    dx, dy = raw[:, 2] - raw[:, 0], raw[:, 3] - raw[:, 1]
    vertical = raw[
        (abs(dx) < 0.12 * abs(dy))
        & (abs(dy) > 0.5 * h)
        & (abs(raw[:, 1] + raw[:, 3] - 2 * cy) < 3 * h)
    ]

    def vertical_line(minx, maxx):
        opts = [z for z in vertical if minx < z[0] < maxx]
        require(opts, "Missing side endpoint")
        u, v, j, k = max(opts, key=lambda z: abs(z[3] - z[1]))
        return np.polyfit([v, k], [u, j], 1)

    l = vertical_line(x - 0.6 * w, x - 5)
    right = vertical_line(x + w + 0.55 * w, x + w + 1.65 * w)

    def intersect(line, v):
        k, b = line
        t, c = v
        u = (c + t * b) / (1 - t * k)
        return [u, k * u + b]

    def joint(p, q):
        u = (q[1] - p[1]) / (p[0] - q[0])
        return [u, u * p[0] + p[1]]

    def candidates():
        for (x1, y1), (x2, y2) in L:
            if x2 - x1 < 0.50 * w:
                continue
            k = (y2 - y1) / (x2 - x1)
            b = y1 - k * x1
            if abs(k) < 0.4 and x1 < cx and x2 > x and abs(k * cx + b - cy) < 0.92 * h:
                yield "t", k, b, x1, x2
            if (
                x1 > x + w
                and abs(x2 - np.polyval(right, y2)) < 0.09 * w
                and abs(y1 - cy) < 1.02 * h
            ):
                yield "s", k, b, x1, x2

    lines = list(candidates())
    pairs = []
    for i, k, b, u, v in lines:
        if i != "t":
            continue
        for j, m2, c, uu, vv in lines:
            if j != "s" or abs(k - m2) < 0.3:
                continue
            J = joint((k, b), (m2, c))
            if not (x + w < J[0] < x + 1.5 * w and abs(J[0] - uu) < 0.04 * w):
                continue
            pairs.append(
                (
                    np.float32([intersect((k, b), l), J, intersect((m2, c), right)]),
                    v - u + vv - uu,
                )
            )

    pairs.sort(key=lambda t: -t[1])
    pairs = pairs[:128]

    def proposals():
        for top, st in pairs:
            for bottom, sb in pairs:
                gap = bottom[:, 1] - top[:, 1]
                if (
                    min(gap) < 0.86 * h
                    or max(gap) > 1.45 * h
                    or np.ptp(gap) > 0.15 * h
                    or abs(top[1, 0] - bottom[1, 0]) > 0.06 * h
                ):
                    continue
                face = np.float32([top[0], top[1], bottom[1], bottom[0]])
                adj = np.float32([top[1], top[2], bottom[2], bottom[1]])
                yield face, adj, st + sb

    return proposals()


def expand(q, margin):
    unit = np.float32([[0, 0], [1, 0], [1, 1], [0, 1]])
    return cv.perspectiveTransform(
        np.float32([[[0, -margin], [1, -margin], [1, 1 + margin], [0, 1 + margin]]]),
        cv.getPerspectiveTransform(unit, q),
    )[0]


def area_bound(q, r):
    # F and A are search windows, NOT surface areas. Bound total area from
    # below by two equal panels, each inset from the observed trim.
    H = cv.getPerspectiveTransform(q, np.float32([[0, 0], [1, 0], [1, 1], [0, 1]]))
    inset = cv.erode(np.uint8(polygon(r.shape, q)), np.ones((13, 13), "uint8")) > 0
    enlarged = cv.dilate(np.uint8(r), np.ones((5, 5), "uint8")) > 0

    def mass(region):
        yy, xx = np.where(region)
        z = H[2, 0] * xx + H[2, 1] * yy + H[2, 2]
        require(z.size and z.min() > 0 and z.max() < z.min() * 2, "Unstable projection")
        return float((z**-3).sum())

    upper = mass(enlarged) / (2 * mass(inset))
    upper = min(1.0, upper)
    return dict(
        status=classify(0, upper),
        lower=0.0,
        upper=upper,
        estimated=True,
        basis="synthetic_single_wall_two_equal_panels",
        assumes="one simulated mark on an otherwise intact prism with equal opposing walls",
    )


def sample(q, adj, r, gray, h, dist):
    for quad in (q, adj):
        if not (
            np.isfinite(quad).all()
            and cv.isContourConvex(quad)
            and (quad >= 0).all()
            and (quad < r.shape[::-1]).all()
        ):
            return
    # Panels are surrounded by visible timber trim; include the adjoining narrow margins.
    F = expand(q, 0.135)
    A = expand(adj, 0.135)
    if not polygon(r.shape, F)[r].all() or polygon(r.shape, A)[r].any():
        return
    src = polygon(r.shape, A)
    check = polygon(r.shape, F) & (dist > 3) & (dist < 0.24 * h)
    T = cv.getPerspectiveTransform(adj, q)
    v = cv.warpPerspective(np.float32(src), T, r.shape[::-1]) > 0.9999
    if not v[r].all():
        return
    pred = cv.warpPerspective(gray, T, r.shape[::-1])
    valid = check & v
    rim = valid & (dist < 11)
    held = valid & (dist >= 11)
    if min(held.sum(), rim.sum()) < 300:
        return
    rank = corr(gray, pred, rim)
    return rank, q, adj, F, A, T, held


def register(s, r):
    from itertools import islice

    h = cv.boundingRect(np.uint8(r))[3]
    require(h > 0, "Empty mask")
    gray = cv.cvtColor(s, cv.COLOR_BGR2GRAY)
    dist = cv.distanceTransform(np.uint8(~r), 2, 5)
    options = (
        sample(q, p, r, gray, h, dist) for q, p, _ in islice(proposals_for(s, r), 128)
    )
    best = max((i for i in options if i is not None), key=lambda t: t[0], default=None)
    require(best is not None, "No valid wall pairs")
    score, q, p, F, A, T, held = best
    pred = cv.warpPerspective(gray, T, r.shape[::-1])
    validation = corr(gray, pred, held)
    require(score > 0.48 and validation > 0.35, "Weak panel correspondence")
    # Estimate only after choosing the alignment, never optimize for area.
    return dict(
        area=area_bound(q, r),
        target=q.tolist(),
        source=p.tolist(),
        extent=F.tolist(),
        donor_extent=A.tolist(),
        transform=T.tolist(),
        score=float(score),
        validation=float(validation),
        held_pixels=int(held.sum()),
    )


def render(s, r, registration):
    F, A = [np.float32(registration[k]) for k in ("extent", "donor_extent")]
    T = np.float64(registration["transform"])
    known = polygon(r.shape, F) | polygon(r.shape, A)
    roi, take, val, info = rotation.native(
        s, r, known, r, T, json.loads(CONFIG.read_text())
    )

    require(
        registration["score"] > 0.48
        and registration["validation"] > 0.35
        and info["matches"] > 0
        and info["correlation"][int(info["alignment_used"])]
        >= json.loads(rotation.SETTINGS.read_text())["min_native_correlation"],
        "insufficient registration",
    )
    require(take.sum() == r.sum(), "Partial")
    result = s.copy()
    result[roi][take] = val[take]
    # Mild compensation for enlarging the oblique source. Do not mix samples across the mask edge.
    inner = cv.erode(np.uint8(r), np.ones((5, 5), "uint8")) > 0
    smooth = cv.GaussianBlur(result, (5, 5), 1.25)
    result[inner] = cv.addWeighted(result, 1.56, smooth, -0.56, 0)[inner]
    edge_tone(result, s, r, F, r)
    return result, info
