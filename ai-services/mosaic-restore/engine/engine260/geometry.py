"""Segment a warm wooden polygon against a contrasting background. No template file."""

import numpy as np
import cv2 as cv
from engine200.geometry import require, prepare
from auto_rotation import xy, rot


def scene(o, m):
    b, g, r = cv.split(o)
    scale = min(m.shape)
    k = 2 * round(0.009 * scale) + 1
    lines = cv.createLineSegmentDetector(0).detect(cv.cvtColor(o, 6))[0]
    require(lines is not None, "No frame lines")
    lines = lines[:, 0].reshape(-1, 2, 2)
    d = np.diff(lines, axis=1)[:, 0]
    lens = np.linalg.norm(d, axis=1)
    cen = lines.mean(1)
    edge = cv.Canny(cv.cvtColor(o, 6), 40, 110)
    edge[cv.dilate(m.astype("uint8"), np.ones((7, 7), "uint8")) > 0] = 0
    distance = cv.distanceTransform(np.uint8(edge == 0), 2, 3)
    candidates = []
    for threshold in (60, 85, 110, 45):
        warm = (r > threshold) & (r.astype("f") - b > 13)
        z = cv.morphologyEx(np.uint8(warm | m), 3, np.ones((k, k), "uint8"))
        c = max(cv.findContours(z, 0, 2)[0], key=cv.contourArea)
        hull = cv.convexHull(c)
        for rate in (0.011, 0.017, 0.024):
            p = cv.approxPolyDP(hull, scale * rate, True).reshape(-1, 2).astype("f")
            if len(p) != 10:
                continue
            if cv.contourArea(p, oriented=True) < 0:
                p = p[::-1]
            p = np.roll(p, 2 - np.argmin(p[:, 1] + np.roll(p[:, 1], -1)), axis=0)
            width = p[5, 0] - p[0, 0]
            if width < 0.37 * scale or p[3, 0] <= p[2, 0]:
                continue
            t = np.deg2rad(157.5 + np.arange(8) * 45)
            unit = np.c_[np.cos(t), np.sin(t)]
            H = cv.findHomography(unit[:6], p[:6])[0]
            if H is None:
                continue
            proj = xy(unit, H)
            err = np.linalg.norm(proj[:6] - p[:6], axis=1).max() / width
            if err > 0.025:
                continue
            expected = proj[6:8].mean(0)
            matches = (
                (lens > 0.32 * width)
                & (lens < 0.59 * width)
                & (abs(d[:, 1]) < 0.17 * lens)
                & (np.linalg.norm(cen - expected, axis=1) < 0.072 * width)
            )
            for pair in lines[matches]:
                pair = pair[np.argsort(-pair[:, 0])]
                if np.max(np.linalg.norm(pair - proj[6:], axis=1)) > 0.079 * width:
                    continue
                lid = np.vstack([p[:6], pair])
                front = np.vstack([pair[::-1], p[7:9]])
                if (
                    not cv.isContourConvex(lid)
                    or not cv.isContourConvex(front)
                    or np.min(front[2:, 1]) - np.max(pair[:, 1]) < 0.047 * width
                ):
                    continue
                h = cv.findHomography(unit, lid)[0]
                fit = np.linalg.norm(xy(unit, h) - lid, axis=1) / width
                if fit.max() > 0.024:
                    continue
                support = []
                for x, y in zip(lid, np.roll(lid, -1, axis=0)):
                    i, j = np.rint(np.linspace(x, y, 100)).astype(int).T
                    support.append(np.mean(distance[j, i] < max(3.0, 0.006 * width)))
                if np.mean(support) < 0.57 or min(support) < 0.22:
                    continue
                # prefer outer long supported rail over internal trim
                score = (
                    -2 * (pair[:, 1].mean() - expected[1]) / width
                    + np.mean(support)
                    + 0.24 * min(support)
                    - 6 * fit.mean()
                    - 1.6 * err
                )
                candidates.append((score, lid, front, h, p, support))
    require(candidates, "No verified octagon with independent front rail")
    score, lid, front, h, p, support = max(candidates, key=lambda x: x[0])
    return (
        lid,
        front,
        h,
        [
            np.array([lid[0], lid[7], p[8], p[9]]),
            np.array([lid[6], lid[5], p[6], p[7]]),
        ],
        dict(frame_score=score, edge_support=support),
    )


