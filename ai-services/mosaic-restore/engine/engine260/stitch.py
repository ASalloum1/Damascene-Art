import numpy as np, cv2 as cv
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import maximum_flow, breadth_first_order
from joins.cut import distance


def stitch(a, b, left, right):
    # Let the seam end on either image boundary. Only donor gaps force a terminal.
    shared = left & right
    if not shared.any():
        return right
    l = left & ~right
    r = right & ~left
    if not r.any():
        return r
    width = max(5, int(np.sqrt(left.sum() + right.sum()) * 0.36))
    active = shared & (distance(~r) < width)
    y, x = np.where(active)
    n = len(x)
    if n == 0:
        return r
    idx = np.full(shared.shape, -1, "i")
    idx[y, x] = np.arange(n)
    err = cv.GaussianBlur(np.mean(np.abs(a.astype("f") - b), 2), (5, 5), 1)

    def near(mask):
        return idx[
            (cv.dilate(mask.astype("uint8"), np.ones((3, 3), "uint8")) > 0) & active
        ]

    source = near(r)
    sink = near(left & ~active)
    I = [np.full(len(source), n), sink]
    J = [source, np.full(len(sink), n + 1)]
    W = [np.full(len(source), 100000), np.full(len(sink), 100000)]
    for axis in (0, 1):
        nb = np.roll(idx, -1, axis)
        use = active & (nb >= 0)
        s, e = idx[use], nb[use]
        cost = np.rint((err[use] + np.roll(err, -1, axis)[use]) + 1).astype("i")
        I.extend([s, e])
        J.extend([e, s])
        W.extend([cost, cost])
    G = coo_matrix(
        (np.concatenate(W), (np.concatenate(I), np.concatenate(J))),
        shape=(n + 2, n + 2),
    ).tocsr()
    residual = G - maximum_flow(G, n, n + 1).flow
    residual.eliminate_zeros()
    path = breadth_first_order(residual, n, return_predecessors=False)
    sel = path[path < n]
    r[y[sel], x[sel]] = True
    return r
