"""Refine the joins in native coordinates. Existing repairs constrain edges only."""

from .reflect import project, pull, smooth
import numpy as np, cv2 as cv


def adjust(raw, before, mask, remaining, T, yy, xx, info):
    y0, x0 = max(0, min(yy) - 65), max(0, min(xx) - 65)
    y1, x1 = min(raw.shape[0], max(yy) + 66), min(raw.shape[1], max(xx) + 66)
    roi = np.s_[y0:y1, x0:x1]
    y, x = np.mgrid[roi].astype("f")
    X, Y = project(T, x, y)
    src = pull(raw, X, Y)
    known = ~remaining[roi]
    observed = cv.distanceTransform(np.uint8(~mask), cv.DIST_L2, 5)
    ok = pull(observed, X, Y) > 3
    base = before[roi]
    ref = cv.cvtColor(base, cv.COLOR_BGR2GRAY).astype("f")
    ref = smooth(ref, 1.1) - smooth(ref, 6)
    g = cv.cvtColor(src, cv.COLOR_BGR2GRAY).astype("f")
    g = smooth(g, 1.1) - smooth(g, 6)
    away = cv.distanceTransform(np.uint8(known), cv.DIST_L2, 5)
    rows = []
    for j in range(29, len(x) - 29, 13):
        for i in range(29, x.shape[1] - 29, 13):
            if not 6 <= away[j, i] <= 31 or not ok[j, i]:
                continue
            a = ref[j - 16 : j + 17, i - 16 : i + 17]
            w = (away[j - 16 : j + 17, i - 16 : i + 17] > 3).astype("f")
            if w.sum() < 425 or a[w > 0].std() < 9:
                continue
            b = g[j - 28 : j + 29, i - 28 : i + 29]
            scores = cv.matchTemplate(b, a, cv.TM_CCORR_NORMED, mask=w)
            usable = cv.matchTemplate(
                ok[j - 28 : j + 29, i - 28 : i + 29].astype("f"), w, cv.TM_CCORR
            )
            scores[~np.isfinite(scores) | (usable < w.sum() * 0.94)] = -1
            du, dv = np.meshgrid(np.arange(-12, 13), np.arange(-12, 13))
            val = scores - 0.0007 * (du**2 + dv**2)
            p, q = np.unravel_index(val.argmax(), val.shape)
            if scores[p, q] < 0.60:
                continue
            rows.append([i, j, q - 12, p - 12, scores[p, q]])
    info["anchors"] = len(rows)
    if len(rows) >= 5:
        mat = np.array(rows, dtype="f")
        a, b = mat[:, :2], mat[:, 2:4]
        dist = ((a[:, None] - a) ** 2).sum(-1)
        error = ((b[:, None] - b) ** 2).sum(-1)
        quality = ((dist < 48**2) & (error <= 12)).sum(1)
        weight = mat[:, 4] ** 4 * np.minimum(quality / 4.0, 1.0) * (quality >= 2)
        sy, sx = np.mgrid[0 : y.shape[0] : 5, 0 : y.shape[1] : 5].astype("f")
        delta = np.zeros((len(sx), sx.shape[1], 2), "f")
        norm = np.full(sx.shape, 0.075, "f")
        for (i, j), d, w in zip(a, b, weight):
            if w <= 0:
                continue
            val = w * np.exp(-((sx - i) ** 2 + (sy - j) ** 2) / (2 * 30**2))
            delta += val[..., None] * d
            norm += val
        flow = cv.resize(
            delta / norm[..., None], x.shape[::-1], interpolation=cv.INTER_CUBIC
        )
        U, V = project(T, x + flow[:, :, 0], y + flow[:, :, 1])
        safe = pull(observed, U, V) > 3
        X = np.where(safe, U, X)
        Y = np.where(safe, V, Y)
    src = pull(raw, X, Y, cv.INTER_CUBIC).astype("f")
    good = known & (pull(observed, X, Y) > 3)
    error = base.astype("f") - src

    def fields(w, s):
        return smooth(error * w[:, :, None], s) / np.maximum(
            0.0001, smooth(np.float32(w), s)[:, :, None]
        )

    tint = fields(good.astype("f"), 34)
    weight = (good / (1.0 + (abs(error - tint).mean(2) / 26) ** 2)).astype("f")
    shade = fields(weight, 29)
    diff = src + np.clip(shade, -57, 57) * 0.87
    return np.clip(diff[yy - y0, xx - x0], 0, 255).astype("uint8")
