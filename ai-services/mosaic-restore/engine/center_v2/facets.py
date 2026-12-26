"""Parametric inlaid veneer. Work in rectified units, render at subpixel resolution."""

import numpy as np, cv2 as cv
from .ornament import CFG


def palette(photo, valid, H):
    s = 192
    R = np.array([[s, 0, 320], [0, s, 320], [0, 0, 1.0]]) @ np.linalg.inv(H)
    im = cv.warpPerspective(photo, R, (641, 641))
    known = cv.warpPerspective(np.float32(valid), R, (641, 641)) > 0.99999
    y, x = np.indices(known.shape)
    rad = np.hypot(x - 320, y - 320) / s
    band = known & (rad > 0.89) & (rad < 1.6)
    if band.sum() < CFG["min_visible_palette"]:
        return None
    samples = im[band].astype(float)
    lum = cv.cvtColor(im, cv.COLOR_BGR2GRAY)[band].astype(float)
    levels = np.percentile(lum, [2, 14, 34, 58, 81, 98])
    if np.ptp(levels) < CFG["min_luminance_span"]:
        return None
    colors = []
    for l in levels:
        choose = np.abs(lum - l) < 6
        if choose.sum() < 10:
            choose = np.abs(lum - l) <= np.partition(abs(lum - l), 10)[10]
        colors.append(np.median(samples[choose], axis=0))
    # Pick a warm accent and a straw-coloured veneer from real, distinct materials.
    b, g, r = samples.T
    for criterion, subset in [
        (r - g - 0.35 * (g - b), (lum < levels[2]) & (lum > levels[0])),
        (g - b - 0.35 * (r - g), (lum > levels[3]) & (lum < levels[5])),
    ]:
        if subset.sum() < 50:
            return None
        best = subset & (criterion >= np.percentile(criterion[subset], 87))
        colors.append(np.median(samples[best], axis=0))
    return np.float32(colors)


