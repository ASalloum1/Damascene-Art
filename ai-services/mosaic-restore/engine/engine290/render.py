"""Reconstruct paired strips or faceted inlays in an eightfold working plane."""

import numpy as np
import cv2 as cv
from .candidates import D, CFG, STEP, radial
from engine200.geometry import require


def tones(img, known):
    b, g, r = cv.split(img.astype("f"))
    y, x = np.ogrid[-D : D + 1, -D : D + 1]
    near = known & (np.hypot(x, y) < 320)

    def tone(z, fallback):
        return np.median(img[z], 0) if z.sum() > 50 else np.float32(fallback)

    dark = tone(near & (r < 61) & (g < 50), [20, 23, 30])
    gold = tone(
        near & (g > 108) & (r > 145) & (r - b > 75) & (g - b > 28), [73, 162, 210]
    )
    cherry = tone(
        known & (r - g > 60) & (g < 83) & (r > 107) & (r - b > 68), [25, 42, 142]
    )
    return dark, gold, cherry


def jewel(x, y, scale, phase, variant, palette):
    dark, gold, red = palette
    t = np.arange(8) * STEP + phase
    a = np.arctan2(y, x) - phase
    k = np.rint(a / STEP).astype(int) % 8
    u, v = radial(x, y, phase)
    # A polygonal insert divided into eight kites. The short diagonals
    # alternate between longitudinal and cross-grain inlay.
    ratio = np.maximum(u, 0.001) / scale
    edge = ratio > 1
    local = np.abs(v) / scale
    light = k % 2 == 0
    if variant == 0:
        light = (local < 0.415 * (1 - ratio)) == (k % 2 == 0)
    elif variant == 1:
        light = (np.abs(v) / scale < 0.414 * (1.0 - ratio)) ^ (ratio < 0.34)
    else:
        light = (ratio < 0.48) ^ (k % 2 == 0)
    value = np.where(light[..., None], gold, red)
    shade = (0.95 + 0.07 * np.cos(2 * t[k]))[..., None]
    return np.where(edge[..., None], dark, value * shade)


def grain(shape):
    rng = np.random.default_rng(CFG["seed"])
    noise = np.zeros(shape, np.float32)
    for sz, amp in [(24, 3), (100, 4), (420, 7)]:
        noise += amp * cv.resize(
            rng.standard_normal((sz, sz * 2)).astype("f"),
            shape[::-1],
            interpolation=cv.INTER_CUBIC,
        )
    return noise[..., None]


def planks(img, known, x, y, fit, sign, variant):
    phase = fit["phase"]
    width = fit["radius"]
    rho = np.hypot(x, y)
    phi = np.arctan2(y, x)
    theta = sign * (phi - phase)
    # Visible handedness determines which of two overlapping rails continues.
    k = (
        sign
        * np.floor(
            (theta + np.arcsin(np.minimum(1, width / np.maximum(rho, 0.1)))) / STEP
        )
    ).astype(int) % 8
    ang = k * STEP + phase
    u = x * np.cos(ang) + y * np.sin(ang)
    v = y * np.cos(ang) - x * np.sin(ang)
    # Reflect the measured cross-section along each plank. The axial sample
    # folds at the donor ends, so the two bright strips retain their spacing.
    q = img.copy()
    src_u = 304 + np.abs((u - 304 + 44) % 88 - 44)
    i = np.float32(D + src_u * np.cos(ang) - v * np.sin(ang))
    j = np.float32(D + src_u * np.sin(ang) + v * np.cos(ang))
    usable = cv.remap(np.uint8(known), i, j, 0) > 0
    patch = cv.remap(q, i, j, cv.INTER_CUBIC).astype("f")
    # Never transfer across masked support. If an arm is obscured, use a
    # supported counterpart at the same transverse and axial coordinates.
    for shift in (4, 2, 6, 1, 7, 3, 5):
        if usable.all():
            break
        d = ang[~usable] + shift * STEP
        a = np.float32(D + src_u[~usable] * np.cos(d) - v[~usable] * np.sin(d))
        b = np.float32(D + src_u[~usable] * np.sin(d) + v[~usable] * np.cos(d))
        idx = np.flatnonzero(~usable)
        pts = np.c_[a, b].reshape(-1, 1, 2)
        parts = np.array_split(pts, len(pts) // 25000 + 1)
        supported = np.concatenate(
            [cv.remap(np.uint8(known), part, None, 0).ravel() > 0 for part in parts]
        )
        patch.reshape(-1, 3)[idx[supported]] = np.concatenate(
            [cv.remap(q, part, None, cv.INTER_CUBIC)[:, 0] for part in parts]
        )[supported]
        usable.ravel()[idx[supported]] = True
    require(usable[(rho < 345) & (rho > width)].all(), "Unverified donor")
    dark, gold, red = tones(img, known)
    h, _ = radial(x, y, phase)
    core = jewel(x, y, width * 0.83, phase, variant, (dark, gold, red))
    return np.where((h < width)[..., None], core + grain(x.shape), patch)


def facets(img, known, x, y, fit, variant):
    x = x - fit["cx"]
    y = y - fit["cy"]
    phase = fit["phase"]
    r = fit["radius"]
    sl = fit["slope"]
    u, v = radial(x, y, phase)
    dark, gold, red = tones(img, known)
    # Continue the inner points using the measured inner slopes.
    wing = (u - r) * sl > abs(v)
    z = (u > r * 1.16) & (u < r * 1.62) & (abs(v) < 0.9 * (u - r) * sl)
    pos = (x.shape[0] - 1) // 2
    roi = np.s_[D - pos : D + pos + 1, D - pos : D + pos + 1]
    z &= known[roi]
    if z.sum() > 100:
        gold = np.median(img[roi][z], 0)
    k = np.rint((np.arctan2(y, x) - phase) / STEP).astype(int) % 8
    tone = np.where(
        wing[..., None], gold * (0.96 + 0.06 * np.cos(2 * k * STEP))[..., None], dark
    )
    center = jewel(x, y, r * 0.875, phase, variant, (dark, gold, red))
    return np.where((u < 0.91 * r)[..., None], center, tone) + grain(x.shape)
