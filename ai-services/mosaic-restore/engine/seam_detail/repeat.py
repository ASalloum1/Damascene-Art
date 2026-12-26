"""Resample complete strips across a join using visible, rectified source material."""

from partial_fill.reflect import alignment, pull, project, smooth
import numpy as np
import cv2 as cv


def transform(im, m, t, flip):
    q = alignment(im, m, t, *flip)
    if (
        q is None
        or q["support"] < 0.99
        or q["coarse"] < 0.22
        or q["check"] < 0.09
        or q["fit"] < 0.18
        or q["samples"] < 250
    ):
        return
    return q


def oblique(im, m, b, a, meta, log):
    h, w = m.shape
    if not 0.48 < w / h < 0.78:
        return
    n, lab, stats, _ = cv.connectedComponentsWithStats(np.uint8(m))
    parts = [lab == i for i in range(1, n) if (a & (lab == i)).sum() > 500]
    if len(parts) != 2:
        return
    tile = b.copy()
    valid = cv.distanceTransform(np.uint8(~m), cv.DIST_L2, 5)
    y, x = np.indices(m.shape, dtype="f")
    for t in parts:
        yy, xx = np.nonzero(t)
        if abs(yy.mean() / h - 0.5) < 0.11 or np.ptp(yy) < 0.12 * h:
            return
        # Treat the entire band as a unit. Prefer a single reflected donor
        # for the band, allowing the centre to use the other axis.
        samples = {}
        for flip in [(1, -1), (-1, 1), (-1, -1)]:
            q = transform(im, m, t, flip)
            if not q:
                continue
            u, v = project(np.array(q["transform"]), x, y)
            d = pull(valid, u, v)
            ok = d > 3
            if ok[t].mean() < 0.24:
                continue
            log.setdefault("fits", []).append(q)
            rgb = b.astype("f")
            from partial_fill.register import adjust

            choose = t & ok
            if choose.any():
                adj = adjust(
                    im, im, m, m, np.array(q["transform"]), *np.nonzero(choose), q
                )
                rgb[choose] = adj
            samples[flip] = (rgb, d)
        if (1, -1) not in samples or (-1, 1) not in samples:
            return
        # Keep a reflection across the transverse axis at the central tip.
        priorities = [(1, -1), (-1, 1), (-1, -1)]
        rgb = b.astype("f")
        known = np.zeros_like(m)
        for flip in priorities[::-1]:
            if flip not in samples:
                continue
            img, d = samples[flip]
            weight = np.clip((d - 3) / 10, 0, 1)
            if (
                flip == (1, -1)
                and samples[flip][1][t].min() < 3
                and (d[t] > 3).mean() < 0.9
            ):
                # The longitudinal mirror follows the uninterrupted outer rail.
                edge = (np.abs(x - w * 0.5) / w - 0.065) / 0.035
                weight *= 1 - np.clip(edge, 0, 1) * np.clip(
                    (samples[(-1, 1)][1] - 3) / 7, 0, 1
                )
            weight = np.where(~known & (d > 3), 1, weight)
            rgb += weight[..., None] * (img - rgb)
            known |= d > 3
        if known[t].mean() < 0.965:
            return
        tile[t] = np.uint8(rgb[t])
    return tile, np.logical_or.reduce(parts)


def strips(im, m, b, a, meta, log):
    h, w = m.shape
    if w / h < 1.45:
        return
    y, x = np.indices(m.shape, dtype="f")
    valid = cv.distanceTransform(np.uint8(~m), cv.DIST_L2, 5)
    n, lab, stats, _ = cv.connectedComponentsWithStats(np.uint8(m))
    tile = b.copy()
    active = np.zeros_like(m)
    gray = cv.cvtColor(im, cv.COLOR_BGR2GRAY).astype("f")
    for i in range(1, n):
        t = lab == i
        if (a & t).sum() < 300:
            continue
        q = transform(im, m, t, (1, -1))
        if not q or q["check"] < 0.38:
            return
        T = np.array(q["transform"])
        u, v = project(T, x, y)
        l, j, W, H = cv.boundingRect(np.uint8(t & a))
        mid = l + W * 0.5
        cy = (T[1, 2] + T[1, 0] * mid) / (1 - T[1, 1])
        profile = gray[int(0.263 * h) : int(0.38 * h)].mean(0)

        def valley(sign):
            xx = np.int32(mid + sign * np.arange(0.20 * W, 0.42 * W))
            if not len(xx) or xx.min() < 1 or xx.max() >= w - 1:
                return
            local = profile[xx]
            if local.max() - local.min() < 53:
                return
            return float(xx[np.argmin(local)])

        left, right = valley(-1), valley(1)
        if left is None or right is None or not 0.42 * W < right - left < 0.85 * W:
            return

        # Locate top band using the exposed cross-bar immediately above the repeat.
        yy = np.arange(round(0.196 * h), round(0.27 * h))
        lum = gray[:, int(left + 4) : int(right - 4)].mean(1)
        start = yy[np.argmax(lum[yy + 2] - lum[yy - 2])] + int(h * 0.016)
        pitch = (cy - start) / 1.5
        count = round((cy - start) / (0.80 * (right - left)) * 2)
        if count != 3 or not 0.12 * h < pitch < 0.20 * h:
            return
        # Continue a whole unit, including its points, through the gap.
        dist = abs(y - cy)
        sample_y = cy - dist
        band = (x >= left - 2) & (x <= right + 2)
        inner = (dist <= pitch * 0.5) & band
        sample_y = np.where(inner, cy - pitch + (y - cy) * 0.86, sample_y)
        sample_y = np.where(
            (dist <= pitch * 0.5) & ~band,
            cy - pitch * 0.5 - abs(dist - pitch * 0.5),
            sample_y,
        )
        # Limit the transition near the edges to the end of the last visible repeat.
        sample_y = np.minimum(sample_y, cy - pitch * 0.5 - 3)
        # Smooth displacement of the stripe along the face vertical.
        sample_x = x + (u - x) * 0.5 * (1 + (cy - sample_y) / np.maximum(1, dist))
        slope = T[0, 1] * 0.5
        sample_x = np.where(dist < 0.68 * pitch, x + (y - sample_y) * slope, sample_x)
        sample_x = np.where(y < cy, x + (y - sample_y) * slope, sample_x)
        d = pull(valid, sample_x, sample_y)
        ok = d > 2.7
        region = t & (dist < 0.95 * pitch) & (x > l - 0.1 * W) & (x < l + 1.1 * W)
        if ok[region].mean() < 0.90:
            return
        img = pull(im, sample_x, sample_y, cv.INTER_CUBIC)
        weight = np.minimum(
            np.clip((0.95 * pitch - dist) / 12, 0, 1), np.clip((d - 2.7) / 3, 0, 1)
        )
        tile[region] = np.clip(
            b[region] + (img[region].astype("f") - b[region]) * weight[region, None],
            0,
            255,
        )
        active |= region & (weight > 0.02)
        log.setdefault("repeat", []).append(
            [left, right, float(cy), float(start), float(pitch), q["check"]]
        )
    if active.any():
        return tile, active
