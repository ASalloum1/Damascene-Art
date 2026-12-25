"""Combine overlapping original tiles along low-contrast, low-disagreement cuts."""

import cv2 as cv, numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import maximum_flow, breadth_first_order


def prefer_new(a, b, ca, cb):
    # Cut only nodes in the overlap or one pixel outside it.
    both = (ca < 1e4) & (cb < 1e4)
    take = (ca >= 1e4) & (cb < 1e4)
    if not both.any():
        return take
    work = (cv.dilate(both.astype("uint8"), np.ones((3, 3), "uint8")) > 0) & (
        (ca < 1e4) | (cb < 1e4)
    )
    field = np.full(work.shape, -1, "int32")
    n = int(work.sum())
    idx = np.arange(n, dtype="int32")
    field[work] = idx
    if n > 800000:
        raise ValueError("cut too large")
    diff = np.abs(a.astype("f") - b.astype("f")).mean(2)
    diff[~both] = 125
    cost = (9 + diff * 2.7).astype("int32")[work]
    first = np.r_[field[:-1].ravel(), field[:, :-1].ravel()]
    last = np.r_[field[1:].ravel(), field[:, 1:].ravel()]
    hit = (first >= 0) & (last >= 0)
    i, j = first[hit], last[hit]
    c = cost[i] + cost[j]
    # Source side retains the current tile. Sink side accepts the new tile.
    caps = np.r_[
        c, c, np.maximum(0, cb[work] - ca[work]), np.maximum(0, ca[work] - cb[work])
    ].astype("int32")
    graph = csr_matrix(
        (caps, (np.r_[i, j, idx * 0 + n, idx], np.r_[j, i, idx, idx * 0 + n + 1])),
        shape=(n + 2, n + 2),
    )
    graph.eliminate_zeros()
    remaining = graph - maximum_flow(graph, n, n + 1).flow
    remaining.eliminate_zeros()
    reachable = np.zeros(n + 2, bool)
    reachable[breadth_first_order(remaining, n, return_predecessors=False)] = True
    take[work] = ~reachable[:n]
    return take


def quilt(candidates, zone, reference):
    colors = np.zeros_like(reference)
    costs = np.full(zone.shape, 1e4, "f")
    ids = np.zeros(zone.shape, "uint8")
    maps = np.full((*zone.shape, 2), -1, "f")
    for code, (rgb, valid, price, coords) in enumerate(candidates, 1):
        wanted = np.where(valid & zone, price, 1e4)
        take = prefer_new(colors, rgb, costs, wanted)
        assert not (take & ~valid).any()
        colors[take] = rgb[take]
        costs[take] = wanted[take]
        ids[take] = code
        maps[take] = coords[take]
    return balance(colors, ids, candidates), ids, maps


def balance(colors, ids, candidates):
    # Match the low-frequency brightness of overlapping samples across internal seams.
    # Do not blur the high-frequency wood grain or the outlines of the inlay.
    out = colors.copy()
    for i, (rgb, valid, _, _) in enumerate(candidates, 1):
        inside = ids == i
        rim = inside & (
            cv.dilate(np.uint8((ids > 0) & ~inside), np.ones((13, 13), "uint8")) > 0
        )
        if not rim.any():
            continue
        samples = valid & (ids > 0) & (~inside)
        shift = np.clip(colors.astype("f") - rgb, -36, 36) * samples[..., None]
        correction = cv.GaussianBlur(shift, (21, 21), 3.7)
        out[rim] = np.uint8(np.clip(colors[rim] + correction[rim] + 0.5, 0, 255))
    return out
