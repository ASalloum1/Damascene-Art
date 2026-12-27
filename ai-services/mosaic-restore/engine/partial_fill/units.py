"""Detect a common rosette on a chain of diamonds. Transfer only a visible source."""

import numpy as np, cv2 as cv
from .reflect import pull, project, smooth


def rotation_center(im, ok):
    h, w = ok.shape
    y, x = np.mgrid[
        int(0.5 * h - 0.20 * w) : int(0.5 * h + 0.2 * w) : 2,
        int(0.29 * w) : int(0.71 * w) : 2,
    ]
    g = cv.cvtColor(im, cv.COLOR_BGR2GRAY).astype("f")
    p = g[y, x].ravel()
    if not ok[y, x].all() or p.std() < 18:
        return

    def score(cx, cy):
        xx = int(cx * 2) - x
        yy = int(cy * 2) - y
        if (
            yy.min() < 0
            or xx.min() < 0
            or yy.max() >= h
            or xx.max() >= w
            or not ok[yy, xx].all()
        ):
            return -1.0
        q = g[yy, xx].ravel()
        return float(np.corrcoef(p, q)[0, 1]) if q.std() > 3 else -1.0

    i, j = w * 0.5, h * 0.5
    for steps in [3.0, 0.5]:
        val, i, j = max(
            (score(i + u, j + v), i + u, j + v)
            for u in np.arange(-6, 7) * steps
            for v in np.arange(-6, 7) * steps
        )
    return [val, i, j]


def centers(im, ok, mid, upto, log):
    h, w = ok.shape
    _, cx, cy = mid
    g = cv.cvtColor(im, cv.COLOR_BGR2GRAY).astype("f")
    radius = int(w * 0.162)
    x0, y0 = int(cx) - radius, int(cy) - radius
    sample = g[y0 : y0 + 2 * radius + 1, x0 : x0 + 2 * radius + 1]
    if not ok[y0 : y0 + 2 * radius + 1, x0 : x0 + 2 * radius + 1].all():
        return
    y, x = np.mgrid[-radius : radius + 1, -radius : radius + 1]
    select = np.hypot(x, y) < radius
    test = (np.floor(x / 13) + 2 * np.floor(y / 13)) % 5 == 0
    r0 = max(radius, int(0.10 * h))
    r1 = min(int(0.41 * h), upto)
    sig = smooth(g, 1.25) - smooth(g, 10)
    check = sig[y0 : y0 + 2 * radius + 1, x0 : x0 + 2 * radius + 1]

    def score(dx, dy, sx, sy, mode):
        p = select & (test == mode)
        if not mode:
            p &= (x % 3 == 0) & (y % 3 == 0)
        xx = dx + x[p] * sx
        yy = dy + y[p] * sy
        a = pull(ok, xx, yy, cv.INTER_NEAREST).ravel() > 0
        if a.mean() < 0.18:
            return -1
        l = check[p][a]
        r = pull(sig, xx[a], yy[a]).ravel()
        if min(l.std(), r.std()) < 5:
            return -1
        return float(np.corrcoef(l, r)[0, 1])

    ok = np.uint8(ok)
    # Coarse search over centre positions followed by an anisotropic subpixel fit.
    val, i, j = max(
        (score(i, j, 1, 1, False), i, j)
        for i in range(int(cx - 0.04 * w), int(cx + 0.04 * w) + 1, 4)
        for j in range(r0, r1, 4)
    )
    sx = sy = 1.0
    for st in [1.0, 0.5]:
        for _ in range(2):
            val, i, j = max(
                (score(i + di, j + dj, sx, sy, False), i + di, j + dj)
                for di in np.arange(-4, 5) * st
                for dj in np.arange(-4, 5) * st
            )
            val, sx, sy = max(
                (score(i, j, sx + di, sy + dj, False), sx + di, sy + dj)
                for di in np.arange(-3, 4) * st * 0.018
                for dj in np.arange(-3, 4) * st * 0.018
            )
    return [val, score(i, j, sx, sy, True), i, j, sx, sy]


