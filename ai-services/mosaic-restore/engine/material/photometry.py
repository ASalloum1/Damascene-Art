"""Estimate low-frequency light and chromatic offsets without moving the image."""

import cv2 as cv
import numpy as np
from scipy.spatial import cKDTree
from .evidence import clipping


def features(xy, c, r):
    return np.column_stack((xy / (0.24 * r), c / np.array([17.0, 9.0, 12.0])))


def predict(tree, offset, near, X):
    d, j = tree.query(X, k=min(80, len(near)))
    w = np.exp(-0.5 * d * d) * (1 + near[j] * 1.3)
    v = offset[j]
    avg = lambda w: (w[:, :, None] * v).sum(1) / np.maximum(0.0001, w.sum(1)[:, None])
    center = avg(w)
    w *= 1 / (1 + ((v[:, :, 0] - center[:, None, 0]) / 7) ** 2)
    return avg(w) * clipping(w.sum(1)[:, None] / 9)


def wood_field(colors, fill, r, pair, cfg):
    xy, a, b, near = pair
    info = dict(pairs=len(xy), seam_pairs=int(near.sum()))
    field = np.zeros_like(colors)
    if len(xy) < cfg["min_pairs"]:
        return field, info
    if len(xy) > cfg["max_pairs"]:
        idx = np.random.default_rng(cfg["seed"]).choice(
            len(xy), cfg["max_pairs"], replace=False
        )
        xy, a, b, near = xy[idx], a[idx], b[idx], near[idx]
    X = features(xy, a, r)
    offset = b - a
    # Hold out spatial tiles, not individual neighbouring pixels.
    test = (
        np.floor(xy[:, 0] / (0.052 * r)) + np.floor(xy[:, 1] / (0.052 * r)) * 3
    ) % 5 == 0
    if test.sum() < 8 or (~test).sum() < 16:
        return field, info
    pred = predict(cKDTree(X[~test]), offset[~test], near[~test], X[test])
    err = lambda v: float(np.mean(np.minimum(25, np.linalg.norm(v, axis=1))))
    old = err(offset[test])
    new = err(offset[test] - pred * 0.80)
    info.update(checks=int(test.sum()), error_before=old, error_after=new)
    if new > old * 0.975:
        return field, info
    tree = cKDTree(X)
    L, a, b = cv.split(colors)
    wood = (
        clipping((np.hypot(a, b) - 10) / 10)
        * clipping((b - 4) / 8)
        * clipping((L - 9) / 12)
        * clipping((96 - L) / 12)
    )
    y, x = np.where(fill & (wood > 0.025))
    for ids in np.array_split(np.arange(len(y)), 1 + len(y) // 5500):
        xx, yy = x[ids], y[ids]
        feat = features(np.c_[xx, yy], colors[yy, xx], r)
        field[yy, xx] = predict(tree, offset, near, feat)
    limit = np.float32([cfg["wood_light_limit"]] + [cfg["wood_chroma_limit"]] * 2)
    field = np.clip(field * 0.86, -limit, limit) * wood[:, :, None]
    info["accepted"] = True
    return field, info


def sheen(colors, pearl, m, fill, r, cfg):
    # Estimate a local highlight distribution from compact neutral inlays.
    known = (pearl > 0.58) & ~m
    target = (pearl > 0.04) & fill
    info = dict(visible=int(known.sum()), candidates=int(target.sum()))
    field = np.zeros_like(colors)
    if min(known.sum(), target.sum()) < max(90, 0.00055 * r * r):
        return field, info
    y, x = np.where(known)
    step = max(1, len(x) // 9000)
    pts = np.c_[x, y][::step]
    palette = colors[y[::step], x[::step]]
    tree = cKDTree(pts)
    n, ids, stats, _ = cv.connectedComponentsWithStats(np.uint8(target))
    probes = []
    for i, (x, y, w, h, count) in enumerate(stats[1:], 1):
        if count < max(16, 0.00007 * r * r):
            continue
        region = np.s_[y : y + h, x : x + w]
        selected = ids[region] == i
        core = selected & (pearl[region] > 0.60)
        if core.sum() < 16:
            continue
        cy, cx = np.mean(np.argwhere(core), 0) + [y, x]
        dist, j = tree.query([cx, cy], k=min(len(pts), max(120, len(pts) // 7)))
        if np.median(dist) > 0.55 * r:
            continue
        target_lab = palette[j]
        current = colors[region][core]
        observed = np.percentile(target_lab[:, 0], 60)
        val = np.percentile(current[:, 0], 53)
        lift = np.clip((observed - val) * 0.86, 0, cfg["pearl_light_limit"])
        if lift < 1.6:
            continue
        tint = np.median(target_lab[:, 1:], 0) - np.median(current[:, 1:], 0)
        tint = np.clip(
            tint * 0.55, -cfg["pearl_chroma_limit"], cfg["pearl_chroma_limit"]
        )
        # Preserve internal mottling and avoid clipping existing highlights.
        L = colors[region][selected, 0]
        shift = np.minimum(lift * (1 + 0.002 * (L - val)), 0.79 * np.maximum(0, 98 - L))
        field[region][selected] = (
            np.c_[shift, np.tile(tint, (len(L), 1)) * clipping(shift[:, None] / 8)]
            * pearl[region][selected, None]
        )
        probes.append(
            [
                int(count),
                round(float(val), 2),
                round(float(observed), 2),
                round(float(lift), 2),
            ]
        )
    info["corrected_components"] = probes
    return field, info
