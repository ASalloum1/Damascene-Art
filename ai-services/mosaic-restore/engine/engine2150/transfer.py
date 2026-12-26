"""Refine each correspondence locally, sample real pixels, minimize visible seams."""

import cv2 as cv
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import maximum_flow, breadth_first_order
from scipy.spatial import cKDTree
from .symmetry import atlas, align, xy, require, normcorr
from engine2140.band import sample


def residual(g, valid, T, lid):
    h, w = g.shape

    def warp(val):
        return cv.warpPerspective(
            val, T, (w, h), flags=cv.WARP_INVERSE_MAP | cv.INTER_LINEAR
        )

    source = warp(g)
    allowed = warp(valid.astype("f")) > 0.99
    dist = cv.distanceTransform(np.uint8(valid), cv.DIST_L2, 5)
    sd = cv.distanceTransform(np.uint8(allowed), cv.DIST_L2, 5)
    patches = []
    shifts = []
    strength = []
    # Fit only on visible squares. Sample the boundary ring separately for validation.
    r = 12
    radius = 27 if lid else 13
    for y in range(r, h - r, 12):
        for x in range(r, w - r, 12):
            if dist[y, x] < r + 4 or sd[y, x] < 4:
                continue
            u, v = max(0, x - radius - r), max(0, y - radius - r)
            patch = g[y - r : y + r + 1, x - r : x + r + 1]
            if patch.std() < 10:
                continue
            area = source[v : y + radius + r + 1, u : x + radius + r + 1]
            response = cv.matchTemplate(area, patch, cv.TM_CCOEFF_NORMED)
            rows, cols = response.shape
            Y, X = np.ogrid[v + r : v + r + rows, u + r : u + r + cols]
            conf = response - 0.17 * ((Y - y) ** 2 + (X - x) ** 2) / radius**2
            conf[sd[v + r : v + r + rows, u + r : u + r + cols] < r + 2] = -1
            j, i = np.unravel_index(conf.argmax(), conf.shape)
            if conf[j, i] < 0.60:
                continue
            dx, dy = u + i + r - x, v + j + r - y
            # Interpolate subpixel match position at an interior peak.
            if 0 < i < cols - 1 and 0 < j < rows - 1:

                def refine(a, b, c):
                    return float(
                        np.clip(0.5 * (a - c) / min(-1.0e-5, a - 2 * b + c), -0.5, 0.5)
                    )

                dx += refine(*response[j, i - 1 : i + 2])
                dy += refine(*response[j - 1 : j + 2, i])
            patches.append((x, y))
            shifts.append((dx, dy))
            strength.append(conf[j, i])
    require(len(patches) >= 18, "Weak local alignment")
    pts = np.float32(patches)
    delta = np.float32(shifts)
    _, idx = cKDTree(pts).query(pts, k=10)
    err = np.linalg.norm(delta - np.median(delta[idx], axis=1), axis=1)
    keep = err < 5.0
    require(keep.sum() >= 15, "Incoherent local alignment")
    sy, sx = np.mgrid[0:h:5, 0:w:5]
    distance, indices = cKDTree(pts[keep]).query(np.c_[sx.ravel(), sy.ravel()], k=14)
    conf = np.array(strength)[keep][indices]
    weight = conf**5 / (distance**2 + 14**2) ** 1.5
    flow = (weight[..., None] * delta[keep][indices]).sum(1) / weight.sum(1)[:, None]
    flow = flow.reshape((*sx.shape, 2)).astype("f")
    return (
        cv.resize(flow, (w, h)),
        int(keep.sum()),
        (pts[keep], xy(T, pts[keep] + delta[keep]), np.array(strength)[keep]),
    )


