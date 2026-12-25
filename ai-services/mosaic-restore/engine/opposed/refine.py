"""Align a candidate against visible wood and the existing join, keeping a check strip out of the fit."""

import cv2 as cv, numpy as np
from wood_join.register import grid, sample, erode, resample
from wood_join.register import controls, displacement
from .orbit import cfg


def blur(a, s):
    return cv.GaussianBlur(a, (0, 0), s)


def normalized(g, valid, s):
    v = np.float32(valid)
    low = blur(v, s)
    avg = blur(g * v, s) / np.maximum(0.05, low)
    large = blur(v, 2.8 * s + 10)
    dc = blur(g * v, 2.8 * s + 10) / np.maximum(0.05, large)
    return (avg - dc) / np.sqrt(
        blur((g - dc) ** 2 * v, 2.8 * s + 10) / np.maximum(0.05, large) + 325
    ), low


def basis(uv):
    x, y = uv.T
    # Low-order change of perspective and weak local bending.
    return np.array(
        [x * 0 + 1, x, y, x * x, x * y, y * y, x**3, y**3, x * x * y, x * y * y]
    ).T


def align(old, raw, known, safe, dist, mag, visible):
    h, w = dist.shape
    gray = lambda a: cv.cvtColor(a, cv.COLOR_BGR2GRAY).astype("f")
    a, b = gray(old), gray(raw)
    span = max(h, w) * 0.38
    center = np.array([w / 2, h / 2])
    z = np.zeros((10, 2))
    # Exclude a 6px check band from all target data, including smoothing.
    fit = known & (dist > 6)
    for width in [13, 7, 3.8, 1.9, 1.05]:
        s = max(0.85, width * mag)
        target, weight = normalized(a, fit, s)
        source, support = normalized(b, safe, s)
        step = max(2, round(s * 0.53))
        y, x = np.where((fit & (weight > 0.86) & (dist < 115 * mag))[::step, ::step])
        x *= step
        y *= step
        if len(x) < 100:
            return None
        stride = 1 + len(x) // 14000
        x = x[::stride]
        y = y[::stride]
        xy = np.float32(np.c_[x, y])
        B = basis((xy - center) / span)
        field = np.dstack(
            (
                source,
                cv.Sobel(source, -1, 1, 0, scale=0.125),
                cv.Sobel(source, -1, 0, 1, scale=0.125),
                support,
            )
        )
        ridge = (
            np.repeat(
                np.array([0.0008, 0.009, 0.009, 0.16, 0.17, 0.16, 0.8, 0.8, 0.8, 0.8]),
                2,
            )
            * len(x)
            / 2000
        )
        importance = (0.58 + 0.42 * visible[y, x]) * (
            0.3 + 0.7 * np.exp(-dist[y, x] / (45 * mag))
        )
        for iteration in range(13):
            val = sample(field, (xy + B @ z)[:, None])[:, 0]
            residual = val[:, 0] - target[y, x]
            wt = importance * (val[:, 3] > 0.95) / (1 + (residual / 0.65) ** 2)
            D = (B[:, :, None] * val[:, None, 1:3]).reshape(-1, 20)
            A = D.T * wt
            dz = np.linalg.solve(
                A @ D + np.diag(ridge), -A @ residual - ridge * z.ravel()
            ).reshape(10, 2)
            shift = np.linalg.norm(B @ dz, axis=1).max()
            z += dz * min(0.92, 1.3 * s / max(0.0001, shift))
            if shift < 0.06:
                break
    yy, xx = np.mgrid[: h + 5 : 4, : w + 5 : 4]
    shifts = basis((np.c_[xx.ravel(), yy.ravel()] - center) / span) @ z
    return sample(np.float32(shifts.reshape(*xx.shape, 2)), grid((h, w)) / 4)


def correlation(x, y, zone):
    a = x[zone]
    b = y[zone]
    if len(a) < 60 or min(a.std(), b.std()) < 9:
        return -1.0
    return float(np.corrcoef(a, b)[0, 1])


def candidate(obs, vis, old, left, roi, part, H, support, info, mag):
    known = ~left[roi]
    dist = cv.distanceTransform(np.uint8(~part), cv.DIST_L2, 5)
    xy = grid(part.shape)
    xy += np.array([roi[1].start, roi[0].start], "f")
    coords = cv.perspectiveTransform(xy, H)
    safe0 = sample(np.float32(vis), coords) > 0.99999
    raw = sample(obs, coords)
    offset = align(old[roi], raw, known, safe0, dist, mag, vis[roi])
    if offset is None:
        return None
    donor, safe = resample(obs, vis, coords, np.ones_like(part), offset)
    body = support[roi].copy()
    pts, sh = controls(old[roi], donor, erode(known, 2), erode(safe, 2), dist, mag)
    if len(pts) >= 10:
        # Extra inlier support must be observed on both sides, never a reconstructed source.
        observed = (
            (sh[:, 2] > 0.73)
            & (np.linalg.norm(sh[:, :2], axis=1) < 12 * mag)
            & vis[roi][tuple(pts.T[::-1])]
        )
        if observed.sum() >= 4:
            hull = cv.convexHull(
                np.vstack(
                    (np.int32(pts[observed]), cv.findNonZero(np.uint8(body))[:, 0])
                )
            )
            body = cv.fillConvexPoly(np.uint8(body), hull, 1) > 0
        correction = displacement(pts, sh, part.shape, mag)
        r = grid(part.shape) + correction
        updated = sample(offset, r) + correction
        proposal, new_safe = resample(obs, vis, coords, np.ones_like(part), updated)
        hold = known & erode(safe & new_safe, 1) & (dist > 0) & (dist <= 4)

        def loss(a):
            return float(np.mean(np.abs(a[hold].astype("f") - old[roi][hold])))

        if (
            hold.sum() > 150
            and loss(proposal) < loss(donor)
            and new_safe[part].mean() >= safe[part].mean() - 0.001
        ):
            offset = updated
            donor = proposal
            safe = new_safe
    ok = safe & body
    rim = (dist > 0) & (dist <= 6) & known & erode(ok, 1)
    visible = rim & vis[roi]
    gray = lambda p: cv.cvtColor(p, cv.COLOR_BGR2GRAY).astype("f")
    a, b = gray(old[roi]), gray(donor)
    match = correlation(a, b, visible)
    join = correlation(a, b, rim)
    motion = float(np.max(np.linalg.norm(offset[part], axis=1)))
    strain = float(
        max(
            np.abs(
                np.diff(offset, axis=i)[part[:-1, :] if i == 0 else part[:, :-1]]
            ).max()
            for i in (0, 1)
        )
    )
    cover = float(ok[part].mean())
    stats = dict(
        angle=info["angle"],
        coverage=cover,
        donor=float(safe[part].mean()),
        visible_corr=match,
        join_corr=join,
        visible_count=int(visible.sum()),
        shift=motion,
        strain=strain,
    )
    stats["accepted"] = bool(
        match >= cfg["min_visible_correlation"]
        and join >= cfg["min_join_correlation"]
        and motion < 65 * mag
        and strain < 0.38
        and cover >= cfg["min_support"]
        and visible.sum() > 150
    )
    return donor, ok, stats
