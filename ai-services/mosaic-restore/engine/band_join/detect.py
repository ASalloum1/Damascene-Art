"""Find repeated diamond rails in a rectified annulus, using only observed wood."""

import json
from pathlib import Path
import cv2 as cv
import numpy as np
from center_v4.geometry import sample, project
from center_v4.render import rotate

cfg = json.loads(Path(__file__).with_name("config.json").read_text())


def lattice(q, center, angle):
    u, v = np.moveaxis(q, -1, 0)
    return rotate(np.stack([center + (u + v) * 0.5, (u - v) * 0.5], -1), angle)


def inverse(uv, center, angle):
    x, y = rotate(uv, -angle).T
    return np.stack((x - center + y, x - center - y), -1)


def find_ring(gray, ok, H, angles):
    # Opposite points of a square on a ring meet the neighbouring sector rays.
    c = np.linspace(1.12, 2.48, 341)[:, None, None]
    half = c * np.tan(np.pi / len(angles))
    f = np.linspace(-0.78, 0.78, 55)[None, :, None]
    offsets = np.array([-0.078, 0, 0.078])
    score = []
    for angle in angles:
        for orient in (-1, 1):
            a = (1 + offsets) * half
            b = f * half + offsets * 0
            pts = lattice(
                np.stack(np.broadcast_arrays(a, b), -1)[..., ::orient], c, angle
            )
            val = sample(gray, H, pts).astype(float)
            visible = np.min(sample(ok, H, pts), axis=-1) > 0.999
            score.append(((val[:, :, 1] - val[:, :, [0, 2]].mean(2)) * visible).mean(1))
    score = np.array(score)
    i = int(np.argmax(np.median(score, axis=0)))
    return float(c[i, 0, 0]), float(np.median(score[:, i]))


def trace(gray, ok, H, ang, c, side, dim):
    # Fit the two bright parallel rails independently around their striped core.
    a = c * np.tan(np.pi / cfg["order"])
    r = np.arange(0.35, 1.20, 0.005)[:, None]
    t = np.linspace(-0.85, 0.85, 153)
    uv = lattice(
        a * np.stack(np.broadcast_arrays(side * r, t), axis=-1)[..., ::dim], c, ang
    )
    g = sample(gray, H, uv).astype(float)
    known = sample(ok, H, uv) > 0.999
    profiles = []
    for b, e, expected in [(0.44, 0.73, 0.58), (0.86, 1.14, 1.0)]:
        rr = np.arange(b, e, 0.005)
        slopes = np.linspace(-0.07, 0.07, 29)
        idx = np.rint((rr[:, None, None] + slopes[:, None] * t - 0.35) / 0.005).astype(
            int
        )
        idx = idx.clip(15, len(r) - 16)
        good = (
            known[idx, np.arange(len(t))]
            & known[idx - 13, np.arange(len(t))]
            & known[idx + 13, np.arange(len(t))]
        )
        gain = g[idx, np.arange(len(t))] - 0.5 * (
            g[idx - 13, np.arange(len(t))] + g[idx + 13, np.arange(len(t))]
        )
        mid = abs(t) < (0.49 if b < 0.8 else 0.78)
        use = good & mid
        count = use.sum(2)
        contrast = (gain * use).sum(2) / np.maximum(count, 1)
        strength = (
            contrast * np.minimum(1, count / (mid.sum() * 0.55))
            - np.abs(slopes) * 120
            - 60 * np.abs(rr[:, None] - expected)
        )
        i, j = np.unravel_index(strength.argmax(), strength.shape)
        profiles.append([rr[i], slopes[j], contrast[i, j], float(count[i, j])])
    return np.array(profiles)


def detect(photo, mask, H, angles, info):
    gray = cv.cvtColor(photo, cv.COLOR_BGR2GRAY)
    ok = np.float32(~mask)
    c, score = find_ring(gray, ok, H, angles)
    info.update(center_radius=c, ring_contrast=score)
    if score < cfg["min_rail_contrast"] * 0.55:
        return
    a = c * np.tan(np.pi / len(angles))
    fits = np.array(
        [
            [
                [trace(gray, ok, H, ang, c, side, dim) for side in (-1, 1)]
                for dim in (1, -1)
            ]
            for ang in angles
        ]
    )
    widths = fits[:, :, :, 1, 0] - fits[:, :, :, 0, 0]
    good = (
        (fits[..., 2].min(3) >= cfg["min_rail_contrast"])
        & (fits[..., 3].min(3) >= 12)
        & (widths > 0.30)
        & (widths < 0.5)
    )
    info["raw_rails"] = fits.tolist()
    info["reliable_pairs"] = int(good.sum())
    if good.mean() < cfg["min_sector_fraction"] or not good[:, :, 1].all():
        return
    w = np.median(widths[good])
    # A short outer rail is stabilized by its measured parallel inner rail.
    for i, j in np.argwhere(~good[:, :, 0]):
        A, B = fits[i, j, 0]
        if A[2] < cfg["min_rail_contrast"] or A[3] < 12:
            return
        B[:2] = [A[0] + w, A[1]]
    info["width_fraction"] = float(w)
    return c, a, fits