def merge(old, new, cost1, cost2, mask):
    # Binary graph cut on the overlap. Non-overlap and exterior are hard terminals.
    both = (cost1 < 1e4) & (cost2 < 1e4) & mask
    choice = (cost2 < cost1) & mask
    if not both.any():
        return choice
    n = int(both.sum())
    ids = np.full(mask.shape, -1, "int32")
    ids[both] = np.arange(n)
    err = np.mean(cv.absdiff(old, new), axis=2) + 4
    a = cost1[both].copy()
    b = cost2[both].copy()
    fr = []
    to = []
    cap = []
    y, x = np.where(both)
    for dy, dx in ((1, 0), (0, 1), (-1, 0), (0, -1)):
        j, i = np.clip(y + dy, 0, mask.shape[0] - 1), np.clip(
            x + dx, 0, mask.shape[1] - 1
        )
        ix = ids[j, i]
        inside = ix >= 0
        fr.append(np.flatnonzero(inside))
        to.append(ix[inside])
        cap.append(0.5 * (err[y[inside], x[inside]] + err[j[inside], i[inside]]))
        fixed = ~inside & mask[j, i]
        a += fixed * choice[j, i] * err[y, x]
        b += fixed * ~choice[j, i] * err[y, x]
    ids = np.arange(n)
    fr.extend([np.full(n, n), ids])
    to.extend([ids, np.full(n, n + 1)])
    cap.extend([b, a])
    graph = csr_matrix(
        (
            np.int32(np.maximum(0, np.rint(16 * np.concatenate(cap)))),
            (np.concatenate(fr), np.concatenate(to)),
        ),
        shape=(n + 2, n + 2),
    )
    flow = maximum_flow(graph, n, n + 1)
    res = graph - flow.flow
    res.eliminate_zeros()
    src = breadth_first_order(res, n, return_predecessors=False)
    keep = np.zeros(n + 2, bool)
    keep[src] = True
    choice[both] = ~keep[:n]
    return choice


