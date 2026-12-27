"""Repair a chain of diamonds with rail fits made only on exposed parts of the lid."""

import numpy as np
import cv2 as cv
from partial_fill.reflect import pull, smooth


def find_rail(gray, ok, sign, cx, cy, apex):
    h, w = ok.shape
    # Search for a pair of white lines bounding a darker inlaid band.
    y = np.arange(round(apex + 0.1 * w), round(cy - 0.03 * w), 2, dtype="f")[:, None]
    offset = np.arange(-0.055 * w, 0.115 * w, dtype="f")[None, :]
    rows = np.arange(offset.size)
    best = None
    for slope in np.arange(0.366, 0.455, 0.002):
        x = cx + sign * ((y - apex) * slope - offset)
        yy = np.broadcast_to(y, x.shape)
        mask = pull(ok, x, yy) > 0.99
        v = pull(gray, x, yy)
        profile = (v * mask).sum(0) / np.maximum(1, mask.sum(0))
        for d in range(round(0.048 * w), round(0.061 * w)):
            r = rows[(rows > 0.026 * w) & (rows < 0.081 * w)]
            gap = round(0.011 * w)
            contrast = profile - 0.5 * (np.roll(profile, gap) + np.roll(profile, -gap))
            score = contrast[r] + contrast[r + d] - 0.4 * abs(offset[0, r])
            j = np.argmax(score)
            if best is None or score[j] > best[0]:
                best = (float(score[j]), float(slope), float(offset[0, r[j]]), int(d))
    return best


def diamonds(im, m, b, a, meta, log):
    h, w = m.shape
    matches = meta.get("matched", [])
    if len(matches) != 2 or not all(
        q and 0.29 < q[3] / h < 0.37 and min(q[:2]) > 0.46 for q in matches
    ):
        return
    if w < 260 or w / h >= 0.46:
        return
    dest = b.copy()
    if np.max(np.where(m)[1]) - np.min(np.where(m)[1]) > 0.42 * w:
        return
    _, mx, my0 = meta["center"]
    valid = cv.erode(np.float32(~m), np.ones((7, 7), "uint8"))
    for side, match in zip([1, -1], matches):
        _, _, cx, cy, sx, sy = match
        my = my0 if side == 1 else h - 1 - my0
        src = im[::side].copy()
        safe = valid[::side].copy()
        g = cv.cvtColor(src, cv.COLOR_BGR2GRAY).astype("f")
        apex = 0.066 * h
        rails = [find_rail(g, safe, sign, cx, cy, apex) for sign in (-1, 1)]
        log.setdefault("rails", []).append(rails)
        if min(q[0] for q in rails) < 58:
            return
        y, x = np.indices((h // 2, w), dtype="f")

        def line(sign, z):
            _, slope, start, d = rails[int(sign > 0)]
            return cx + sign * ((z - apex) * slope - start)

        L, R = line(-1, y), line(1, y)
        center = (L + R) / 2
        dx = x - center
        u = abs(dx)
        dy = y - cy
        zone = cv.dilate(np.uint8(m[::side][: len(x)]), np.ones((7, 7), "uint8")) > 0
        if not zone.any() or np.max(u[zone]) > w * 0.23:
            return
        # A continuous original middle tile controls orientation and physical scale.
        ring = (
            (abs(y - cy) < 0.155 * w)
            & (u > 0.135 * w)
            & (u < 0.21 * w)
            & (safe[: len(x)] > 0.99)
        )
        samples = src[: len(x)][ring].astype("f")
        if len(samples) < 250:
            return
        red = samples[(samples[:, 2] - samples[:, 1] > 53) & (samples[:, 1] < 115)]
        if len(red) < 50:
            return
        wood = np.median(red, axis=0)
        palette = src[
            round(my - 0.12 * w) : round(my + 0.12 * w),
            round(mx - 0.12 * w) : round(mx + 0.12 * w),
        ]
        dark, light = np.percentile(palette, [5, 95], axis=(0, 1))
        rng = np.random.default_rng(135)
        grain = smooth(rng.standard_normal(y.shape).astype("f"), 1) * 14 + rng.normal(
            0, 3, y.shape
        )
        layer = np.zeros((*x.shape, 3), "f") + wood

        def paste(sel, tx, ty):
            pick = sel & zone & (pull(safe, tx, ty) > 0.999)
            layer[pick] = pull(src, tx, ty, cv.INTER_CUBIC)[pick]
            return pick

        # Small diamond between the converging rails. Its points meet the frame.
        tip = apex + 0.315 * w
        # Continue the exposed light bevel up to the point of the new diamond.
        field = (
            (u < 0.022 * w)
            & (y > apex + 0.195 * w)
            & (y < tip)
            & (safe[: len(x)] > 0.99)
        )
        ivory = src[: len(x)][field]
        if len(ivory) < 50:
            return
        tip_color = np.maximum(np.percentile(ivory, 77, axis=0), light * 0.91)
        envelope = y + u * 0.58
        for offset, shade in [
            (0.041, light),
            (0.033, dark),
            (0.021, light),
            (0.012, dark),
            (0.0, tip_color),
        ]:
            layer[envelope < tip + w * offset] = shade
        end = cy - 0.215 * w * sy
        middle = (tip + end) / 2
        v = (y - middle) / ((end - tip) / 2)
        d = u / (0.059 * w) + abs(v)
        for radius, col in [(1.1, dark), (1.04, light), (0.955, dark)]:
            layer[d < radius] = col
        paste(d < 0.89, mx + dx * 2.9, my + v * 0.176 * w)
        # Continue side wood under the mitres; light and dark outlines follow the unit.
        rho = abs(x - cx) / sx + abs(dy) / sy
        for radius, col in [
            (0.228, light),
            (0.220, dark),
            (0.213, light),
            (0.205, dark),
        ]:
            layer[rho < radius * w] = col
        paste(rho < 0.201 * w, mx + (x - cx) / sx, my + dy / sy)
        # Extend each measured strip in its own coordinates from an unmasked counterpart.
        for sign in (-1, 1):
            width = rails[int(sign > 0)][3]
            t = (line(sign, y) - x) * sign / width
            sel = (sign * dx >= 0) & (t < 1.24) & (dy < 0)
            layer[sel & (t > 1.0)] = dark
            layer[sel & (t < 0.96)] = light
            used = np.zeros_like(sel)
            for other, oy in [
                (sign, y + 0.246 * w),
                (sign, y - 0.123 * w),
                (-sign, y),
                (sign, y + 0.123 * w),
                (-sign, y - 0.123 * w),
                (-sign, y + 0.123 * w),
                (sign, y - 0.0615 * w),
                (sign, y + 0.0615 * w),
            ]:
                ow = rails[int(other > 0)][3]
                ox = line(other, oy) - other * t * ow
                used |= paste(
                    sel & ~used & (oy > apex + 0.089 * w) & (oy < cy - 3), ox, oy
                )
            # Finish the inner outline consistently even at source changes.
            layer[sel & (t > 1.085)] = dark * 0.86
            layer[sel & (t > 0.95) & (t < 1.035)] = light * 0.94
            if (sel & zone & ~used).sum() > zone.sum() * 0.02:
                return
        tile = dest[::side][: len(x)]
        layer += grain[..., None] * 0.44
        tile[zone] = np.clip(smooth(layer, 0.67)[zone], 0, 255)
    return dest, m
