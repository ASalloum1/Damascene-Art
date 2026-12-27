"""Estimate local pose and rotational repeat from visible wood only."""

import numpy as np
import cv2 as cv

from .geometry import cfg, project


def grid(r, nb):
    ang = np.arange(nb) * 2 * np.pi / nb
    return np.float32(r[:, None, None] * np.column_stack([np.cos(ang), np.sin(ang)]))


def polar(gray, safe, H, uv):
    xy = cv.perspectiveTransform(uv, H)
    return (
        cv.remap(gray, xy, None, cv.INTER_LINEAR),
        cv.remap(safe, xy, None, cv.INTER_LINEAR) > 0.999,
    )


def corr(x, y, ok):
    if ok.sum() < 60:
        return -1.0
    a = x[ok]
    b = y[ok]
    a = a - a.mean()
    b = b - b.mean()
    return float((a * b).mean() / max(((a * a).mean() * (b * b).mean()) ** 0.5, 1.0))


def estimate(photo, mask, face):
    H = np.array(face["H"])
    raw = photo.copy()
    raw[mask] = 127
    g = cv.cvtColor(raw, cv.COLOR_BGR2GRAY).astype("f")
    size = np.abs(np.linalg.det(H)) ** 0.5
    safe = cv.erode(np.float32(~mask), np.ones((5, 5), np.uint8))

    def matrix(z):
        x, y, a, b, c, d = z
        P = H @ np.array([[1 + a, b, x], [b, 1 - a, y], [c, d, 1]])
        return P / P[2, 2]

    # Quarter-turn is shared by the common eight-, twelve- and sixteen-ray stars.
    # Refine on alternating radii. The adjacent-ray test below uses other samples.
    fit_grid = grid(np.linspace(0.10, 0.51, 60)[::2], 160)
    z = np.zeros(6)
    for blur in [0.014, 0.007, 0.003]:
        sig = max(0.65, size * blur)
        img = cv.GaussianBlur(g, (0, 0), sig)
        good = cv.erode(safe, np.ones([int(np.ceil(sig * 2)) * 2 + 1] * 2, np.uint8))

        def loss(u):
            a, v = polar(img, good, matrix(u), fit_grid)
            return (
                -corr(a, np.roll(a, 40, 1), v & np.roll(v, 40, 1))
                + 0.02 * ((u / 0.06) ** 2).sum()
            )

        if blur > 0.008:
            z = min(
                [
                    np.array([x, y, 0, 0, 0, 0])
                    for x in np.linspace(-0.065, 0.065, 11)
                    for y in np.linspace(-0.065, 0.065, 11)
                ],
                key=loss,
            )
        for radius in [blur * 1.1, blur * 0.55, blur * 0.24, blur * 0.11]:
            for i, rate in enumerate([1, 1, 2.4, 2.4, 4, 4]):
                choices = [
                    z + np.eye(6)[i] * radius * rate * t for t in (0, -1, 1, -2, 2)
                ]
                z = min(
                    (
                        u
                        for u in choices
                        if (abs(u) < [0.08, 0.08, 0.08, 0.08, 0.13, 0.13]).all()
                    ),
                    key=loss,
                )
    P = matrix(z)
    radii = np.linspace(0.10, 0.51, 60)[1::2]
    a, v = polar(
        cv.GaussianBlur(g, (0, 0), max(0.55, 0.003 * size)), safe, P, grid(radii, 480)
    )
    a = a - ((a * v).sum(1) / np.maximum(1, v.sum(1)))[:, None]
    available = np.flatnonzero(v.sum(1) > 480 * 0.50)
    if len(available) < 6:
        return None
    # Use a majority across radial windows so the outer frame cannot
    # dominate when the missing disk hides most of a small rosette.
    windows = []
    for count in (7, 10, 14):
        ids = available[:count]
        values = a[ids]
        visible = v[ids]
        candidate = {}
        for n in cfg["orders"]:
            shift = 480 // n
            candidate[n] = corr(
                values, np.roll(values, shift, 1), visible & np.roll(visible, shift, 1)
            )
        windows.append(candidate)
    scores = {n: float(np.median([w[n] for w in windows])) for n in cfg["orders"]}
    ids = available[:10]
    a = a[ids]
    v = v[ids]
    # A true period also produces high correlation at multiples of that period.
    best = max(scores.values())
    n = max(k for k in scores if scores[k] >= best - 0.115)
    bins = 480 // n
    agree = sum(
        corr(
            a[:, i : i + bins],
            np.roll(a, bins, 1)[:, i : i + bins],
            (v & np.roll(v, bins, 1))[:, i : i + bins],
        )
        > 0.28
        for i in range(0, 480, bins)
    )
    eligible = sum(
        (v & np.roll(v, bins, 1))[:, i : i + bins].mean() > 0.35
        for i in range(0, 480, bins)
    )
    plane = P @ np.diag([1 / size, 1 / size, 1])
    return dict(
        order=n,
        center_xy=P[:2, 2].tolist(),
        plane_px=plane.tolist(),
        scores=scores,
        window_scores=windows,
        sector_votes=agree,
        visible_pairs=int(eligible),
        radial_support=[float(radii[ids[0]] * size), 0.57 * size],
        status=(
            "detected"
            if scores[n] >= cfg["min_ring_correlation"]
            and agree >= max(0.5 * n, cfg["min_supported_rays"] * eligible)
            else "weak"
        ),
    )