def align(o, m, h):
    # Direct joint registration of repeated sectors in a shared projective plane.
    # Optimize translation, anisotropy, shear and perspective. Fix rotational gauge.
    rng = np.random.default_rng(42)
    a = rng.uniform(0, 2 * np.pi, 10000)
    radius = rng.uniform(0.19, 0.89, len(a))
    u = np.c_[np.cos(a) * radius, np.sin(a) * radius]
    gray = cv.cvtColor(o, 6).astype("f")
    dist = cv.distanceTransform(np.uint8(~m), cv.DIST_L2, 3)
    ref = h.copy()
    scale = np.sqrt(abs(np.linalg.det(h[:2, :2])))

    def warp(pts):
        q = xy(pts, h).astype("f")
        return q.reshape(-1, 1, 2)

    def val(arr, q):
        return cv.remap(arr, q, None, 1).ravel()

    for sigma in (
        max(3, scale * 0.018),
        max(2, scale * 0.009),
        max(1.3, scale * 0.004),
    ):
        f = cv.GaussianBlur(gray, (0, 0), sigma)
        gx = cv.Sobel(f, 5, 1, 0, scale=0.125)
        gy = cv.Sobel(f, 5, 0, 1, scale=0.125)
        for it in range(13):

            def jac(pts):
                q = warp(pts)
                x, y = pts.T
                i, j = q[:, 0].T
                dx = val(gx, q)
                dy = val(gy, q)
                z = dx * (i - h[0, 2]) + dy * (j - h[1, 2])
                J = np.stack(
                    [
                        dx,
                        dy,
                        (i - h[0, 2]) * dx / scale,
                        (i - h[0, 2]) * dy / scale,
                        -z * x / scale,
                        -z * y / scale,
                    ],
                    1,
                )
                return val(f, q), J, val(dist, q) > 2.7 * sigma

            aa, j1, ok = jac(u)
            residuals = []
            rows = []
            for deg in (90, 180, -90):
                bb, j2, fine = jac(u @ rot(deg)[:2, :2])
                known = ok & fine
                residuals.append((aa - bb)[known])
                rows.append((j1 - j2)[known])
            e = np.concatenate(residuals)
            j = np.vstack(rows)
            require(len(e) > 2400, "Insufficient co-visible sectors")
            weights = 1 / (1 + (e / (23 + sigma * 2)) ** 2)
            step = np.linalg.solve(
                (j.T * weights) @ j + np.eye(6) * 50, -(j.T * weights) @ e
            )
            step *= min(1, 1.8 * sigma / max(0.001, np.max(abs(step))))
            tx, ty, ax, ay, px, py = step
            c = h[:2, 2]
            t = np.eye(3)
            t[:2, 2] = c
            w = np.linalg.inv(t) @ h
            w[:2] = np.array([[1 + ax / scale, 0], [ay / scale, 1]]) @ w[:2]
            w[2, :2] += [px / scale, py / scale]
            h = t @ w
            h[:2, 2] += [tx, ty]
            if np.linalg.norm(step) < 0.025:
                break
    require(
        np.max(np.linalg.norm(xy(u, ref) - xy(u, h), axis=1)) < 0.13 * scale,
        "Unstable sector alignment",
    )
    # New points reserved for angular validation on visible wood.
    a = rng.uniform(0, 2 * np.pi, len(u))
    u = np.c_[np.cos(a) * radius, np.sin(a) * radius]
    q = warp(u)
    v = val(f, q)
    scores = {}
    for n in [2, 3, 4, 5, 6, 8, 10, 12, 16]:
        other = warp(u @ rot(360 / n)[:2, :2])
        known = (val(dist, q) > 4) & (val(dist, other) > 4)
        scores[n] = (
            float(np.corrcoef(v[known], val(f, other)[known])[0, 1])
            if known.sum() > 800
            else 0
        )
    good = [
        n
        for n in scores
        if scores[n] > 0.38 and scores[n] >= max(scores.values()) * 0.72
    ]
    require(good and scores[4] > 0.42, "Weak rotational agreement")
    return h, max(good), scores


