"""Estimate local period and phase from intact motifs to either side of a gap."""

from .strips import *


def anchors(g, seen, i, j, marks, res, bounds):
    P, first, second = res
    x0, x1 = bounds
    h = j - i
    w = g.shape[1]
    if first < 0.39 or (x1 - x0) > 11 * P or (x1 - x0) < 0.04 * w:
        return None
    y, x = np.mgrid[i:j, :w].astype("f")
    view = y + marks[i][0] + ((y - i) / h) * (marks[j][0] - marks[i][0])
    pix = cv.remap(np.float32(g), x, view, cv.INTER_LINEAR)
    ok = cv.remap(np.float32(seen), x, view, cv.INTER_LINEAR) > 0.999
    blur = cv.GaussianBlur(pix, (0, 0), max(1, h * 0.028))
    hp = blur - cv.GaussianBlur(blur, (0, 0), max(3, h * 0.17))
    half = max(6, round(0.36 * P))
    radius = round(0.18 * P)
    visible = ok.mean(0) > 0.97
    width = 2 * half + 1
    available = (
        np.convolve(visible.astype(int), np.ones(width, dtype=int), mode="valid")
        == width
    )
    coords = np.where(available)[0] + half
    if len(coords) < P:
        return
    best = None
    for u in coords[:: max(3, round(P * 0.15))]:
        if not 0.11 * w < u < 0.89 * w:
            continue
        tile = hp[:, u - half : u + half + 1]
        if tile.std() < 16:
            continue
        scores = cv.matchTemplate(hp, tile, cv.TM_CCOEFF_NORMED)[0]
        scores[~available] = -1
        peaks = find_peaks(scores, height=0.36, distance=max(3, round(0.72 * P)))[0]
        loc = peaks + half
        loc = loc[(loc > 0.045 * w) & (loc < 0.955 * w)]
        if len(loc) < 4 or loc.min() >= x0 or loc.max() <= x1:
            continue
        values = scores[loc - half]
        # Fit a phase line with integer counts. Distinct inliers must bracket the gap.
        for b in loc[loc < u + 0.1]:
            for e in loc[loc > u - 0.1]:
                if e - b < 1.6 * P:
                    continue
                gap = round((e - b) / P)
                period = (e - b) / gap
                if abs(period - P) > P * 0.07:
                    continue
                ids = np.rint((loc - b) / period).astype(int)
                residual = abs(loc - b - ids * period)
                keep = residual < P * 0.105
                if keep.sum() < 4:
                    continue
                xx = loc[keep]
                ids = ids[keep]
                cc = values[keep]
                left = xx[xx < x0]
                right = xx[xx > x1]
                if (
                    not len(left)
                    or not len(right)
                    or x0 - left.max() > 1.75 * P
                    or right.min() - x1 > 1.75 * P
                ):
                    continue
                if np.any((np.diff(ids) == 1) & (abs(np.diff(xx) - period) > 0.16 * P)):
                    continue
                cost = (
                    cc.sum()
                    + 0.18 * len(cc)
                    - 0.75 * residual[keep].sum() / P
                    - 0.35 * abs(period - P)
                )
                if best is None or cost > best[0]:
                    best = cost, xx, ids, cc, period
    if best is None:
        return
    _, centers, idx, cc, step = best
    return centers, idx, step, cc


def map_phase(x, a, b):
    # Piecewise-linear interpolation, extrapolated by at most one terminal motif.
    return np.interp(
        x,
        np.r_[a[0] - (a[1] - a[0]), a, a[-1] + (a[-1] - a[-2])],
        np.r_[b[0] - (b[1] - b[0]), b, b[-1] + (b[-1] - b[-2])],
    )


def extend(i, j, marks, w, box):
    lo, hi = i, j
    for side in (-1, 1):
        for a in sorted(marks, reverse=side < 0):
            if (side < 0 and a >= lo) or (side > 0 and a <= hi):
                continue
            base = lo if side < 0 else hi
            if abs(a - base) > max(11, (j - i) * 0.32):
                break
            ok = marks[a][1]
            if ok[: box[0]].sum() < w * 0.023 or ok[box[1] :].sum() < w * 0.023:
                break
            if side < 0:
                lo = a
            else:
                hi = a
    return lo, hi


