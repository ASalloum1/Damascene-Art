"""Estimate local order and fit the last visible course of the central inlay."""

from pathlib import Path
import cv2 as cv, numpy as np, json

cfg = json.loads(Path(__file__).with_name("config.json").read_text())


def project(H, xy):
    return cv.perspectiveTransform(np.asarray(xy, dtype="f").reshape(-1, 1, 2), H)[:, 0]


def sample(im, H, xy):
    q = project(H, xy)
    return np.concatenate(
        [
            cv.remap(im, b[:, None], None, cv.INTER_LINEAR)[:, 0]
            for b in np.array_split(q, 1 + len(q) // 28000)
        ]
    ).reshape((*xy.shape[:-1], *im.shape[2:]))


def polar(radius, angle):
    return np.stack(
        np.broadcast_arrays(radius * np.cos(angle), radius * np.sin(angle)), axis=-1
    )


def corr(a, b):
    if len(a) < 20 or min(a.std(), b.std()) < 9:
        return 0.0
    return float(np.corrcoef(a, b)[0, 1])


def normalize(mask, H):
    edge = (cv.dilate(mask.astype("uint8"), np.ones((3, 3), "uint8")) > 0) & ~mask
    xy = project(np.linalg.inv(H), np.column_stack(np.where(edge)[::-1]))
    radius = float(np.min(np.linalg.norm(xy, axis=1)))
    return H @ np.diag([radius, radius, 1.0])


def order(photo, valid, H, meta):
    a = 2 * np.pi * np.arange(960) / 960
    r = np.linspace(1.03, 2.4, 94)
    pts = polar(r[:, None], a)
    g = sample(cv.cvtColor(photo, cv.COLOR_BGR2GRAY), H, pts).astype("f")
    good = sample(valid.astype("f"), H, pts) > 0.999
    # High-pass response helps prevent rotationally uniform rings passing as radial motifs.
    g = cv.GaussianBlur(g, (5, 5), 1.0)
    g -= ((g * good).sum(1) / np.maximum(1, good.sum(1)))[:, None]
    scores = {}
    for n in cfg["orders"]:

        def compare(offset):
            m = good & np.roll(good, offset, axis=1)
            if m.sum() < cfg["min_pairs"]:
                return 0.0
            return corr(g[m], np.roll(g, offset, axis=1)[m])

        period = 960 // n
        a1, a2, neg = (
            compare(period),
            compare(2 * period),
            compare(round(0.73 * period)),
        )
        scores[n] = [a1, a2, neg]
    meta["order_scores"] = scores
    n = max(scores, key=lambda j: scores[j][0] + 0.20 * scores[j][1])
    c, u, neg = scores[n]
    if c >= cfg["min_corr"] and c - neg > 0.19 and u > 0.28:
        return n


def triangle_points():
    a, b = polar(1.0, np.array([0, np.pi / 6]))
    mid = (a + b) / 2
    normal = mid / np.linalg.norm(mid)
    h = np.sqrt(3) * np.linalg.norm(b - a) / 4
    d = (a + mid) / 2 - h * normal
    e = (b + mid) / 2 - h * normal
    point = mid - 2 * h * normal
    left = (a + mid) / 2 + h * normal
    right = (b + mid) / 2 + h * normal
    return a, b, mid, d, e, point, left, right


def triangle_fit(photo, valid, H, n):
    if n != 12:
        return
    a, b, m, d, e, f, l, r = triangle_points()
    triangles = np.array(
        [
            [a, m, d],
            [m, b, e],
            [d, e, f],
            [m, l, r],
            [d, m, e],
            [a, l, m],
            [b, m, r],
            [a, d, d * [1, -1]],
        ]
    )
    weights = np.array(
        [
            [1 / 3] * 3,
            [0.6, 0.2, 0.2],
            [0.2, 0.6, 0.2],
            [0.2, 0.2, 0.6],
            [0.42, 0.42, 0.16],
            [0.16, 0.42, 0.42],
            [0.42, 0.16, 0.42],
        ]
    )
    pts = (weights @ triangles).reshape(-1, 2)
    labels = np.repeat(np.arange(len(triangles)) < 4, len(weights))
    phase = np.linspace(0, 2 * np.pi / n, 60, endpoint=False)
    scale = np.linspace(0.94, 1.86, 70)
    rr = np.linalg.norm(pts, axis=1)
    theta = np.arctan2(pts[:, 1], pts[:, 0])
    # Fold visible sectors only. Reserve every third sector as a spatial check.
    rad = np.linspace(0.50, 2.35, 231)
    step = 192
    xy = polar(rad[:, None], 2 * np.pi * np.arange(n * step) / (n * step))
    col = sample(photo, H, xy).reshape(len(rad), n, step, 3).astype("f")
    ok = (sample(valid.astype("f"), H, xy) > 0.999).reshape(len(rad), n, step)

    def evaluate(group):
        weights = ok[:, group].sum(1)
        vals = (col[:, group] * ok[:, group, ..., None]).sum(1) / np.maximum(
            weights[..., None], 1
        )
        lum = vals @ np.array([0.114, 0.587, 0.299])
        y = np.clip(
            np.round((scale[:, None, None] * rr - 0.50) / (rad[1] - rad[0])).astype(
                int
            ),
            0,
            len(rad) - 1,
        )
        x = (
            np.round((theta + phase[:, None]) * n * step / (2 * np.pi)).astype(int)
            % step
        )
        value = lum[y, x]
        w = np.minimum(3, weights[y, x])
        known = (w > 0).sum(-1)
        wt = np.maximum(1, w.sum(-1))
        avg = (value * w).sum(-1) / wt
        target = (labels * w).sum(-1) / wt
        cov = (value * w * labels).sum(-1) / wt - avg * target
        dev = np.sqrt(np.maximum(1, (value**2 * w).sum(-1) / wt - avg**2))
        score = cov / (np.maximum(0.05, np.sqrt(target * (1 - target))) * dev)
        return score, known, dev

    train, known, dev = evaluate(np.arange(n) % 3 != 0)
    # A template needs both material classes and evidence at multiple radial positions.
    train[(known < 35) | (dev < 22)] = -1
    i, j = np.unravel_index(train.argmax(), train.shape)
    test, count, _ = evaluate(np.arange(n) % 3 == 0)
    angle = float(phase[j])
    radius = float(scale[i])
    uv = polar(rr * radius, theta + angle + np.arange(n)[:, None] * 2 * np.pi / n)
    rgb = sample(photo, H, uv)
    good = sample(valid.astype("f"), H, uv) > 0.999
    both = [
        np.median(rgb[good & (labels == v)], axis=0)
        for v in (0, 1)
        if (good & (labels == v)).sum() >= 10
    ]
    if len(both) < 2:
        return
    return dict(
        radius=radius,
        phase=angle,
        train=float(train[i, j]),
        check=float(test[i, j]),
        check_points=int(count[i, j]),
        tones=np.array(both).tolist(),
    )


def frame_fit(photo, valid, H, n):
    # Find a continuous pale inlay bounded by two darker rails. No fixed axis.
    step = 144
    R = np.arange(0.68, 2.1, 0.005)
    xy = polar(R[:, None], 2 * np.pi * np.arange(n * step) / (n * step))
    col = sample(photo, H, xy).reshape(len(R), n, step, 3).astype("f")
    ok = (sample(valid.astype("f"), H, xy) > 0.999).reshape(len(R), n, step)
    t = np.arange(-step // 2 + 5, step // 2, 5)
    angle = t * 2 * np.pi / n / step

    def profile(g):
        w = ok[:, g].sum(1)
        colors = (col[:, g] * ok[:, g, ..., None]).sum(1) / np.maximum(1, w[..., None])
        return (colors @ np.array([0.114, 0.587, 0.299])).astype("f"), w

    def fit(prof):
        lum, w = prof
        best = (-1, None)
        for width in [6, 9, 13, 17]:
            score = lum - 0.5 * (np.roll(lum, width, 0) + np.roll(lum, -width, 0))
            use = (w > 0) & (np.roll(w, width, 0) > 0) & (np.roll(w, -width, 0) > 0)
            use[:width] = False
            use[-width:] = False
            colidx = (np.arange(step)[:, None] + t) % step
            # Search for lines on both sides of each cusp in the corrected plane.
            for slope in np.arange(0.24, 1.32, 0.04):
                den = np.cos(angle) - abs(np.sin(angle)) * slope
                u = np.arange(0.82, 1.31, 0.01)
                idx = np.rint((u[:, None] / den - 0.68) / 0.005).astype(int)
                if den.min() <= 0.4:
                    continue
                idx = idx.clip(0, len(R) - 1)
                K = use[idx[:, None, :], colidx]
                cost = score[idx[:, None, :], colidx] * K
                avg = cost.sum(2) / len(t)
                avg[u / den.min() > 1.55] = -1
                avg[
                    (K.sum(2) < len(t) * 0.49)
                    | (K[:, :, : len(t) // 2].sum(2) < 4)
                    | (K[:, :, len(t) // 2 :].sum(2) < 4)
                ] = -1
                j, i = np.unravel_index(avg.argmax(), avg.shape)
                if avg[j, i] > best[0]:
                    best = (
                        float(avg[j, i]),
                        dict(
                            phase=float(i * 2 * np.pi / n / step),
                            valley=float(u[j]),
                            slope=float(slope),
                            width=width * 0.005,
                        ),
                    )
        return best

    group = np.arange(n) % 3 != 0
    score, desc = fit(profile(group))
    if not desc:
        return
    alpha = desc["phase"]
    u = desc["valley"]
    slope = desc["slope"]
    dw = desc["width"]
    uv = polar(
        (u / (np.cos(angle) - abs(np.sin(angle)) * slope))[:, None]
        + dw * np.array([-1, 0, 1]),
        angle[:, None] + alpha,
    )
    a = np.arange(n) * 2 * np.pi / n
    q = polar(
        np.linalg.norm(uv, axis=-1),
        np.arctan2(uv[..., 1], uv[..., 0]) + a[:, None, None],
    )
    values = sample(photo, H, q).astype(float)
    good = (sample(valid.astype("f"), H, q) > 0.999).all(-1)
    lum = values @ np.array([0.114, 0.587, 0.299])
    residual = lum[:, :, 1] - (lum[:, :, 0] + lum[:, :, 2]) / 2
    checks = good & (~group[:, None])
    desc.update(
        train=score,
        check=float(residual[checks].mean()) if checks.any() else 0.0,
        check_points=int(checks.sum()),
        sector_count=int((good.sum(1) >= 4).sum()),
    )
    if good.sum() < 10:
        return
    desc["tones"] = np.median(values[good], 0).tolist()
    return desc


def accents(photo, valid, H):
    uv = polar(np.linspace(1.05, 2.6, 150)[:, None], np.arange(360) * np.pi / 180)
    a = sample(photo, H, uv)[sample(valid.astype("f"), H, uv) > 0.999].astype("f")
    b, g, r = a.T
    gold = a[(r - b > 68) & (g - b > 42) & (r > 145)]
    red = a[(r - b > 52) & (r - g > 47) & (g < 89)]
    if min(len(gold), len(red)) < 24:
        return
    return [np.median(t, axis=0).tolist() for t in [gold, red]]


def refine_frame(photo, valid, H, n, desc):
    # Measure the axis of the brightest wedges independently of the profile search.
    t = np.arange(192) * 2 * np.pi / (n * 192)
    samplepts = polar(
        np.linspace(1.10, 1.55, 38)[:, None],
        (np.arange(n)[:, None] * 2 * np.pi / n + t).ravel(),
    )
    col = sample(photo, H, samplepts).reshape(-1, n, 192, 3).astype("f")
    good = (sample(valid.astype("f"), H, samplepts) > 0.999).reshape(-1, n, 192)
    pale = good & (col.min(3) > 115) & (np.ptp(col, axis=3) < 53)
    vote = pale.sum((0, 1)) / np.maximum(1, good.sum((0, 1)))
    phasor = (np.exp(1j * n * t) * vote).sum()
    if vote.max() < 0.33 or abs(phasor) < 0.37 * vote.sum():
        return False
    angle = float(np.angle(phasor) / n)
    if abs(np.angle(np.exp(1j * n * (angle - desc["phase"]))) / n) > 0.1:
        return False
    desc.update(
        original_phase=desc["phase"],
        phase=angle,
        inner=min(0.96, desc["valley"] * 0.91),
        pitch=-np.tan(np.pi / n),
        stroke=float(np.clip(desc["width"] * 0.69, 0.021, 0.05)),
        slope=desc["slope"],
        valley=desc["valley"],
    )
    return True
