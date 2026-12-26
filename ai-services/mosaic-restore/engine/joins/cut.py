"""Find a minimum-cost boundary through material shared by two aligned inlays."""

import cv2 as cv
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import maximum_flow, breadth_first_order


def distance(mask):
    return cv.distanceTransform(np.uint8(mask), cv.DIST_L2, 5)


def cut(before, donor, seed, valid, width):
    # Source terminals are the rejected fragment. Sink terminals protect the rest of the lid.
    active = valid & (distance(~seed) < width)
    y, x = np.where(active)
    n = len(x)
    if n == 0:
        return active
    grid = np.full(active.shape, -1, "i")
    grid[y, x] = np.arange(n)
    delta = np.abs(before.astype("f") - donor).mean(2)
    err = cv.GaussianBlur(delta, (3, 3), 0.75) + 1
    edge = cv.dilate(np.uint8(~active), np.ones((3, 3), np.uint8)) > 0
    terminals = grid[seed & active]
    frozen = grid[active & ~seed & edge]
    rows = [np.full(len(terminals), n), frozen, np.arange(n)]
    cols = [terminals, np.full(len(frozen), n + 1), np.full(n, n + 1)]
    weights = [np.full(len(terminals), 1000000), np.full(len(frozen), 1000000), np.ones(n)]
    for axis in (0, 1):
        nb = np.roll(grid, -1, axis)
        use = active & (nb >= 0)
        s, e = grid[use], nb[use]
        cost = np.rint((err[use] + np.roll(err, -1, axis)[use]) * 2).astype("i")
        rows.extend([s, e])
        cols.extend([e, s])
        weights.extend([cost, cost])
    G = coo_matrix(
        (np.concatenate(weights).astype("i"), (np.concatenate(rows), np.concatenate(cols))),
        shape=(n + 2, n + 2),
    ).tocsr()
    residual = G - maximum_flow(G, n, n + 1).flow
    residual.eliminate_zeros()
    path = breadth_first_order(residual, n, return_predecessors=False)
    use = path[path < n]
    out = np.zeros_like(active)
    out[y[use], x[use]] = True
    return out


def jumps(im, use):
    # Fixed interface, including the transitions to the earlier artwork.
    vals = []
    for a in (0, 1):
        pair = use != np.roll(use, 1, a)
        vals.extend(np.abs(im[pair].astype("f") - np.roll(im, 1, a)[pair]).mean(1))
    return float(np.mean(vals)) if vals else 0.0