def ribbon(photo, mask, A, g, v, hole, i, j, res, marks, bounds, fit):
    centers, idx, P, cc = fit
    w = g.shape[1]
    lo, hi = extend(i, j, marks, w, bounds)
    # For thin friezes extend only through a plain border to the next measured line.
    for sign in (-1, 1):
        start = lo if sign < 0 else hi
        nearby = [a for a in marks if 0 < (a - start) * sign < 0.31 * P]
        if not nearby:
            continue
        edge = min(nearby, key=lambda a: abs(a - start))
        rows = slice(min(start, edge) + 3, max(start, edge) - 2)
        interior = g[rows]
        visible = v[rows].copy()
        visible[:, : w // 10] = False
        visible[:, -w // 10 :] = False
        if visible.sum() < w * 2:
            continue
        q = np.percentile(interior[visible], [10, 90])
        if q[1] - q[0] > 42:
            continue
        if sign < 0:
            lo = edge
        else:
            hi = edge
    # Retain evidence on both sides, including the intervening parallel rules.
    if len(centers) < 5 or np.median(cc) < 0.55 or hi - lo < 0.36 * P:
        return
    q = np.nonzero(hole[lo : hi + 1])[1]
    L, R = q.min(), q.max()
    if R - L < 0.67 * P or R - L < 0.04 * w:
        return
    if not any(centers < L) or not any(centers > R):
        return
    cuts = np.array([a for a in marks if lo <= a <= hi])
    left = max(0, L - round(P * 0.4))
    right = min(w, R + round(P * 0.4) + 1)
    y, x = np.mgrid[lo - 3 : hi + 3, left:right].astype("f")
    T = np.linalg.inv(A)

    def offset(u, y):
        u = np.int32(np.rint(u).clip(0, w - 1))
        z = marks[lo][0][u].copy()
        for a, b in zip(cuts, cuts[1:]):
            z += np.clip((y - a) / (b - a), 0, 1) * (marks[b][0][u] - marks[a][0][u])
        return z

    def native(u, y):
        return cv.perspectiveTransform(np.dstack([u, y + offset(u, y)]).astype("f"), T)

    at = native(x, y)
    remap = lambda a, xy: cv.remap(a, xy, None, cv.INTER_LINEAR)
    clear = cv.erode(np.uint8(~mask), np.ones((5, 5), np.uint8), borderValue=0)
    gray = cv.cvtColor(photo, cv.COLOR_BGR2GRAY)
    target = remap(gray, at).astype("f")
    lost = remap(np.float32(mask), at) > 0.001
    edge = (
        (cv.distanceTransform(np.uint8(~lost), cv.DIST_L2, 3) < P * 0.27)
        & ~lost
        & (remap(np.float32(clear), at) > 0.999)
    )
    # Only use a measured repeat from the same horizontal band.
    opts = []
    for step in range(-len(centers) - 2, len(centers) + 3):
        if not step:
            continue
        u = map_phase(map_phase(x[0], centers, idx) + step, idx, centers).astype("f")
        if u[-1] < 0 or u[0] >= w:
            continue
        xy = native(np.broadcast_to(u, x.shape), y)
        ok = (
            (remap(np.float32(clear), xy) > 0.9999)
            & (u >= centers.min() - 0.55 * P)
            & (u <= centers.max() + 0.55 * P)
        )
        useful = (~lost | ok).all(0)
        if not (useful & lost.any(0)).any():
            continue
        patch = remap(gray, xy).astype("f")
        err = np.minimum(abs(target - patch), 120)
        cost = (err * edge * ok).sum(0) / np.maximum(1, (edge * ok).sum(0))
        cost += np.float32(~useful) * 100000
        # Slight preference for nearby, sharp, fully observed repeats.
        cost += 0.14 * abs(step)
        opts.append((u, cost, patch, step))
    if not opts:
        return
    z = np.where(lost.any(0))[0]
    if not len(z):
        return
    x0, x1 = z.min(), z.max()
    costs = np.array([o[1] for o in opts])
    if costs[:, z].min(0).max() > 90000:
        return
    # Minimum-error seam between source intervals. One label per column keeps each motif coherent.
    stack = np.stack([o[2] for o in opts])
    score = costs[:, x0].copy()
    routes = []
    for k in range(x0 + 1, x1 + 1):
        vals = stack[:, :, k]
        trans = np.minimum(abs(vals[:, None, :] - vals[None, :, :]), 100).mean(2)
        trans = (250 + trans * 10) * (1 - np.eye(len(opts)))
        q = score[:, None] + trans
        routes.append(q.argmin(0))
        score = q.min(0) + costs[:, k]
    ids = [int(score.argmin())]
    for v0 in routes[::-1]:
        ids.append(int(v0[ids[-1]]))
    ids = np.array(ids[::-1])
    cols = np.arange(x0, x1 + 1)

    # Reject a phase discontinuity on the observed edges.

    for rev in (False, True):
        sides = edge[:, :x0] if not rev else edge[:, x1 + 1 :]
        sel = opts[ids[-1 if rev else 0]][2]
        piece = (slice(None), slice(x1 + 1, None) if rev else slice(None, x0))
        if sides.sum() < 40:
            return
        aa = target[piece][sides]
        bb = sel[piece][sides]
        if min(aa.std(), bb.std()) < 8 or np.corrcoef(aa, bb)[0, 1] < 0.28:
            return
    # Single native sampling. Keep the two sides of a seam separate at subpixel scale.
    Y, X = np.where(mask)
    pt = cv.perspectiveTransform(np.float32(np.c_[X, Y])[:, None], A)[:, 0]
    ux, uy = pt.T
    baseline = uy.copy()
    for _ in range(3):
        baseline = uy - offset(ux, baseline)
    col = np.rint(ux - left).astype(int).clip(x0, x1)
    choice = ids[col - x0]
    take = (
        (baseline >= lo - 1.6)
        & (baseline <= hi + 1.6)
        & (ux >= left + x0 - 1)
        & (ux <= left + x1 + 1)
    )
    step = np.array([o[3] for o in opts])[choice]
    sx = map_phase(map_phase(ux, centers, idx) + step, idx, centers)
    sy = baseline + offset(sx, baseline)
    src = cv.perspectiveTransform(np.float32(np.c_[sx, sy])[:, None], T)[:, 0]
    at = np.flatnonzero(take)
    sampling = src[at]

    def gather(a, flags):
        return np.concatenate(
            [
                cv.remap(a, np.float32(xy[:, None]), None, flags)[:, 0]
                for xy in np.array_split(sampling, 1 + len(sampling) // 18000)
            ]
        )

    if not len(at):
        return
    safe = gather(np.float32(clear), cv.INTER_LINEAR) > 0.9999
    patch = gather(photo, cv.INTER_CUBIC)
    take = at[safe]
    return (
        (Y[take], X[take]),
        patch[safe],
        dict(
            period=float(P),
            rail_rows=[int(lo), int(hi)],
            motif_rows=[i, j],
            centers=centers.tolist(),
            pitch_checks=list(res),
            phase_score=float(np.median(cc)),
            source_shifts=np.unique(step[take]).tolist(),
            segments=int(1 + (np.diff(ids) != 0).sum()),
            count=len(take),
        ),
        src[take],
    )


def terminal(photo, mask, A, g, v, hole, mark, curves, pitch, sign):
    """Continue a shallow missing end of a stripe when its lower part still identifies the repeat."""
    lim = min(round(0.58 * pitch), len(g) - 1 - mark if sign > 0 else mark)
    if lim < 0.25 * pitch:
        return
    w = g.shape[1]
    y, x = np.mgrid[:lim, :w].astype("f")
    yy = mark + y * sign + curves[mark][0]
    warp = lambda a: cv.remap(a, x, yy, cv.INTER_LINEAR)
    lost = warp(np.float32(hole)) > 0.1
    if not lost.any():
        return
    l, r = np.nonzero(lost)[1].min(), np.nonzero(lost)[1].max()
    ymax = np.nonzero(lost)[0].max()
    if ymax < 3 or ymax > 0.57 * lim or r - l < 14 or l < 0.14 * w or r > 0.86 * w:
        return
    block = warp(np.float32(g))
    valid = warp(np.float32(v)) > 0.999
    dist = cv.distanceTransform(np.uint8(~lost), cv.DIST_L2, 3)
    core = (x >= l - 8) & (x <= r + 8) & (y >= 2) & (y < lim - 4)
    check = (dist <= 12) & valid & core
    fit = (dist > 12) & valid & core
    if check.sum() < 140 or fit.sum() < 500:
        return
    roi = np.s_[:, l - 9 : r + 10]
    test = block[roi]
    ok = fit[roi]
    if test[ok].std() < 22:
        return
    # Fit the sequence of bars on the still visible part of each column.
    # A monotonic path allows modest perspective and hand-made spacing changes.
    rows = np.flatnonzero(ok[:, 10:-10].mean(1) > 0.91)
    if len(rows) < 8:
        return
    q0 = block[rows].astype("f")
    if np.mean(np.abs(np.diff(q0, axis=1))) < 10:
        return
    u0 = l - 9
    u1 = r + 10
    length = u1 - u0
    target = q0[:, u0:u1]
    d = (
        (target**2).mean(0)[:, None]
        + (q0**2).mean(0)[None, :]
        - 2 * (target.T @ q0) / len(rows)
    )
    d = np.minimum(np.maximum(0, d), 14000)
    safe = valid[2 : lim - 3].mean(0) > 0.99
    safe[: round(0.085 * w)] = False
    safe[round(0.915 * w) :] = False
    d[:, ~safe] = 1.0e8
    back = []
    cost = d[0]
    for err in d[1:]:
        move = np.stack(
            [cost + 900, np.r_[1.0e8, cost[:-1]], np.r_[1.0e8, 1.0e8, cost[:-2]] + 900]
        )
        back.append(move.argmin(0))
        cost = err + move.min(0)
    path = [int(cost.argmin())]
    for z in reversed(back):
        path.append(path[-1] - int(z[path[-1]]))
    path = np.array(path[::-1])
    if not safe[path].all() or abs((path[-1] - path[0]) / length - 1) > 0.18:
        return

    def corr(a, b):
        return float(np.corrcoef(a, b)[0, 1]) if min(a.std(), b.std()) > 10 else -1.0

    tab = block[:, path]
    score = corr(test[ok], tab[ok])
    check = check[roi]
    q = corr(test[check], tab[check])
    if score < 0.76 or q < 0.65:
        return
    delta = int(np.median(path - np.arange(u0, u1)))
    Y, X = np.where(mask)
    pt = cv.perspectiveTransform(np.float32(np.c_[X, Y])[:, None], A)[:, 0]
    ux, uy = pt.T
    f = curves[mark][0]
    t = (uy - mark - np.interp(ux, np.arange(w), f)) * sign
    take = (t > 1.55) & (t <= ymax + 2) & (ux >= l - 1) & (ux <= r + 1)
    if not take.any():
        return
    sx = np.interp(ux[take], np.arange(u0, u1), path)
    sy = mark + t[take] * sign + np.interp(sx, np.arange(w), f)
    src = cv.perspectiveTransform(np.float32(np.c_[sx, sy])[:, None], np.linalg.inv(A))[
        :, 0
    ]
    if len(src) >= 32000:
        return
    clear = cv.erode(np.uint8(~mask), np.ones((5, 5), np.uint8), borderValue=0)
    if not (
        cv.remap(np.float32(clear), src[:, None], None, cv.INTER_LINEAR) > 0.99999
    ).all():
        return
    return (
        (Y[take], X[take]),
        cv.remap(photo, src[:, None], None, cv.INTER_CUBIC)[:, 0],
        dict(shift=delta, correlation=score, validation=q, count=len(src)),
        src,
    )