def atlas(n, angle, fit, scale):
    s = int(np.clip(scale * 4.5, 160, 770))
    mid = round(2.07 * s)
    idx = np.zeros((mid * 2 + 1, mid * 2 + 1), np.uint8)
    A = np.array([[s, 0, mid], [0, s, mid], [0, 0, 1.0]])
    vec = lambda t: np.array([np.cos(t), np.sin(t)])

    def poly(pts, color):
        cv.fillPoly(idx, [np.int32(np.rint(mid + s * np.array(pts)))], int(color))

    h = np.pi / n
    tiny = 2 * h * scale < CFG["small_ray_spacing_px"]

    def star(t, outer, inner, code):
        poly([vec(t + j * h) * (inner if j % 2 else outer) for j in range(2 * n)], code)

    def rosette(t, R, micro):
        # Concentric rhombi share vertices. Omit fine keylines at low pixel density.
        star(t, R, R * 0.79, 0)
        if not micro and R * scale > 17:
            star(t, R * 0.95, R * 0.745, 5)
            star(t, R * 0.90, R * 0.694, 0)
            R *= 0.85
        for j in range(n):
            u = t + 2 * j * h
            p = R * vec(u)
            q = 0.57 * R * vec(u + h)
            v = 0.57 * R * vec(u - h)
            a = 0.34 * R * vec(u)
            poly([p, q, a, v], 7 if j % 2 else 4)
            poly([a, q, 0.34 * R * vec(u + 2 * h), np.zeros(2)], 1 if j % 2 else 6)
            poly([q, p, 0.78 * R * vec(u + h)], 0)
            poly([q, R * vec(u + 2 * h), 0.78 * R * vec(u + h)], 0)
        star(t + h, 0.51 * R, 0.24 * R, 0)
        star(t + h, 0.44 * R, 0.18 * R, 5 if not micro else 7)
        if R * scale > 16:
            star(t, 0.17 * R, 0.115 * R, 6)

    measured = bool(fit and fit["accepted"])
    if measured:
        angle = fit["angle"]
    if tiny:
        idx[:] = 1
        for j in range(n):
            u = angle + 2 * h * j
            # Alternate light and dark tiles without drafting additional subpixel lines.
            for center, rad, ext, spread, color in [
                (u + h, 1.08, 0.255, 1.05, 4 if j % 2 else 7),
                (u, 0.64, 0.20, 1.16, 7 if j % 2 else 5),
            ]:
                poly(
                    [
                        vec(center) * (rad - ext),
                        vec(center - spread * h) * rad,
                        vec(center) * (rad + ext),
                        vec(center + spread * h) * rad,
                    ],
                    color,
                )
        rosette(angle + h, 0.48, True)
        return idx, A, "compact_facets"
    D = fit["center"] if measured else 1.16
    W = fit["radius"] if measured else 0.32
    # Alternating grain and dark wood behind each pair of rays.
    for j in range(n):
        u = angle + 2 * j * h
        poly(
            [np.zeros(2), 2.6 * vec(u), 2.6 * vec(u + h)],
            7 if measured and fit["double"] else 2 if measured else 0,
        )
        poly([np.zeros(2), 2.6 * vec(u + h), 2.6 * vec(u + 2 * h)], 3 if measured else 1)
    tip = min(1.40, (D - W) / (np.cos(h) - np.sin(h))) if measured else 1.14
    valley = (D - W) if measured else 0.64
    if measured and fit["double"]:
        tip = min(1.045, tip)
        valley *= 0.90
    ray = angle + h
    # Broad edges follow the adjacent facets, with narrow ivory dividers.
    outline = np.clip(1.7 / scale, 0.017, 0.031)
    if not measured:
        # Framed chevrons continue the rhythm of the double pinstripes at the outer rim.
        for j in range(n):
            u = angle + 2 * h * j
            for sign in (-1, 1):
                outer = vec(u + sign * 0.46 * h) * 1.30
                side = vec(u + sign * 0.46 * h + np.pi / 2)
                direction = vec(u + sign * 0.46 * h)
                for w, c in [(0.133, 0), (0.103, 7)]:
                    poly(
                        [
                            outer + direction * w,
                            outer + side * w * 0.82,
                            outer - direction * w,
                            outer - side * w * 0.82,
                        ],
                        c,
                    )
            for k, c in [(0.0, 0), (0.032, 5), (0.068, 0), (0.124, 5), (0.157, 0)]:
                a = (1.68 - k) * vec(u - h)
                b = (1.44 - k) * vec(u)
                d = (1.68 - k) * vec(u + h)
                for x, y in [(a, b), (b, d)]:
                    cv.line(
                        idx,
                        tuple(np.rint(mid + x * s).astype(int)),
                        tuple(np.rint(mid + y * s).astype(int)),
                        c,
                        max(2, round(0.04 * s)),
                    )
                    if k == 0.068:
                        for f in np.linspace(0.08, 0.92, 6):
                            cv.circle(
                                idx,
                                tuple(np.rint(mid + (x * f + y * (1 - f)) * s).astype(int)),
                                max(1, round(0.022 * s)),
                                4,
                                -1,
                            )
    single = measured and not fit["double"]
    for k, color in [
        (0, 1 if single else 0),
        (1, 5),
        (2, 1 if single else 0),
        (3, 5),
        (4, 2 if single else 0),
    ]:
        star(ray, tip - k * outline * (tip / valley), valley - k * outline, color)
    for j in range(n):
        u = ray + j * 2 * h
        a = vec(u) * min(1.26, tip - 5.3 * outline * (tip / valley))
        b = vec(u - h) * (valley - 5.3 * outline)
        c = vec(u + h) * (valley - 5.3 * outline)
        d = vec(u) * 0.33
        for sign, l in [(-1, b), (1, c)]:
            poly([a, l, d], (2 if sign < 0 else 3) if measured else (1 if sign < 0 else 0))
        # Tapered mother-of-pearl or gold spears. Leave space for the dark grout.
        end = min(1.04 if single else 0.968, tip - 5.25 * outline * tip / valley)
        midr = min(0.685, valley - 0.065)
        width = np.sin(h) * valley * 0.54
        f = vec(u) * midr
        outer = vec(u) * end
        inner = vec(u) * 0.395
        side = vec(u + np.pi / 2) * width
        poly([outer, f + side, inner, f - side], 1 if single else 0)
        outer -= vec(u) * outline * 1.85
        for sign, color in [(-1, 5), (1, 4 if measured else 5)]:
            poly([outer, f + sign * side * 0.78, inner + vec(u) * 0.035], color)
    if measured:
        for j in range(n):
            u = angle + j * 2 * h
            axis = vec(u)
            side = vec(u + np.pi / 2)
            center = axis * D
            if str(j) in fit.get("offsets", {}):
                dx, dy = fit["offsets"][str(j)]
                center = center + axis * dx + side * dy

            def tile(a, c):
                poly([center + v * a * W for v in (axis, side, -axis, -side)], c)

            if fit["double"]:
                for a, c in [(1.04, 0), (0.93, 5), (0.86, 0), (0.77, 5), (0.69, 0)]:
                    tile(a, c)
                reach = 0.50
            else:
                for a, c in [(1.06, 0), (0.995, 5), (0.92, 1), (0.85, 5), (0.77, 2)]:
                    tile(a, c)
                reach = 0.70
            w = W * reach
            for b in range(4):
                t = u + b * np.pi / 2
                poly(
                    [
                        center + w * vec(t),
                        center + 0.29 * w * (vec(t) + vec(t + np.pi / 2)),
                        center + 0.29 * w * (vec(t) - vec(t + np.pi / 2)),
                    ],
                    7 if b % 2 else 4,
                )
            poly(
                [center + vec(u + h0 * np.pi / 2 + np.pi / 4) * w * 0.41 for h0 in range(4)],
                0 if not fit["double"] else 6,
            )
    else:
        # Light double fillet following the entire polygon. Never sharpen the photograph globally.
        for offset, c in [(0, 5), (0.04, 0), (0.11, 5), (0.16, 0)]:
            for j in range(n):
                u = angle + 2 * h * j
                a = (0.68 + offset) * vec(u)
                b = (1.15 + offset) * vec(u + h)
                c0 = (0.68 + offset) * vec(u + 2 * h)
                for f, g in [(a, b), (b, c0)]:
                    cv.line(
                        idx,
                        tuple(np.rint(mid + f * s).astype(int)),
                        tuple(np.rint(mid + g * s).astype(int)),
                        c,
                        max(1, round(0.028 * s)),
                    )
        for j in range(n):
            u = angle + 2 * h * j
            center = vec(u) * 0.998
            v = vec(u + np.pi / 2)
            for x, y, col in [(0.22, 0.122, 0), (0.18, 0.096, 5), (0.145, 0.065, 7)]:
                poly(
                    [center - x * vec(u), center - v * y, center + x * vec(u), center + v * y], col
                )
    rosette(angle, 0.49 if measured else 0.50, False)
    return idx, A, "fitted_lozenges" if measured else "faceted_star"
