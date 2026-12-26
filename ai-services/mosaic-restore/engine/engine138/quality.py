"""Measure optical evidence in visible wood around the loss, before reconstruction."""

import cv2 as cv
import numpy as np


def lid_hint(gray, safe, loss):
    # A bright or dark studio background may expose a converging pair of sides
    # ending at the two front corners. Only use this as supporting evidence.
    edges = cv.Canny(gray, 50, 110)
    edges[~safe] = 0
    points = cv.findNonZero(edges)
    if points is None or len(points) < 100:
        return None
    hull = cv.convexHull(points)
    p = cv.approxPolyDP(hull, 0.014 * cv.arcLength(hull, True), True)[:, 0]
    if len(p) != 6:
        return None
    p = np.roll(p, -np.argmin(p[:, 1] + np.roll(p[:, 1], -1)), axis=0)
    a, b, c, d, e, f = p
    width = c[0] - f[0]
    depth = ((c[1] + f[1]) - (a[1] + b[1])) / 2
    if not (
        width > 0.35 * gray.shape[1]
        and 0.18 * width < depth < 0.46 * width
        and 0.25 * width < b[0] - a[0] < 0.76 * width
        and max(abs(a[1] - b[1]), abs(c[1] - f[1])) < 0.08 * width
        and min(d[1] - c[1], e[1] - f[1]) > 0.05 * width
    ):
        return None
    region = cv.fillConvexPoly(np.zeros_like(gray), p[[0, 1, 2, 5]], 1).astype(bool)
    if not region[loss].all():
        return None
    return (
        region,
        float(depth / width),
        int(depth),
        int((a[1] + b[1]) / 2 + depth * 0.5),
    )


def evidence(photo, mask):
    if mask.dtype != bool or mask.shape != photo.shape[:2] or not mask.any():
        raise ValueError("Expected a non-empty matching binary mask")
    gray = cv.cvtColor(photo, cv.COLOR_BGR2GRAY)
    gray[mask] = 127
    scale = min(1.0, 1440 / max(mask.shape))
    if scale < 1:
        gray = cv.resize(gray, None, fx=scale, fy=scale, interpolation=cv.INTER_AREA)
        mask = (
            cv.resize(mask.astype("f"), gray.shape[::-1], interpolation=cv.INTER_AREA)
            > 0
        )
    distance = cv.distanceTransform(np.uint8(~mask), cv.DIST_L2, 3)
    safe = distance > 10
    hint = lid_hint(gray, safe, mask)
    if hint:
        region, ratio, depth, split = hint
        safe &= region

    def grad(s):
        a = cv.GaussianBlur(gray.astype("f"), (0, 0), s)
        return (
            cv.magnitude(cv.Sobel(a, cv.CV_32F, 1, 0), cv.Sobel(a, cv.CV_32F, 0, 1)) / 8
        )

    fine, coarse = grad(0.65), grad(2.0)
    tile = max(16, round(min(gray.shape) / 16))
    samples = []
    for y in range(0, len(gray), tile):
        for x in range(0, gray.shape[1], tile):
            u = np.s_[y : y + tile, x : x + tile]
            valid = safe[u]
            if valid.sum() < 0.35 * tile**2:
                continue
            g = fine[u][valid]
            j = coarse[u][valid]
            a, b = np.percentile(np.stack([g, j]), 94, axis=1)
            if a < 2:
                continue
            samples.append((a, a / max(b, 1), distance[u][valid].min(), y + tile / 2))

    def stats(items):
        if not len(items):
            return dict(n=0, edge=0, sharp=0)
        a, b = np.median(items[:, :2], axis=0)
        return dict(n=len(items), edge=round(float(a), 3), sharp=round(float(b), 3))

    rows = np.asarray(samples).reshape(-1, 4)
    report = dict(global_detail=stats(rows), near=stats(rows[rows[:, 2] < 2.5 * tile]))
    if hint:
        report.update(
            depth_px=depth,
            depth_ratio=round(ratio, 3),
            far=stats(rows[rows[:, 3] < split]),
            front=stats(rows[rows[:, 3] >= split]),
        )
    return report


def inspect(photo, mask):
    import json
    from pathlib import Path

    t = json.loads(Path(__file__).with_name("thresholds.json").read_text())
    if mask.dtype != bool or mask.shape != photo.shape[:2] or not mask.any():
        raise ValueError("Expected a non-empty matching binary mask")
    info = dict(width=mask.shape[1], height=mask.shape[0], thresholds=t)

    def result(status, reason):
        return dict(status=status, reason=reason, **info)

    if min(mask.shape) < t["minimum_short_side"]:
        return result("retake", "insufficient_resolution")
    if mask.all():
        return result("inconclusive", "no_visible_support")
    if np.ptp(cv.cvtColor(photo, cv.COLOR_BGR2GRAY)[~mask]) < 5:
        return result("retake", "no_visible_contrast")
    r = evidence(photo, mask)
    info.update(r)
    near = r["near"]
    n = t["min_tiles"]
    if "far" in r and min(r["far"]["n"], r["front"]["n"]) >= n:
        far = r["far"]
        compressed = r["depth_ratio"] < t["compressed_depth_ratio"]
        weak = far["sharp"] < t["soft_ratio"] and far["edge"] < t["weak_edge"]
        drop = far["edge"] < t["far_edge_fraction"] * r["front"]["edge"]
        if compressed and drop and (weak or r["depth_px"] < t["small_depth_px"]):
            return result("retake", "foreshortened_detail_loss")
    if (
        near["n"] >= n
        and near["sharp"] < t["blur_ratio"]
        and near["edge"] < t["weak_edge"]
    ):
        return result("retake", "blur_near_loss")
    if near["n"] < n:
        # Sparse patterns and detector failures are not evidence of a bad photo.
        if (
            r["global_detail"]["n"] >= n
            and r["global_detail"]["sharp"] < t["blur_ratio"]
            and r["global_detail"]["edge"] < t["weak_edge"]
        ):
            return result("retake", "widespread_blur")
        return result("inconclusive", "sparse_support")
    return result("pass", "no_severe_loss_detected")
