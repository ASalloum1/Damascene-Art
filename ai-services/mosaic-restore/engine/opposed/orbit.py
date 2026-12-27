"""Find repeated quarters in a rectified panel and validate on independent anchors."""

from pathlib import Path
import cv2 as cv, numpy as np, json

cfg = json.loads(Path(__file__).with_name("config.json").read_text())


def project(H, p):
    return cv.perspectiveTransform(np.float32(p).reshape(-1, 1, 2), H)[:, 0]


def detect(obs, mask, geo):
    p = np.float32(geo["corners"])
    n = len(p)
    t = np.arange(n) * np.pi * 2 / n
    a = np.c_[np.cos(t), np.sin(t)] * 500 + 540
    H = cv.findHomography(p, a)[0]
    center = (
        np.float64(geo.get("center", geo.get("center_seed")))
        + np.array(geo.get("midpoints", geo.get("midpoint_coefficients")))[0]
        * geo["span"]
    )
    c = project(H, [center])[0]
    inside = (
        cv.fillConvexPoly(np.zeros_like(mask, "uint8"), np.rint(p).astype("int32"), 1)
        > 0
    )
    vis = inside & ~mask

    def warp(im):
        return cv.warpPerspective(im, H, (1080, 1080))

    valid = warp(np.float32(vis)) > 0.99999
    g = warp(cv.cvtColor(obs, cv.COLOR_BGR2GRAY))
    distance = cv.distanceTransform(np.uint8(valid), cv.DIST_L2, 5)
    key, d = cv.SIFT_create(
        5000, contrastThreshold=0.022, edgeThreshold=14
    ).detectAndCompute(g, np.uint8(distance > 10))
    if d is None:
        return [], vis
    pts = np.float32([q.pt for q in key])
    size = np.float32([q.size for q in key])
    ang = np.float32([q.angle for q in key])
    take = (
        distance[tuple(np.int32(pts + 0.5).T[::-1])] > np.maximum(10, 2.1 * size)
    ) & (np.linalg.norm(pts - c, axis=1) > 42)
    pts, d, size, ang = [z[take] for z in (pts, d, size, ang)]
    if len(d) < 40:
        return [], vis
    d = np.sqrt(d / np.maximum(d.sum(1, keepdims=True), 1))
    knn = cv.BFMatcher().knnMatch(d, d, k=min(42, len(d)))
    i, j, err = np.array(
        [(m.queryIdx, m.trainIdx, m.distance) for group in knn for m in group[1:]]
    ).T
    i = i.astype(int)
    j = j.astype(int)
    res = []
    for theta in (90,):
        r = np.deg2rad(theta)
        expected = (pts - c) @ np.array(
            [[np.cos(r), np.sin(r)], [-np.sin(r), np.cos(r)]]
        ) + c
        delta = np.linalg.norm(pts[j] - expected[i], axis=1)
        diff = np.abs((ang[j] - ang[i] - theta + 180) % 360 - 180)
        take = (
            (delta < 118)
            & (diff < 32)
            & (err < 0.57)
            & (abs(np.log(size[j] / size[i])) < 0.55)
        )
        order = np.flatnonzero(take)
        order = order[np.argsort(err[order] + 0.001 * delta[order])]
        used = set()
        pairs = []
        for idx in order:
            u, v = i[idx], j[idx]
            cell = tuple(np.int32(pts[u] / 9))
            other = tuple(np.int32(pts[v] / 9))
            if (0, cell) in used or (1, other) in used:
                continue
            used.update([(0, cell), (1, other)])
            pairs.append([u, v])
        if len(pairs) < 20:
            continue
        x, y = pts[np.array(pairs).T]
        chk = (np.floor(x[:, 0] / 55) + 3 * np.floor(x[:, 1] / 55)) % 4 == 0
        if min(chk.sum(), (~chk).sum()) < 5:
            continue
        from .cyclic import fit_cycle

        A, z = fit_cycle(x[~chk], y[~chk], c, theta)
        if A is None:
            continue
        residual = np.linalg.norm(project(A, x) - y, axis=1)
        good = residual < 11
        fit = good & ~chk
        hold = good & chk
        ring = np.c_[np.cos(t), np.sin(t)] * 260 + c
        adv = (ring - c) @ np.array(
            [[np.cos(r), np.sin(r)], [-np.sin(r), np.cos(r)]]
        ) + c
        drift = float(np.mean(np.linalg.norm(project(A, ring) - adv, axis=1)))
        info = dict(
            angle=theta,
            pairs=len(x),
            fit=int(fit.sum()),
            hold=int(hold.sum()),
            hold_fraction=round(float(hold.sum() / chk.sum()), 3),
            drift=round(drift, 2),
            hold_error=float(np.median(residual[hold])) if hold.any() else None,
        )
        info["accepted"] = bool(
            fit.sum() >= cfg["fit"]
            and hold.sum() >= cfg["hold"]
            and info["hold_fraction"] >= cfg["fraction"]
            and info["hold_error"] < cfg["error"]
            and drift < 80
        )
        for sign in [1, -1]:
            transform = np.linalg.inv(H) @ (A if sign == 1 else np.linalg.inv(A)) @ H
            hull = project(np.linalg.inv(H), np.vstack((x[fit], y[fit])))
            region = (
                cv.fillConvexPoly(
                    np.zeros_like(mask, "uint8"), cv.convexHull(np.int32(hull)), 1
                )
                > 0
                if len(hull) >= 3
                else np.zeros_like(mask)
            )
            res.append((transform, region, dict(info, angle=theta * sign)))
    return res, vis
