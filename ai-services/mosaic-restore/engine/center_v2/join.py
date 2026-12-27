"""Estimate small bounded registration shifts at the visible rim only."""

import cv2 as cv, numpy as np
from .ornament import corr


def offsets(raw, known, use, paint, warp, scale):
    # Local zero-mean match between the outside of the design and visible wood.
    # A displacement only moves design coordinates, never the input photograph.
    size = int(np.clip(round(0.092 * scale), 6, 24))
    step = max(3, size // 2)
    limit = round(0.64 * size)
    pad = 2 * size + limit + 2
    x, y, w, h = cv.boundingRect(np.uint8(use))
    x0 = max(0, x - pad)
    y0 = max(0, y - pad)
    roi = np.s_[y0 : y + h + pad, x0 : x + w + pad]
    z = np.uint8(use[roi])
    height, width = z.shape
    gray = cv.cvtColor(raw[roi], cv.COLOR_BGR2GRAY).astype(np.float32) / 255
    valid = np.float32(known[roi])
    proj = np.array([[1.0, 0, x0], [0, 1.0, y0], [0, 0, 1.0]])
    test = (
        cv.warpPerspective(
            cv.cvtColor(paint, cv.COLOR_BGR2GRAY),
            warp @ proj,
            (width, height),
            flags=cv.WARP_INVERSE_MAP | cv.INTER_LINEAR,
        ).astype(np.float32)
        / 255
    )
    rim = cv.dilate(z, np.ones((3, 3), np.uint8)) - z
    pts = np.column_stack(np.where(rim)[::-1])
    _, inds = np.unique(pts // step, axis=0, return_index=True)
    total = np.zeros((height, width, 3), np.float32)
    count = 0
    for px, py in pts[inds]:
        a = size + limit
        if px < a or py < a or px + a >= width or py + a >= height:
            continue
        region = np.s_[py - size : py + size + 1, px - size : px + size + 1]
        ref = gray[region]
        v = valid[region]
        if v.sum() < 0.26 * v.size or ref[v > 0].std() < 0.078:
            continue
        b = test[py - a : py + a + 1, px - a : px + a + 1]
        # Fixed mask of observed pixels for every search offset.
        c, _ = corr(b, np.ones_like(b), ref, v)
        yy, xx = np.indices(c.shape) - limit
        merit = c - 0.088 * (xx**2 + yy**2) / limit**2
        j, i = np.unravel_index(merit.argmax(), c.shape)
        if c[j, i] < 0.43 or merit[j, i] < c[limit, limit] + 0.028:
            continue
        score = float(c[j, i]) ** 2
        total[py, px] = score * np.array([xx[j, i], yy[j, i], 1.0])
        count += 1
    field = cv.GaussianBlur(total, (0, 0), size * 0.74)
    weight = field[:, :, 2]
    strength = np.minimum(1, weight * size * size * 5)
    delta = field[:, :, :2] / np.maximum(weight[:, :, None], 1e-8)
    delta *= strength[:, :, None]
    return delta[z > 0], count


def contact(raw, known, use, values, scale):
    # Extend short, coherent visible strokes along their tangent across the join.
    # Normalized smoothing prevents any contribution from missing pixels.
    x, y, w, h = cv.boundingRect(np.uint8(use))
    reach = float(np.clip(0.032 * scale, 1.2, 6.0))
    pad = int(4 * reach + 6)
    roi = np.s_[max(0, y - pad) : y + h + pad, max(0, x - pad) : x + w + pad]
    k = known[roi]
    u = use[roi]
    im = raw[roi]
    if not k.any():
        return values, 0
    dist = cv.distanceTransform(np.uint8(~k), cv.DIST_L2, 5)
    band = dist[u] < reach + 1
    if not band.any():
        return values, 0
    yy, xx = np.where(u & (dist < reach + 1))
    gray = cv.cvtColor(im, cv.COLOR_BGR2GRAY).astype("f")
    kernel = np.ones((3, 3), np.uint8)
    ok = cv.erode(np.uint8(k), kernel) > 0
    gx = cv.Sobel(gray, cv.CV_32F, 1, 0) * ok
    gy = cv.Sobel(gray, cv.CV_32F, 0, 1) * ok
    M = cv.GaussianBlur(
        np.stack([gx * gx - gy * gy, 2 * gx * gy, gx * gx + gy * gy], axis=-1),
        (0, 0),
        max(2, reach * 0.88),
    )[yy, xx]
    theta = np.arctan2(M[:, 1], M[:, 0]) * 0.5
    strength = np.hypot(M[:, 0], M[:, 1]) / np.maximum(1, M[:, 2])
    tx = -np.sin(theta)
    ty = np.cos(theta)
    dx = -cv.Sobel(dist, cv.CV_32F, 1, 0)[yy, xx]
    dy = -cv.Sobel(dist, cv.CV_32F, 0, 1)[yy, xx]
    norm = np.maximum(0.001, np.hypot(dx, dy))
    dx /= norm
    dy /= norm
    dot = tx * dx + ty * dy
    sign = np.where(dot < 0, -1.0, 1.0)
    align = (strength > 0.42) & (abs(dot) > 0.49) & (M[:, 2] > 220)
    vx = np.where(align, tx * sign, dx)
    vy = np.where(align, ty * sign, dy)
    done = np.zeros(len(xx), bool)
    colors = values[band].copy()
    for t in np.arange(1.0, 2.8 * reach + 4, 0.5):
        qx = np.rint(xx + t * vx).astype(int).clip(0, k.shape[1] - 1)
        qy = np.rint(yy + t * vy).astype(int).clip(0, k.shape[0] - 1)
        hit = (~done) & k[qy, qx]
        colors[hit] = im[qy[hit], qx[hit]]
        done |= hit
    w = np.clip(1 - dist[yy, xx] / (reach + 1), 0, 1) ** 1.35
    values[band] += (colors - values[band]) * w[:, None]
    return values, int(done.sum())