def detect(o, m, physical=None):
    lid, front, h, sides, log = scene(o, m)
    starts = [h]
    # The rail can be on the side of the lid, so search both sides of the inferred center.
    for direction in [-1, 1]:
        t = h.copy()
        t[1, 2] += direction * 0.05 * h[0, 0]
        starts.append(t)
    hypotheses = []
    for t in starts:
        try:
            h0, n, scores = align(o, m, t)
        except ValueError:
            continue
        hypotheses.append((scores[n], h0, n, scores))
    require(hypotheses, "Insufficient independent sector support")
    _, H, n, scores = max(hypotheses, key=lambda v: v[0])
    log.update(order=n, angle_scores=scores, center=H[:2, 2], orientation=H)
    # Back the front edge up to the nearest plausible flat lid boundary.
    # A raised lip is beyond the plane of the design. Keep all adjustments bounded.
    units = np.deg2rad(157.5 + 45 * np.arange(8))
    ideal = xy(np.c_[np.cos(units), np.sin(units)], H)
    require(
        np.max(np.linalg.norm(ideal - lid, axis=1)) < 0.17 * h[0, 0],
        "Pattern/cover mismatch",
    )
    end = lid[6:8].copy()
    lid[6:8] += np.clip(ideal[6:8] - end, -0.06 * h[0, 0], 0.06 * h[0, 0])
    front[:2] = lid[6:8][::-1]
    # Project lower edge to include the visible base trim, limited by strong nearby lines.
    ls = (
        cv.createLineSegmentDetector(0)
        .detect(cv.cvtColor(o, 6))[0][:, 0]
        .reshape(-1, 2, 2)
    )
    d = np.diff(ls, axis=1)[:, 0]
    cen = ls.mean(1)
    w = front[1, 0] - front[0, 0]
    dy = cen[:, 1] - np.interp(cen[:, 0], front[2:][::-1, 0], front[2:][::-1, 1])
    near = (
        (np.abs(d[:, 0]) > 0.12 * w)
        & (np.abs(d[:, 1]) < 0.08 * np.abs(d[:, 0]))
        & (cen[:, 0] > front[3, 0])
        & (cen[:, 0] < front[2, 0])
        & (dy > 0)
        & (dy < 0.06 * w)
    )
    if near.any():
        front[2:, 1] += min(dy[near].max(), m.shape[0] - 1 - front[2:, 1].max())
    sides[0][1:3] = front[[0, 3]]
    sides[1][[0, 3]] = front[[1, 2]]
    # Supply sector anchors derived from observed angular repeat (skip hidden locations).
    require(n in (4, 8), "Unsupported polygon motif")
    face = dict(id="lid", corners=lid.tolist())
    opts = []
    for phase in np.linspace(0, 2 * np.pi / n, 48, endpoint=False):
        angles = np.arange(n) * 2 * np.pi / n + phase
        pts = xy(0.56 * np.c_[np.cos(angles), np.sin(angles)], H)
        i, j = np.rint(pts).astype(int).T
        if min(i.min(), j.min()) < 0 or i.max() >= m.shape[1] or j.max() >= m.shape[0]:
            continue
        seen = np.where(~m[j, i])[0]
        if len(seen) >= 4:
            opts.append((len(seen), seen, pts[seen]))
    require(opts, "Not enough visible landmarks")
    _, indices, anchors = max(opts, key=lambda x: x[0])
    face["motif"] = dict(
        order=n, indices=indices.tolist(), anchors=anchors.tolist(), band=[20, 118]
    )
    sm = np.zeros_like(m, "uint8")
    cv.fillConvexPoly(sm, np.rint(front).astype("int32"), 1)
    _, labels = cv.connectedComponents(sm * np.uint8(m))
    faces = [face]
    if labels.any():
        routes = []
        for tag in range(1, labels.max() + 1):
            y, x = np.where(labels == tag)
            routes.append(
                dict(
                    at=[int(x[len(y) // 2]), int(y[len(y) // 2])],
                    primary=dict(kind="mirror_x"),
                )
            )
        faces.append(dict(id="front", corners=front.tolist(), routes=routes))
    spec = dict(size=list(m.shape[::-1]), faces=faces)
    plans, owner, area = prepare(spec, m, physical)
    for p in plans:
        p["face"]["method"] = "projective_rail"
    sym = plans[0]["sym"]
    sym.update(
        method="visible_sector_alignment",
        plane_px=(H @ np.diag([0.0056, 0.0056, 1])).tolist(),
        center_xy=H[:2, 2].tolist(),
    )
    return plans, owner, area, sides, log
