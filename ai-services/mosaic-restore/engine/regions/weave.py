"""Refine internal inlay alignment from visible patches next to the missing area."""

import numpy as np, cv2 as cv
from scipy.spatial.distance import cdist
from scipy.spatial import cKDTree


def filtered(g):
    g = cv.GaussianBlur(np.float32(g), (0, 0), 1.25)
    return g - cv.GaussianBlur(g, (0, 0), 6)


def local_map(g, d, valid, safe, hole):
    h, w = g.shape
    # Keep a strip of known pixels next to the hole out of the fit.
    dist = cv.distanceTransform(np.uint8(~hole), cv.DIST_L2, 5)
    train = (dist >= 10) & valid
    a = filtered(g)
    b = filtered(d)
    scale = np.clip(max(w, h) / 1400, 0.65, 1.3)
    r = round(25 * scale)
    reach = round(23 * scale)
    stride = round(13 * scale)
    locs = []
    for y in range(r + reach, h - r - reach, stride):
        for x in range(r + reach, w - r - reach, stride):
            if (
                dist[y, x] > 108 * scale
                or dist[y, x] < 1
                or not valid[y, x]
                or not safe[y, x]
            ):
                continue
            # Weighted zero-mean patches; candidates must support every observed feature.
            sl = np.s_[y - r : y + r + 1, x - r : x + r + 1]
            obs = train[sl]
            if obs.mean() < 0.26:
                continue
            block = a[sl].copy()
            if block[obs].std() < 13:
                continue
            n = r + reach
            box = np.s_[y - n : y + n + 1, x - n : x + n + 1]
            weighted = np.float32(obs)
            block = (block - block[obs].mean()) * weighted
            norm = np.linalg.norm(block)
            seek = b[box]
            dot = lambda X, Y: cv.matchTemplate(X, Y, cv.TM_CCORR)
            seen = dot(np.float32(safe[box]), weighted)
            avg = dot(seek, weighted)
            mag = np.sqrt(np.maximum(1, dot(seek**2, weighted) - avg**2 / obs.sum()))
            scores = dot(seek, block) / (mag * norm)
            scores[seen < obs.sum() - 0.25] = -1
            q, p = np.mgrid[-reach : reach + 1, -reach : reach + 1]
            penalized = scores - 0.13 * (p**2 + q**2) / (reach**2)
            j, i = np.unravel_index(penalized.argmax(), scores.shape)
            conf = scores[j, i]
            if conf < 0.54 or min(i, j, 2 * reach - i, 2 * reach - j) < 1:
                continue

            def offset(l, c, r):
                return np.clip(0.5 * (l - r) / min(-1.0e-6, l + r - 2 * c), -0.5, 0.5)

            u = i - reach + offset(*scores[j, i - 1 : i + 2])
            v = j - reach + offset(*scores[j - 1 : j + 2, i])
            locs.append([x, y, u, v, conf])
    if len(locs) < 12:
        return
    locs = np.array(locs)
    xy = locs[:, :2]
    f = locs[:, 2:4]
    weight = locs[:, 4]
    _, near = cKDTree(xy).query(xy, k=8)
    dev = np.linalg.norm(f - np.median(f[near], axis=1), axis=1)
    keep = dev < max(4, 6 * scale)
    if keep.sum() < 12:
        return
    xy = xy[keep]
    f = f[keep]
    weight = weight[keep]

    def K(X, Y):
        dist = cdist(X, Y, "sqeuclidean")
        return np.exp(-dist / (2 * (70 * scale) ** 2)) + 0.28 * np.exp(
            -dist / (2 * (28 * scale) ** 2)
        )

    coef = np.linalg.solve(K(xy, xy) + np.diag(0.065 / weight**2), f)
    yy, xx = np.mgrid[: h + 8 : 8, : w + 8 : 8]
    grid = np.c_[xx.ravel(), yy.ravel()]
    delta = np.vstack(
        [K(t, xy) @ coef for t in np.array_split(grid, 1 + len(grid) // 4000)]
    ).reshape(*xx.shape, 2)
    if np.max(abs(delta)) > reach * 1.6:
        return
    y, x = np.indices((h, w), dtype="f")
    dense = cv.remap(np.float32(delta), x / 8, y / 8, cv.INTER_LINEAR)
    return dense, int(len(xy))


def metric(a, b, t):
    def edges(x):
        f = cv.GaussianBlur(np.float32(x), (0, 0), 1.15)
        return np.stack(
            [cv.Sobel(f, -1, i, 1 - i, scale=0.125) for i in [0, 1]], axis=-1
        )[t]

    x, y = edges(a), edges(b)
    return float((x * y).sum() / max(1.0, np.linalg.norm(x) * np.linalg.norm(y)))


def weave(photo, mask, old, prior, field, A, g, v, hole, start, end):
    H = np.array(prior["donor_transform"])
    T = np.linalg.inv(A)
    shape = g.shape

    def warp(x, M, flag=cv.INTER_LINEAR):
        return cv.warpPerspective(x, M, shape[::-1], flags=flag)

    gray = cv.cvtColor(photo, cv.COLOR_BGR2GRAY)
    gray[mask] = 127
    clear = cv.erode(
        np.uint8((~mask) & field), np.ones((7, 7), np.uint8), borderValue=0
    )
    donor = warp(gray, A @ H, cv.INTER_CUBIC)
    safe = warp(np.float32(clear), A @ H) > 0.99999
    yy, xx = np.indices(g.shape, dtype="f")
    zone = (yy >= start) & (yy < end) & (warp(np.float32(field), A) > 0.999)
    if (zone & hole & safe).sum() < 800:
        return
    result = local_map(g, donor, v & zone, safe, hole)
    if result is None:
        return
    flow, count = result
    q = np.dstack([xx, yy]) + flow
    valid = cv.remap(np.float32(safe), q, None, cv.INTER_LINEAR) > 0.9999
    mapped = cv.perspectiveTransform(q, H @ T)
    patch = cv.remap(gray, mapped, None, cv.INTER_CUBIC)
    dist = cv.distanceTransform(np.uint8(~hole), cv.DIST_L2, 5)
    hold = (dist >= 5) & (dist <= 9) & valid & v & zone & safe
    if hold.sum() < 150:
        return
    before = metric(g, donor, hold)
    after = metric(g, patch, hold)
    info = dict(
        anchors=count, holdout=int(hold.sum()), prior_ncc=before, refined_ncc=after
    )
    if after < 0.29 or after < before + 0.035:
        return None, info
    y, x = np.where(mask & field)
    xy = cv.perspectiveTransform(np.float32(np.c_[x, y])[:, None], A)[:, 0]

    def remap(im, uv, flag=cv.INTER_LINEAR):
        return np.concatenate(
            [
                cv.remap(im, t[:, None], None, flag)[:, 0]
                for t in np.array_split(np.float32(uv), 1 + len(uv) // 18000)
            ]
        )

    src = cv.perspectiveTransform((xy + remap(flow, xy))[:, None], H @ T)[:, 0]
    ok = (
        (remap(np.float32(clear), src) > 0.999)
        & (remap(np.float32(zone), xy) > 0.999)
        & (remap(np.float32(valid), xy) > 0.999)
    )
    if not ok.any():
        return None, info
    src = src[ok]
    pos = y[ok], x[ok]
    # Match broad illumination from the current correction; preserve the observed donor texture.
    warp_native = remap(photo, src, cv.INTER_CUBIC)
    ori = old.copy()
    ori[pos] = warp_native
    px = np.zeros_like(mask, "f")
    px[pos] = 1.0

    def smooth(x, sig):
        return cv.GaussianBlur(np.float32(x), (0, 0), sig)

    x0, y0, w, h = cv.boundingRect(np.uint8(px))
    sl = np.s_[max(0, y0 - 20) : y0 + h + 20, max(0, x0 - 20) : x0 + w + 20]
    sel = px[sl] > 0
    base = np.float32(ori[sl])
    filt = smooth(base, 1.85)
    edge = np.clip(base - filt, -42, 42)
    detail = 0.48 * edge + 0.16 * np.clip(base - smooth(base, 3), -48, 48)
    # Limit halos at dark and bright inlays and transfer only slowly varying colour.
    soft = np.clip(np.minimum(base, 255 - base) / 49, 0.08, 1)
    alpha = smooth(np.float32(sel), 14)
    bias = smooth((np.float32(old[sl]) - base) * sel[:, :, None], 14) / np.maximum(
        0.05, alpha[:, :, None]
    )
    crisp = base + detail * soft + 0.53 * np.clip(bias, -24, 24)
    return (pos, np.uint8(np.clip(crisp[sel], 0, 255)), src), info
