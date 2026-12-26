"""Small mixed-pixel margins of black synthetic markings. Never guess on real damage."""

import cv2 as cv
import numpy as np
from engine200.geometry import require


def recover(a, m):
    g = cv.cvtColor(a, cv.COLOR_BGR2GRAY).astype("f")
    refined = m.copy()
    log = []
    count, labels, stats, _ = cv.connectedComponentsWithStats(np.uint8(m))
    require(count <= 65, "Unexpected number of painted masks")
    for n, (x, y, w, h, area) in enumerate(stats[1:], 1):
        region = labels == n
        record = dict(core=int(area), kind="unchanged")
        log.append(record)
        if min(x, y, a.shape[1] - x - w, a.shape[0] - y - h) < 4 or min(w, h) < 15:
            continue
        inner = cv.erode(np.uint8(region), np.ones((5, 5), "uint8")) > 0
        if not inner.any() or np.mean(a[inner].max(1) < 16) < 0.98:
            continue
        if area > 0.98 * w * h:
            rect = np.s_[y : y + h, x : x + w]
            if ((labels[rect] != n) & (labels[rect] != 0)).any():
                continue
            ext = np.zeros((2, 2), int)
            for d in (0, 1):
                for k, sign in enumerate((-1, 1)):
                    edge = rect[d].start - 1 if sign == -1 else rect[d].stop
                    stripe = np.take(g, edge, axis=d)[rect[1 - d]]
                    outer = np.take(g, edge + sign, axis=d)[rect[1 - d]]
                    support = np.take(region, edge - sign, axis=d)[rect[1 - d]].mean()
                    if (
                        support > 0.8
                        and np.median((stripe + 1) / (outer + 1)) < 0.81
                        and (stripe < outer).mean() > 0.70
                    ):
                        ext[d, k] = 1
            r = np.zeros_like(m)
            r[y - ext[0, 0] : y + h + ext[0, 1], x - ext[1, 0] : x + w + ext[1, 1]] = (
                True
            )
            record.update(kind="rectangle", extensions=ext.tolist())
        elif 0.68 < area / (w * h) < 0.86:
            contour = max(
                cv.findContours(
                    np.uint8(region), cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE
                )[0],
                key=cv.contourArea,
            )
            if len(contour) < 12:
                continue
            (cx, cy), (u, v), angle = cv.fitEllipse(contour)
            if min(u, v) < 12:
                continue
            t = np.deg2rad(angle)

            def radius(X, Y):
                return np.hypot(
                    (X * np.cos(t) + Y * np.sin(t)) * 2 / u,
                    (Y * np.cos(t) - X * np.sin(t)) * 2 / v,
                )

            residual = radius(contour[:, 0, 0] - cx, contour[:, 0, 1] - cy) - 1
            if np.percentile(abs(residual), 95) > 0.10:
                continue
            yy, xx = np.where(
                (cv.dilate(np.uint8(region), np.ones((3, 3), "uint8")) > 0) & ~m
            )
            vx, vy = xx - cx, yy - cy
            radius_px = (radius(vx, vy) - 1) * np.minimum(u, v) * 0.5
            size = np.maximum(np.hypot(vx, vy), 1)

            def outward(step):
                return g[
                    np.rint(yy + step * vy / size).astype(int),
                    np.rint(xx + step * vx / size).astype(int),
                ]

            ratio = (g[yy, xx] + 2) / (np.maximum(outward(1), outward(2)) + 2)
            if np.median(ratio) > 0.79:
                continue
            r = region.copy()
            use = (radius_px < 2.1) & ((ratio < 0.87) | (g[yy, xx] < 32))
            r[yy[use], xx[use]] = True
            record.update(kind="ellipse", ratio=float(np.median(ratio)))
        else:
            continue
        if (r & m & ~region).any():
            continue
        record["added"] = int((r & ~m).sum())
        refined |= r
    return refined, log


def bridge(image, core, expanded):
    """Interpolate only newly detected edge pixels along the best matching local line."""
    yy, xx = np.where(expanded & ~core)
    if not len(xx):
        return image.copy()
    # Endpoint pairs must straddle the missing strip, one on the restoration,
    # one on the untouched photo. Prefer nearby pairs and coherent gradients.
    y, x = yy + 6, xx + 6
    zone = np.pad(np.where(core, 1, np.where(expanded, 0, 2)), 6)
    pixels = np.pad(image.astype("f"), ((6, 6), (6, 6), (0, 0)), mode="edge")
    best = np.full(len(y), np.inf)
    values = np.zeros((len(y), 3), "f")
    for vx, vy in [(1, 0), (0, 1), (1, 1), (1, -1), (2, 1), (2, -1), (1, 2), (1, -2)]:

        def end(sign):
            for j in range(1, 6):
                step = sign * j / max(abs(vx), abs(vy))
                yi = y + round(step * vy)
                xi = x + round(step * vx)
                state = zone[yi, xi]
                if j == 1:
                    labels = state.copy()
                    color = pixels[yi, xi].copy()
                    length = np.ones(len(y))
                else:
                    take = (labels == 0) & (state != 0)
                    labels[take] = state[take]
                    color[take] = pixels[yi[take], xi[take]]
                    length[take] = j
                if labels.all():
                    break
            return labels, color, length

        l, a, dl = end(-1)
        r, b, dr = end(1)
        dist = (dl + dr) * np.hypot(vx, vy) / max(abs(vx), abs(vy))
        cost = np.abs(a - b).mean(1) + dist * 10
        take = (l + r == 3) & (cost < best)
        values[take] = ((a * dr[:, None] + b * dl[:, None]) / (dl + dr)[:, None])[take]
        best[take] = cost[take]
    # Tiny corner gaps can lack an opposing pair.
    missing = ~np.isfinite(best)
    if missing.any():
        weight = (zone != 0).astype("f")
        average = cv.blur(pixels * weight[:, :, None], (5, 5)) / np.maximum(
            0.001, cv.blur(weight, (5, 5))[:, :, None]
        )
        values[missing] = average[y[missing], x[missing]]
    out = image.copy()
    out[yy, xx] = np.clip(np.rint(values), 0, 255).astype("uint8")
    return out