def render_face(s, r, q, target, lid):
    M, img, valid = atlas(s, r, q, lid)
    h, w = valid.shape
    g = cv.cvtColor(img, cv.COLOR_BGR2GRAY)
    ops, meta = align(g, valid, lid)
    mask = cv.warpPerspective(np.float32(target), M, (w, h)) > 0.1
    face = cv.fillConvexPoly(np.zeros(r.shape, "uint8"), np.int32(np.rint(q)), 1) > 0
    safe = cv.distanceTransform(np.uint8(face & ~r), cv.DIST_L2, 5)
    inv = np.linalg.inv(M)
    ring = (cv.dilate(np.uint8(mask), np.ones((41, 41), "uint8")) > 0) & valid
    y, x = np.where(target)
    uv = xy(M, np.c_[x, y])
    yy, xx = np.mgrid[0:h, 0:w]
    grid = np.float32(np.dstack((xx, yy)))
    trials = []
    base = cv.perspectiveTransform(grid, inv)
    rim_dist = cv.distanceTransform(np.uint8(mask), 2, 5)
    raw = {}
    for name, T in ops.items():
        try:
            raw[name] = residual(g, valid, T, lid)
        except ValueError:
            continue
    require(raw, "No visible calibration points")
    if lid:
        from .field import calibrate

        maps = calibrate(meta["frame"], valid.shape, {k: v[2] for k, v in raw.items()})
    for name, (flow, count, _) in raw.items():
        T = ops[name]
        if lid:
            T = np.eye(3)
            flow = maps[name]
        pos = cv.perspectiveTransform(grid + flow, T)
        native = cv.perspectiveTransform(pos, inv)
        avail = cv.remap(safe, native, None, cv.INTER_LINEAR) > 3.8
        values = cv.remap(s, native, None, cv.INTER_LINEAR)
        from .field import lock_edges

        delta = lock_edges(
            g, cv.cvtColor(values, cv.COLOR_BGR2GRAY), valid, avail, mask
        )
        flow = delta + cv.remap(
            flow, grid + delta, None, cv.INTER_LINEAR, borderMode=cv.BORDER_REPLICATE
        )
        pos = cv.perspectiveTransform(grid + flow, T)
        native = cv.perspectiveTransform(pos, inv)
        avail = cv.remap(safe, native, None, cv.INTER_LINEAR) > 3.8
        values = cv.remap(s, native, None, cv.INTER_LINEAR)
        seen = ring & avail
        if seen.sum() < 400:
            continue
        pred = cv.cvtColor(values, cv.COLOR_BGR2GRAY)
        cc = normcorr(g[seen], pred[seen])
        if cc < 0.27:
            continue
        diff = img.astype("f") - values.astype("f")
        offset = np.clip(np.median(diff[seen], axis=0), -32, 32)
        values = np.uint8(np.clip(values + offset, 0, 255))
        # Smooth evidence costs from visible strips; do not blur the restored image.
        error = np.minimum(np.mean(np.abs(diff - offset), axis=2), 90) * seen

        def blur(z):
            v = cv.resize(np.float32(z), (w // 5, h // 5), interpolation=cv.INTER_AREA)
            return cv.resize(cv.GaussianBlur(v, (0, 0), 6), (w, h))

        local = (blur(error) + 0.3) / (blur(seen) + 0.01)
        cost = (
            0.004 * local
            + 0.065 * (1.0 - cc)
            + 0.15 * np.exp(-cv.distanceTransform(np.uint8(avail), 2, 3) / 10)
        )
        # Prefer donors with similar perspective sampling density.
        if lid:

            def density(p):
                dx = cv.Sobel(p, cv.CV_32F, 1, 0, scale=0.125)
                dy = cv.Sobel(p, cv.CV_32F, 0, 1, scale=0.125)
                return np.maximum(
                    0.1, np.abs(dx[:, :, 0] * dy[:, :, 1] - dx[:, :, 1] * dy[:, :, 0])
                )

            ratio = density(base) / density(native)
            cost += 0.42 * np.maximum(np.log(ratio), 0) + 0.07 * np.abs(np.log(ratio))
        cost += np.exp(-rim_dist / 4) * local * 0.11
        cost[~avail] = 1.0e5
        trials.append((cc, name, T, flow, values, cost, offset, count))
    require(trials, "No validated symmetry support")
    trials.sort(key=lambda t: -t[0])
    current = np.full(g.shape, 1.0e5, "f")
    labels = np.full(g.shape, -1, "int16")
    combined = np.zeros_like(img)
    meta["validation"] = {}
    for i in list(range(len(trials))) + list(reversed(range(len(trials)))):
        cc, name, T, flow, values, cost, offset, count = trials[i]
        choose = merge(combined, values, current, cost, mask)
        current[choose] = cost[choose]
        labels[choose] = i
        combined[choose] = values[choose]
        meta["validation"][name] = dict(
            correlation=cc, visible_patches=count, offset=offset.tolist()
        )
    # Sample the original only once at native resolution. Recheck every interpolation footprint.
    selected = sample(labels, uv, cv.INTER_NEAREST).astype(int)
    best = np.full(len(y), 1.0e6)
    result = np.zeros((len(y), 3), "uint8")
    source = np.zeros(len(y), "uint16")
    for i, (cc, name, T, flow, values, cost, offset, count) in enumerate(trials):
        donor = xy(inv @ T, uv + sample(flow, uv))
        valid_pts = (
            (sample(safe, donor) > 3.6)
            & (donor >= 2).all(1)
            & (donor < np.array(r.shape[::-1]) - 2).all(1)
        )
        rank = sample(cost, uv, cv.INTER_NEAREST) + np.where(selected == i, 0, 10)
        take = valid_pts & (rank < best)
        if not take.any():
            continue
        result[take] = np.uint8(
            np.clip(sample(s, donor[take], cv.INTER_CUBIC) + offset, 0, 255)
        )
        source[take] = 1501 + list(ops).index(name)
        best[take] = rank[take]
    meta["missing"] = int((source == 0).sum())
    meta["source"] = {str(1501 + i): key for i, key in enumerate(ops)}
    return result, source, meta
