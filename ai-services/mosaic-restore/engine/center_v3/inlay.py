"""Find outline-supported sixfold units or synthesize an eight-point marquetry medallion."""

import cv2 as cv
import numpy as np
from .geometry import CFG, sample, project
from .local_unit import inner_unit
from center_v2.facets import palette
from center_v2.render import sample as integrate
from center_v2.color import balance


def hex_units(photo, known, H, R):
    # A geometric template localizes a six-point star inside a dark hexagonal border.
    S = 34
    half = round(6.7 * S)
    T = np.float64([[S / R, 0, half], [0, S / R, half], [0, 0, 1]]) @ np.linalg.inv(H)
    size = (2 * half + 1,) * 2
    lum = cv.warpPerspective(cv.cvtColor(photo, cv.COLOR_BGR2GRAY), T, size).astype("f")
    valid = cv.warpPerspective(np.float32(known), T, size) > 0.99999
    hits = []
    for rad in range(round(S * 0.56), round(S * 1.17), 2):
        y, x = np.mgrid[-rad : rad + 1, -rad : rad + 1] / rad
        for phase in np.arange(0, np.pi / 3, np.pi / 18):

            def hexrad(phase):
                return (
                    np.hypot(x, y)
                    * np.cos((np.arctan2(y, x) - phase) % (np.pi / 3) - np.pi / 6)
                    / np.cos(np.pi / 6)
                )

            rr = hexrad(phase)
            a = (np.arctan2(y, x) - phase) % (np.pi / 3) - np.pi / 6
            star = np.hypot(x, y) * np.cos(np.pi / 3 - abs(a))
            # The star has six vertices with alternating pearl and dark inlay around it.
            t = np.where(
                rr > 1, 0.68, np.where(rr > 0.73, 0.10, np.where(star < 0.315, 0.32, 0.94))
            )
            t = cv.GaussianBlur(t.astype("f"), (5, 5), 0.9)
            score = cv.matchTemplate(lum, t, cv.TM_CCOEFF_NORMED)
            support = cv.boxFilter(np.float32(valid), -1, t.shape, normalize=True)[
                rad:-rad, rad:-rad
            ]
            score[support < 0.99999] = -1
            keep = (cv.dilate(score, np.ones((13, 13), np.uint8)) == score) & (
                score >= CFG["min_hex_score"]
            )
            for v, u in zip(*np.where(keep)):
                dx, dy = (u + rad - half) * R / S, (v + rad - half) * R / S
                if 1.65 * R < np.hypot(dx, dy) < 6.2 * R:
                    hits.append((float(score[v, u]), dx, dy, rad * R / S, float(phase)))
    peaks = []
    for score, x, y, r, t in sorted(hits, reverse=True):
        if all(np.hypot(x - a[1], y - a[2]) > 1.3 * r for a in peaks):
            peaks.append([float(v) for v in (score, x, y, r, t)])
    return peaks


def hexagon(photo, known, H, uv, mid, inner, r):
    hits = hex_units(photo, known, H, inner)
    if len(hits) < CFG["min_hex_units"]:
        return None, dict(reason="too_few_hexagons", hits=hits[:6])
    best = hits[0]
    _, x, y, radius, phase = best
    same = [
        h for h in hits if 0.8 < h[3] / radius < 1.22 and abs(np.sin(3 * (phase - h[4]))) < 0.54
    ]
    if len(same) < CFG["min_hex_units"]:
        return None, dict(reason="inconsistent_units", hits=hits[:6])
    near = inner_unit(photo, known, H, inner)
    v = uv - mid
    target = inner * 0.94
    if near:
        x, y = near["xy"]
        radius = near["radius"]
        rho = np.linalg.norm(v, axis=1)
    else:
        ang = np.arctan2(v[:, 1], v[:, 0]) - phase
        rho = np.linalg.norm(v, axis=1) * np.cos(ang % (np.pi / 3) - np.pi / 6) / np.cos(np.pi / 6)
    xy = v * (radius / target) + [x, y]
    ok = sample(np.float32(known), H, xy) > 0.99999
    used = rho < target * 1.035
    opposite = used & ~ok
    if near:
        xy[opposite] = 2 * np.array([x, y]) - xy[opposite]
        ok = sample(np.float32(known), H, xy) > 0.99999
    if not ok[used].all():
        return None, dict(reason="incomplete_hex")
    # Estimate pearl colour and softly varying shading from the visible surround of the donor.
    yp, xp = np.mgrid[-42:43, -42:43] / 29
    q = np.column_stack([xp.ravel(), yp.ravel()]) * radius
    patch = sample(photo, H, q + [x, y])
    valid = sample(np.float32(known), H, q + [x, y]) > 0.99999
    lum = cv.cvtColor(patch[:, None], cv.COLOR_BGR2GRAY)[:, 0]
    bg = valid & (np.linalg.norm(q, axis=1) > radius) & (lum >= np.percentile(lum[valid], 61))
    if bg.sum() < 75:
        return None, dict(reason="missing_bed")
    bed = np.median(patch[bg], axis=0)
    rng = np.random.default_rng(CFG["seed"])
    grain = rng.normal(size=(64, 64)).astype("f")
    grain = cv.GaussianBlur(grain, (7, 7), 1.25)
    grain = cv.remap(
        grain,
        np.float32((v / inner * 18 + 32))[:, None],
        None,
        cv.INTER_LINEAR,
        borderMode=cv.BORDER_REFLECT,
    )[:, 0]
    mix = np.clip((target * 1.035 - rho) / 1.4, 0, 1)
    fill = sample(photo, H, xy) * mix[:, None] + (bed + grain[:, None] * 20) * (1 - mix[:, None])
    return np.uint8(np.clip(fill + 0.5, 0, 255)), dict(
        mode="hexagonal_inlay",
        matches=same[:6],
        near=near,
        opposite_pixels=int(opposite.sum()),
        target_radius=target,
        bed_bgr=bed.tolist(),
    )


