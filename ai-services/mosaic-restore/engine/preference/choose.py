"""Prefer the complete photometric correction. Restore only corroborated damage."""

import json
from pathlib import Path
import cv2 as cv
import numpy as np

cfg = json.loads(Path(__file__).with_name("config.json").read_text())


def choose(a, b, m, fill, hint, report):
    weight = np.zeros_like(m, np.uint8)
    if not fill.any() or np.array_equal(a, b):
        return a.copy(), weight, dict(selected="identical", reason="no_distinct_output")
    x, y, w, h = cv.boundingRect(np.uint8(fill))
    r = int(np.clip(round(max(w, h) * cfg["window_fraction"] / 2), 6, 34))
    pad = 3 * r + 8
    s = np.s_[max(0, y - pad) : y + h + pad, max(0, x - pad) : x + w + pad]
    f = fill[s]
    old = a[s]
    new = b[s]
    # Exclude seams and unknowns from the internal detail test. Border contrast
    # changes are intentional when matching illumination between adjacent surfaces.
    valid = np.float32(cv.erode(np.uint8(f), np.ones((7, 7), np.uint8), borderValue=0))

    def box(t):
        return cv.boxFilter(
            t, cv.CV_32F, (2 * r + 1, 2 * r + 1), borderType=cv.BORDER_CONSTANT
        )

    support = box(valid)

    def mean(t):
        return box(valid * t) / np.maximum(0.001, support)

    def evidence(im):
        g = cv.cvtColor(im, cv.COLOR_BGR2GRAY).astype("f")
        gx = cv.Sobel(g, -1, 1, 0, scale=0.125)
        gy = cv.Sobel(g, -1, 0, 1, scale=0.125)
        fine = mean(abs(g - cv.GaussianBlur(g, (0, 0), 1.2)))
        clipped = mean(np.float32((g <= 3) | (g >= 252)))
        return gx, gy, mean(np.hypot(gx, gy)), fine, clipped

    gx, gy, mag, detail, sat = evidence(old)
    u, v, m2, d2, s2 = evidence(new)
    dense = (support >= cfg["min_support"]) & f
    # Average cosine weighted by the original gradient magnitude. Independent
    # checks distinguish genuine detail loss from uniform changes in exposure.
    aligned = mean((gx * u + gy * v) / np.maximum(1, np.hypot(u, v))) / np.maximum(
        0.01, mag
    )
    drift = (aligned < cfg["orientation_floor"]) & (mag > 4.0)
    loss = (m2 < cfg["gradient_retention"] * mag) & (mag > 2.5)
    texture = (d2 < cfg["detail_retention"] * detail) & (detail > 1.0)
    clip = s2 - sat > cfg["clip_increase"]
    severe = dense & (
        (loss & texture)
        | (drift & (texture | loss | (aligned < 0.58)))
        | (clip & (loss | texture))
    )
    # Require spatially coherent defects. Never switch on a single missing line.
    n, labels, stats, _ = cv.connectedComponentsWithStats(severe.astype("uint8"))
    keep = stats[:, 4] >= max(12, round(r * r * 0.12))
    keep[0] = False
    bad = keep[labels]
    fraction = float(bad.sum() / f.sum())
    diag = dict(
        radius=r,
        damaged_fraction=fraction,
        examined_fraction=float(dense.sum() / f.sum()),
        affected_windows=int(bad.sum()),
        triggers={
            k: int((v & dense).sum())
            for k, v in [
                ("direction", drift),
                ("contrast", loss),
                ("texture", texture),
                ("clipping", clip),
            ]
        },
    )
    if fraction < cfg["min_damage_fraction"]:
        weight[fill] = 255
        return (
            b.copy(),
            weight,
            dict(selected="full", reason="no_confirmed_damage", **diag),
        )
    if fraction >= cfg["global_revert_fraction"]:
        return (
            a.copy(),
            weight,
            dict(selected="previous", reason="widespread_damage", **diag),
        )
    # Continuous recovery near the affected surface. Use one weight for all channels.
    dist = cv.distanceTransform(np.uint8(~bad), cv.DIST_L2, 5)
    t = np.clip((dist - r * 0.25) / max(4, r * 0.92), 0, 1)
    t = np.uint8(np.rint(t * t * (3 - 2 * t) * 255))
    weight[s][f] = t[f]
    out = a.copy()
    out[s][f] = np.uint8(
        np.rint(old[f] + (np.float32(new[f]) - old[f]) * (t[f, None].astype("f") / 255))
    )
    return out, weight, dict(selected="local", reason="localized_damage", **diag)