def chain(im, mask, prior, pending, log):
    h, w = mask.shape
    valid = cv.erode(np.uint8(~mask), np.ones((9, 9), "uint8"))
    mid = rotation_center(im, valid)
    if mid is None or mid[0] < 0.46:
        return
    log["center"] = mid
    canvas = prior.copy()
    for side in [1, -1]:
        raw = im[::side].copy()
        safe = valid[::side].copy()
        base = prior[::side].copy()
        active = pending[::side]
        center = mid.copy()
        if side == -1:
            center[2] = h - 1 - center[2]
        ok = cv.erode(np.uint8(~active), np.ones((7, 7), "uint8"))
        match = centers(base, ok, center, h, log)
        log.setdefault("matched", []).append(match)
        if match is None or min(match[:2]) < 0.45:
            return
        _, _, cx, cy, sx, sy = match
        _, mx, my = center
        if not (0.12 < cy / h < 0.20 or 0.29 < cy / h < 0.37):
            return
        y, x = np.mgrid[: h // 2, :w].astype("f")
        axis = cx + (mx - cx) * (y - cy) / (my - cy)
        dx = x - axis
        u = abs(dx)
        dy = y - cy
        zone = cv.dilate(np.uint8(active), np.ones((7, 7), "uint8"))[: len(x)] > 0
        if not zone.any() or max(u[zone]) > w * 0.23:
            return
        core = (abs(x - mx) + abs(y - h * 0.5) < w * 0.23) & (safe[: len(x)] > 0)
        palette = raw[: len(x)][core]
        if len(palette) < 300:
            return
        dark, wood, light = np.percentile(palette, [10, 43, 92], axis=0)
        red = palette[
            np.argsort(palette[:, 2].astype(float) - palette[:, 1])[
                -max(20, len(palette) // 9) :
            ]
        ].mean(0)
        rng = np.random.default_rng(134)
        grain = cv.resize(
            rng.standard_normal((h // 14, w // 2)).astype("f"),
            x.shape[::-1],
            interpolation=cv.INTER_CUBIC,
        ) * 4 + rng.normal(0, 3, x.shape)
        layer = np.zeros((*x.shape, 3), "f") + wood

        def paste(sel, tx, ty):
            pick = sel & zone & (pull(safe, tx, ty) > 0.999)
            layer[pick] = pull(raw, tx, ty, cv.INTER_CUBIC)[pick]
            return pick

        if cy / h < 0.20:
            # Infer the transverse separator from the exposed ends on both sides.
            rows = np.arange(int(cy + 0.285 * w), int(cy + 0.385 * w))
            stripe = []
            gray = cv.cvtColor(raw, cv.COLOR_BGR2GRAY)
            for sign in (-1, 1):
                ix = (cx + sign * w * np.arange(0.193, 0.294, 0.002)).astype(int)
                vals = gray[rows[:, None], ix].astype(float)
                vals[safe[rows[:, None], ix] == 0] = 0
                means = np.median(vals, axis=1)
                step = int(0.022 * w)
                if means.max() - means.min() < 45:
                    return
                stripe.append(
                    rows[np.argmax(np.convolve(means, np.ones(2 * step + 1), "same"))]
                )
            band = np.mean(stripe) + (stripe[1] - stripe[0]) * dx / (0.48 * w)
            z = y - band
            layer[:] = dark * 0.86
            # Mirror the exposed half diamond and use the intact central tile at its core.
            paste(z < 0, x, 2 * cy - y)
            paste((u + abs(dy) < 0.171 * w) & (z < 0), mx + (x - cx) / sx, my + dy / sy)
            # Miter the two measured-pitch frame families above the inner star.
            roof = z - 1.045 * u
            inner = z - 2.43 * u
            for dist, limit, colors in [
                (roof, 0.062, [dark, light, wood, dark, light]),
                (inner, 0.239, [light, dark, light, wood, dark, light]),
            ]:
                start = 0.004 if dist is roof else 0.052
                stop = start + limit if dist is roof else 0.246
                for a, c in zip(np.linspace(start, stop, len(colors)), colors):
                    layer[dist > w * a] = c
                if dist is roof:
                    layer[dist > w * stop] = 0.43 * light + 0.57 * red
                else:
                    layer[dist > w * stop] = red * 0.75
            # Continue the stripe texture along its measured slope.
            for slope, dist, lower, upper, loc in [
                (1.045, roof, 0.008, 0.072, 0.227),
                (2.43, inner, 0.061, 0.237, 0.126),
            ]:
                target = (dist > lower * w) & (dist < upper * w) & (z > 0.025 * w)
                du = loc * w + abs((u % (w * 0.05)) - 0.025 * w)
                paste(target, axis + np.sign(dx + 0.01) * du, y + slope * (du - u))
            for sign in (-1, 1):
                loc = (0.19 + abs(((dx / w + 0.025) % 0.16) - 0.08)) * w
                tx = cx + sign * loc
                ty = z + stripe[int(sign > 0)]
                paste(abs(z) < 0.027 * w, tx, ty)
        else:
            # Elongated kite with a central medallion and two converging side rails.
            apex = 0.065 * h
            slope = 2.46
            rise = y - apex - slope * u
            layer[:] = 0.58 * wood + 0.42 * light
            for start, c in [
                (-0.011, light),
                (0.0, dark),
                (0.011, wood),
                (0.024, light),
                (0.033, dark),
                (0.044, light),
                (0.059, dark),
                (0.076, wood),
                (0.09, light),
                (0.112, dark),
                (0.124, red * 0.79),
            ]:
                layer[rise > start * w] = c
            for sign in (-1, 1):
                # Translate along the axis of a stripe, preserving its lateral offset.
                source_y = (0.133 + abs((y / h % 0.051) - 0.025)) * h
                du = (source_y - apex - rise) / slope
                paste(
                    (rise > -0.008 * w) & (rise < 0.121 * w) & (du > 0),
                    axis + sign * du,
                    source_y,
                )
            # Match the reddish wood in surviving lateral wedges when available.
            wedge = (
                (rise > 0.136 * w)
                & (abs(dy) + u > 0.248 * w)
                & (abs(dy) + u < 0.303 * w)
                & (u > 0.123 * w)
                & (dy < 0)
                & (safe[: len(x)] > 0)
            )
            colors = raw[: len(x)][wedge].astype("f")
            colors = colors[(colors[:, 2] - colors[:, 1] > 54) & (colors[:, 1] < 126)]
            if len(colors) > 80:
                layer[rise > 0.124 * w] = np.median(colors, axis=0)
            # Use a smaller repetition to finish the interior of the triangular end.
            span = cy - apex
            med_y = apex + 0.50 * span
            diamond = u / (0.071 * w) + abs(y - med_y) / (0.183 * span)
            for radius, c in [(1.10, dark), (1.035, light), (0.95, dark)]:
                layer[diamond < radius] = c
            paste(diamond < 0.88, mx + dx * 2.35, my + (y - med_y) * 1.48)
            # Match the centre tile, including its diagonal inlay.
            rho = abs(x - cx) / sx + abs(dy) / sy
            for dist, c in [(0.227, light), (0.219, dark), (0.21, light)]:
                layer[rho < dist * w] = c
            paste(rho < 0.204 * w, mx + (x - cx) / sx, my + dy / sy)
        layer += grain[..., None] * 0.67
        dest = canvas[::side][: len(x)]
        dest[zone] = np.clip(smooth(layer, 0.60)[zone], 0, 255)
    return canvas


def columns(raw, m, b, pending, stats, log):
    h, w = m.shape
    result = b.copy()
    valid = cv.erode(np.uint8(~m), np.ones((7, 7), "uint8"))
    y, x = np.indices(m.shape, dtype="f")
    for l, t, W, H, count in stats:
        mid = l + W / 2
        if abs(t + H / 2 - h * 0.5) > 0.085 * h or W / H < 1.6:
            return
        # A continuous narrow upright rail on each side supports extrusion.
        patch = raw[int(0.27 * h) : int(0.38 * h), l : l + W]
        profile = cv.cvtColor(patch, cv.COLOR_BGR2GRAY).mean(0)
        if np.ptp(profile) < 55:
            return
        selected = (abs(x - mid) < W * 0.6) & (abs(y - t - H / 2) < H * 0.75) & pending
        above = np.where(m[:, l : l + W].any(1))[0]
        above = above[above >= t - 0.08 * h]
        if not len(above):
            return
        first = above[0]
        gap = np.flatnonzero((~m[:, l : l + W]).all(1) & (np.arange(h) < first))
        if len(gap) < 0.12 * h:
            return
        pivot = first - 5
        # Match both exposed ends with a symmetric fold in their shared strip.
        ty = pivot - abs(((y - pivot + 0.092 * h) % (2 * 0.092 * h)) - 0.092 * h)
        if not selected.any() or not (pull(valid, x, ty)[selected] > 0.99).all():
            return
        result[selected] = pull(raw, x, ty, cv.INTER_CUBIC)[selected]
        log.setdefault("strips", []).append(int(pivot))
    return result
