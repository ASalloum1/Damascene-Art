"""Estimate local tone and chroma on corresponding visible wood, in Lab."""

from .register import cfg, erode
from material.evidence import lab
from scipy.spatial import cKDTree
import cv2 as cv, numpy as np


def soft(x):
    return np.clip(x, 0.0, 1.0)


def wood(z):
    l, a, b = cv.split(z)
    return (
        soft((np.hypot(a, b) - 7) / 10)
        * soft((b - 2) / 8)
        * soft((l - 6) / 12)
        * soft((94 - l) / 14)
    )


def predict(points, values, query):
    tree = cKDTree(points)
    result = []
    for part in np.array_split(query, 1 + len(query) // 3500):
        d, j = tree.query(part, k=min(68, len(values)))
        weight = np.exp(-0.5 * d * d)
        v = values[j]

        def estimate(w):
            return (v * w[..., None]).sum(1) / np.maximum(
                0.001, w.sum(1, keepdims=True)
            )

        u = estimate(weight)
        robust = weight / (
            1 + np.sum(((v - u[:, None]) / np.array([10, 7, 7])) ** 2, axis=2)
        )
        result.append(estimate(robust) * soft(robust.sum(1, keepdims=True) / 5))
    return np.float32(np.vstack(result))


def bgr(a):
    return np.uint8(
        np.clip(cv.cvtColor(a.astype("f"), cv.COLOR_LAB2BGR) * 255 + 0.5, 0, 255)
    )


def adjust(obs, donor, known, valid, dist, mag, area):
    z = lab(donor)
    ref = lab(obs)
    a = lab(cv.GaussianBlur(donor, (5, 5), 1))
    b = lab(cv.GaussianBlur(obs, (5, 5), 1))
    pick = erode(known & valid, 3) & (dist > 6) & (dist < cfg["support_depth"] * mag)
    for img in (obs, donor):
        g = cv.cvtColor(img, cv.COLOR_BGR2GRAY)
        se = np.ones((5, 5), "uint8")
        pick &= (cv.dilate(g, se) - cv.erode(g, se)) < 46
    # Avoid learning from inconsistent material pairs at the edges of an inlay.
    pick &= (abs(a[:, :, 0] - b[:, :, 0]) < 35) & (
        np.linalg.norm(a[:, :, 1:] - b[:, :, 1:], axis=-1) < 24
    )
    y, x = np.where(pick)
    diag = dict(pairs=len(y), accepted=False)
    if len(y) < 300:
        return donor, diag
    idx = np.arange(0, len(y), max(1, len(y) // 12000))
    y, x = y[idx], x[idx]
    held = ((x // 31 + 3 * (y // 31)) % 5) == 0
    if min(held.sum(), (~held).sum()) < 50:
        return donor, diag

    def features(y, x, v):
        return np.column_stack(
            (x / (120 * mag), y / (120 * mag), v / np.array([19.0, 10.0, 13.0]))
        )

    anchor = features(y, x, a[y, x])
    delta = b[y, x] - a[y, x]
    off = predict(anchor[~held], delta[~held], anchor[held])

    def quality(err):
        return float(np.mean(np.minimum(28, np.linalg.norm(err, axis=1))))

    prev = quality(delta[held])
    after = quality(delta[held] - 0.86 * off)
    diag.update(holdout=int(held.sum()), before=prev, after=after)
    if after > prev - cfg["min_color_gain"]:
        return donor, diag
    diag["accepted"] = True
    y, x = np.where(area)
    change = np.zeros_like(z)
    change[y, x] = predict(anchor, delta, features(y, x, a[y, x]))
    # Retain grain and bright shell highlights. Dark grooves receive only a limited illumination correction.
    c = wood(a)
    light = soft((98 - a[:, :, 0]) / 17)
    change *= ((0.36 + 0.64 * c) * light * cfg["wood_gain"])[:, :, None]
    limits = np.float32([cfg["max_lightness"], cfg["max_tint"], cfg["max_tint"]])
    change = np.clip(change, -limits, limits)
    change = (
        cv.GaussianBlur(change, (0, 0), 1.2)
        / np.maximum(0.04, cv.GaussianBlur(np.float32(area), (0, 0), 1.2))[:, :, None]
    )
    # Near the seam use the local residual only when wood of similar tone is visible across it.
    diff = b - a
    ok = (
        known
        & valid
        & (dist > 1)
        & (dist < 30 * mag)
        & (np.max(abs(diff), 2) < 30)
        & (wood(a) > 0.28)
        & (wood(b) > 0.26)
    )
    sig = 15 * mag
    mass = cv.GaussianBlur(np.float32(ok), (0, 0), sig)
    near = cv.GaussianBlur(diff * ok[:, :, None], (0, 0), sig) / np.maximum(
        0.001, mass[:, :, None]
    )
    wt = 0.73 * soft(mass / 0.085) * c
    change = (
        change * (1 - wt[:, :, None]) + np.clip(near, -limits, limits) * wt[:, :, None]
    )
    out = donor.copy()
    out[area] = bgr(z + change)[area]
    diag.update(
        wood_pixels=int((area & (c > 0.5)).sum()),
        mean_bias=float(np.abs(change[area]).mean()),
    )
    return out, diag
