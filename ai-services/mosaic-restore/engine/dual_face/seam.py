"""A graph cut between two approved donors. Only internal joins are terminals."""

import numpy as np
import cv2 as cv
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import maximum_flow, breadth_first_order
from joins.cut import distance


def ownership(img, source, mask, mirror, used):
    valid = mask & used & (source <= 1)
    if not valid.any():
        return valid
    # A mask border is not a switch to the rotated donor. The switch is needed
    # only where that donor remains available and the reflected pattern runs out.
    unsupported = mask & ~valid & (source > 0)
    if not unsupported.any():
        return valid
    width = max(6, round(0.16 * cv.boundingRect(np.uint8(mask))[2]))
    depth = distance(~unsupported)
    locked = valid & ((source == 0) | (depth >= width))
    if not locked.any():
        return valid & (source == 0)
    active = valid & (depth < width + 2)
    if not active.any():
        return valid
    y, x = np.where(active)
    n = len(y)
    grid = np.full(active.shape, -1, "i")
    grid[y, x] = np.arange(n)
    delta = np.abs(img.astype("f") - mirror).mean(2)
    cost = 1 + cv.GaussianBlur(np.where(valid, delta, 0.0), (3, 3), 0.65)
    a = grid[active & locked]
    b = grid[active & ~locked & (depth <= 1.05)]
    rows = [np.full(len(a), n), b]
    cols = [a, np.full(len(b), n + 1)]
    weights = [np.full(len(a), 100000), np.full(len(b), 100000)]
    for axis in (0, 1):
        left = [slice(None), slice(None)]
        right = left.copy()
        left[axis] = slice(None, -1)
        right[axis] = slice(1, None)
        l, r = tuple(left), tuple(right)
        ok = active[l] & active[r]
        u, v = grid[l][ok], grid[r][ok]
        w = np.int32(np.rint(cost[l][ok] + cost[r][ok]))
        rows.extend([u, v])
        cols.extend([v, u])
        weights.extend([w, w])
    G = coo_matrix(
        (np.concatenate(weights), (np.concatenate(rows), np.concatenate(cols))),
        shape=(n + 2, n + 2),
    ).tocsr()
    residual = G - maximum_flow(G, n, n + 1).flow
    residual.eliminate_zeros()
    order = breadth_first_order(residual, n, return_predecessors=False)
    take = order[order < n]
    result = locked.copy()
    result[y[take], x[take]] = True
    return result
