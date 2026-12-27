"""Find one seam through high-agreement texture between a partial donor and a full base."""

import cv2 as cv, numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import maximum_flow, breadth_first_order


def cut(t, base, donor, use):
    # Force the old sample at unsupported boundaries, and let visible neighbours
    # vote for the better connection at the exterior boundary.
    idx = np.full(t.shape, -1, "i")
    count = int(t.sum())
    idx[t] = np.arange(count)
    src, sink = count, count + 1
    diff = np.abs(base.astype("f") - donor.astype("f")).mean(2)
    diff[~use] = 0
    sides = []
    cost_old = np.zeros(t.shape, "f")
    cost_new = cost_old.copy()
    for ax in (0, 1):
        nb = np.roll(idx, 1, axis=ax)
        sel = t & (nb >= 0)
        if ax:
            sel[:, 0] = False
        else:
            sel[0] = False
        p, q = idx[sel], nb[sel]
        weight = 2 + diff[sel] + np.roll(diff, 1, axis=ax)[sel]
        sides.extend([(p, q, weight), (q, p, weight)])
        for k in (-1, 1):
            edge = t & ~np.roll(t, k, axis=ax)
            ref = np.roll(base, k, axis=ax)[edge].astype("f")
            cost_old[edge] += abs(ref - base[edge]).mean(1)
            cost_new[edge] += abs(ref - donor[edge]).mean(1)
    margin = cv.distanceTransform(np.uint8(use | ~t), cv.DIST_L2, 5)
    cost_new[margin < 2] = 1e6
    cost_old += np.clip(margin - 4, 0, 9) * 0.26
    sides.extend(
        [
            (np.full(count, src), idx[t], cost_old[t]),
            (idx[t], np.full(count, sink), cost_new[t]),
        ]
    )
    a, b, w = [np.concatenate(v) for v in zip(*sides)]
    graph = coo_matrix(
        (np.int32(np.rint(w * 8)), (a, b)), shape=(count + 2,) * 2
    ).tocsr()
    residual = graph - maximum_flow(graph, src, sink).flow
    residual.eliminate_zeros()
    take = breadth_first_order(residual, src, return_predecessors=False)
    accept = np.zeros(count + 2, bool)
    accept[take] = True
    region = t & use & accept[idx]
    return region
