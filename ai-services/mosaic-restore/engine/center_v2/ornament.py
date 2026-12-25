"""Measure geometry on visible sectors. No retrieval or sampling of a hidden face."""

from pathlib import Path
import cv2 as cv
import numpy as np, json

CFG = json.loads(Path(__file__).with_name("settings.json").read_text())


def pattern(x, y, double):
    q = np.abs(x) + np.abs(y)
    z = np.where(q < 1.04, 0, 2)
    if double:
        z = np.select([q < 0.63, q < 0.72, q < 0.8, q < 0.88, q < 0.96], [0, 5, 0, 5, 0], z)
        reach = 0.48
    else:
        z = np.select([q < 0.76, q < 0.84, q < 0.92, q < 1.0], [2, 5, 0, 5], z)
        reach = 0.70
    small = np.minimum(abs(x), abs(y))
    large = np.maximum(abs(x), abs(y))
    z = np.where(large + small * 2.35 < reach, 4, z)
    return np.where(large < reach * 0.29, 1, z)


def folded(photo, valid, H, n, phase):
    # Local Cartesian windows tangent to the predicted outer axes.
    yy, xx = np.indices((161, 201), dtype=np.float32)
    u = xx / 132 + 0.38
    v = (yy - 80) / 132
    a = []
    w = []
    lum = cv.cvtColor(photo, cv.COLOR_BGR2GRAY)
    for t in phase + np.arange(n) * 2 * np.pi / n:
        xy = np.stack([u * np.cos(t) - v * np.sin(t), v * np.cos(t) + u * np.sin(t)], axis=2)
        q = cv.perspectiveTransform(np.float32(xy), H)
        w.append(cv.remap(np.float32(valid), q, None, cv.INTER_LINEAR) > 0.99999)
        a.append(cv.remap(lum, q, None, cv.INTER_LINEAR))
    return np.float32(a) / 255, np.float32(w)


def corr(a, w, templ, base):
    # Masked, zero-mean normalized cross correlation at every translation.
    mul = lambda x, y: cv.matchTemplate(np.float32(x), np.float32(y), cv.TM_CCORR)
    m = np.maximum(0.01, mul(w, base))
    s = mul(a * w, base)
    u = mul(w, templ * base)
    s2 = mul(a * a * w, base)
    u2 = mul(w, templ * templ * base)
    cov = mul(a * w, templ * base) - s * u / m
    return cov / np.sqrt(np.maximum(0.001, (s2 - s * s / m)) * np.maximum(0.001, u2 - u * u / m)), m


def detect(photo, valid, H, n, phase, scale):
    a, w = folded(photo, valid, H, n, phase)
    count = w.sum(0)
    avg = (a * w).sum(0) / np.maximum(count, 1)
    weight = (count >= 2).astype(np.float32)
    best = None
    for radius in range(
        max(19, round(132 * 0.66 * np.sin(np.pi / n))),
        min(66, round(132 * 1.13 * np.sin(np.pi / n))) + 1,
        2,
    ):
        if radius / 132 * scale < CFG["min_half_diagonal_px"]:
            continue
        r = round(radius * 1.06)
        y, x = np.mgrid[-r : r + 1, -r : r + 1] / radius
        base = np.float32(abs(x) + abs(y) < 1.04)
        for double in (True, False):
            t = np.float32([0.12, 0.15, 0.48, 0.65, 0.84, 0.93])[pattern(x, y, double)]
            t = cv.GaussianBlur(t, (5, 5), 0.85)
            c, m = corr(avg, weight, t, base)
            by, bx = np.indices(c.shape)
            dx = (bx + r) / 132 + 0.38
            dy = (by + r - 80) / 132
            good = (
                (m > base.sum() * 0.42)
                & (dx > 0.945)
                & (dx < CFG["max_ornament_radius"])
                & (abs(dy) < CFG["max_phase_fraction"] * np.pi / n)
            )
            c[~good] = -1
            j, i = np.unravel_index(c.argmax(), c.shape)
            if best is None or c[j, i] > best[0]:
                best = (float(c[j, i]), i, j, r, radius, double, t, base)
    if not best:
        return None
    score, i, j, r, sz, double, t, b = best
    fit = []
    offsets = {}
    for sector, (f, known) in enumerate(zip(a, w)):
        k = 5
        roi = np.s_[j - k : j + 2 * r + k + 1, i - k : i + 2 * r + k + 1]
        if i < k or j < k:
            continue
        c, m = corr(f[roi], known[roi], t, b)
        c[m < 0.38 * b.sum()] = -1
        y, x = np.unravel_index(c.argmax(), c.shape)
        if c[y, x] > 0.34:
            fit.append([float(c[y, x]), int(x - k), int(y - k)])
        if c[y, x] > 0.37:
            offsets[str(sector)] = [float((x - k) / 132), float((y - k) / 132)]
    dx = (i + r) / 132 + 0.38
    dy = (j + r - 80) / 132
    return dict(
        ncc=score,
        center=float(np.hypot(dx, dy)),
        angle=float(phase + np.arctan2(dy, dx)),
        radius=sz / 132,
        double=double,
        support=len(fit),
        accepted=score >= CFG["min_template_ncc"] and len(fit) >= CFG["min_agreeing_sectors"],
        shifts=fit,
        offsets=offsets,
    )