def marquetry(photo, known, H, uv, mid, inner, r):
    # A pair of interlocking squares with a segmented veneer border on a fourfold panel.
    P = H @ np.array([[r, 0, mid[0]], [0, r, mid[1]], [0, 0, 1.0]])
    tones = palette(photo, known, P)
    if tones is None:
        return None, dict(reason="palette_unavailable")
    if np.ptp(tones[:6].mean(1)) < CFG["min_tone_span"]:
        return None, dict(reason="flat_palette")
    scale = int(np.clip(r * 5, 220, 820))
    c = round(scale * 1.35)
    A = np.array([[scale, 0, c], [0, scale, c], [0, 0, 1.0]])
    ids = np.full((2 * c + 1, 2 * c + 1), 2, np.uint8)

    def poly(pts, tone):
        cv.fillPoly(ids, [np.int32(np.rint(np.array(pts) * scale + c))], tone)

    def V(t):
        return np.array([np.cos(t), np.sin(t)])

    pi = np.pi

    def octagon(rad, tone):
        poly([rad * V(j * pi / 4 + pi / 8) for j in range(8)], tone)

    def star(rad, inside, tone, offset=0):
        poly([(inside if j % 2 else rad) * V(j * pi / 8 + offset) for j in range(16)], tone)

    for rad, code in [(1.063, 1), (1.028, 4), (0.995, 1), (0.900, 5), (0.874, 0)]:
        octagon(rad, code)
    for j in range(8):
        t = j * pi / 4
        e = V(t)
        p = V(t + pi / 2)
        for k in range(-3, 4):
            q = e * 0.878 + p * (k * 0.103)
            poly([q + 0.051 * p, q + 0.042 * e, q - 0.051 * p, q - 0.042 * e], 5 if k % 2 else 3)
        for sign, tone in [(-1, 3), (1, 2)]:
            poly([0.854 * V(t + sign * pi / 8), 0.74 * e, 0.46 * V(t + sign * pi / 8)], tone)
    for tip, val, code in [
        (0.864, 0.502, 0),
        (0.815, 0.476, 5),
        (0.762, 0.444, 0),
        (0.712, 0.407, 4),
        (0.655, 0.38, 0),
    ]:
        star(tip, val, code)
    for j in range(8):
        angle = j * pi / 4
        u = V(angle)
        v = V(angle + pi / 2)
        for s, col in [(-1, 5), (1, 7)]:
            poly([u * 0.60, u * 0.372 + v * 0.108 * s, u * 0.205], col)
        axis = V(angle + pi / 8)
        tang = V(angle + 5 * pi / 8)
        m = 0.647 * axis
        for a, b, col in [(0.169, 0.117, 0), (0.13, 0.082, 5), (0.086, 0.045, 1)]:
            poly([m + a * axis, m + b * tang, m - a * axis, m - b * tang], col)
    star(0.325, 0.234, 0, pi / 8)
    star(0.284, 0.20, 5, pi / 8)
    star(0.245, 0.168, 0, pi / 8)
    for j in range(8):
        a = j * pi / 4 + pi / 8
        poly(
            [0.22 * V(a), 0.13 * V(a + pi / 8), np.zeros(2), 0.13 * V(a - pi / 8)],
            4 if j % 2 else 6,
        )
    star(0.099, 0.051, 5)
    rng = np.random.default_rng(CFG["seed"])
    grain = np.zeros_like(ids, dtype="f")
    for amp, bins in [(5, 1.3), (4, 0.32), (3, 0.12)]:
        count = int(max(10, r * 2 * bins))
        grain += amp * cv.resize(
            rng.standard_normal((count, max(6, count // 3)), dtype="f"),
            ids.shape,
            interpolation=cv.INTER_CUBIC,
        )
    paint = np.uint8(np.clip(tones[ids] + grain[:, :, None], 0, 255))
    xy = project(H, uv)
    colors = np.vstack(
        [
            integrate(paint, A @ np.linalg.inv(P), b, r)
            for b in np.array_split(xy, 1 + len(xy) // 24000)
        ]
    )
    colors, adj = balance(
        colors, photo, known, P, dict(min_visible_palette=175, color_strength=0.6)
    )
    return np.uint8(np.clip(colors + 0.5, 0, 255)), dict(
        mode="eight_point_medallion", palette_bgr=tones.tolist(), tone_fit=adj
    )
