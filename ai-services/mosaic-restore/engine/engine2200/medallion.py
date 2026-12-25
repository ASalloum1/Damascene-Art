"""Estimate a faceted center from visible local wood in a fourfold artwork.

This is a designed substitute. It is never treated as a measured copy of the
obscured center. No reference or previous output is used as a donor.
"""

import cv2 as cv
import numpy as np
from engine2150.symmetry import atlas, xy, require
from .geometry import supported_frame, evidence, rotate


def petals(uv, n, phase, root, end, breadth):
    """Continuous lozenge coverage in units of frame apothem."""
    theta = np.arctan2(uv[:, 1], uv[:, 0]) - phase
    sector = 2 * np.pi / n
    angle = (theta + sector * 0.5) % sector - sector * 0.5
    radius = np.linalg.norm(uv, axis=1)
    along = radius * np.cos(angle)
    across = np.abs(radius * np.sin(angle))
    d = 1 - abs(2 * along - end - root) / (end - root) - across / breadth
    return np.clip(0.5 + d * breadth / 0.075, 0, 1)


def fit(uv, bgr, angle):
    """Select order, phase and aspect on visible material. Reserve angular
    blocks of observed inlay to reject coincidental matches."""
    g = bgr @ np.float32([0.114, 0.587, 0.299])
    low, high = np.percentile(g, [15, 85])
    require(high - low > 48, "Flat center palette")
    dark = np.median(bgr[g <= low], axis=0)
    light = np.median(bgr[g >= high], axis=0)
    target = np.clip((g - low) / (high - low), 0, 1)
    theta = np.arctan2(uv[:, 1], uv[:, 0])
    hold = (np.floor((theta + np.pi) * 36 / np.pi).astype(int) % 3) == 1
    require(min(hold.sum(), (~hold).sum()) >= 75, "Few visible sectors")
    require(min(target[hold].std(), target[~hold].std()) > 0.18, "No local contrast")

    def score(p, t):
        if p.std() < 0.1:
            return -1.0
        corr = np.mean((p - p.mean()) * (t - t.mean())) / (p.std() * t.std())
        return float(corr - 0.35 * np.mean(abs(t - p)))

    best = None
    for order in (4, 8):
        for phi in np.arange(4) * np.pi / (4 * order) + angle:
            for start in (0.08, 0.22, 0.38):
                for tip in (0.70, 0.88, 1.04, 1.18):
                    for spread in (0.16, 0.24, 0.33):
                        param = order, float(phi), start, tip, spread
                        pred = petals(uv[~hold], *param)
                        quality = score(pred, target[~hold])
                        if best is None or quality > best[0]:
                            best = quality, param
    train, params = best
    check = score(petals(uv[hold], *params), target[hold])
    require(train > 0.24 and check > 0.15, "Weak facet evidence")
    return (
        params,
        dark,
        light,
        dict(
            fit=train,
            held_out=check,
            observed=len(g),
            order=params[0],
            phase=params[1],
            root=params[2],
            tip=params[3],
            breadth=params[4],
            colors=[dark.tolist(), light.tolist()],
        ),
    )


def trace(s, r, q, void, log, details):
    details["method"] = "designed_center"
    details["symmetries"] = evidence(log["validation"])
    require("frame" in log, "Unknown artwork coordinates")
    M = atlas(s, r, q, True)[0]
    F = np.array(log["frame"], dtype=float) @ M
    require(F.shape == (3, 3) and np.isfinite(F).all(), "Invalid artwork coordinates")
    size = (1000, 1000)
    center = 499.5
    photo = cv.warpPerspective(s, F, size)
    # Check every sample against the measured face, excluding the full mask.
    field = cv.fillConvexPoly(np.zeros(r.shape, "uint8"), np.int32(np.rint(q)), 1) > 0
    safe = cv.distanceTransform(np.uint8(field & ~r), cv.DIST_L2, 5)
    valid = cv.warpPerspective(safe, F, size) > 3.6
    lost = cv.warpPerspective(np.float32(void), F, size) > 0.5
    frame = supported_frame(photo, valid, lost)
    details["frame"] = frame
    R = frame["radius"]
    angle = frame["angle"]
    y, x = np.where(valid)
    uv = (np.float32(np.c_[x, y]) - center) / R
    visible = np.max(np.abs(rotate(uv, -angle)), axis=1) < 0.875
    require(visible.sum() >= max(250, 0.055 * 4 * R * R), "Little intact center inlay")
    params, dark, light, meta = fit(
        uv[visible], photo[y[visible], x[visible]].astype("f"), angle
    )
    details["motif"] = meta
    # A thin framing line continues the measured enclosing course. The
    # inner star is a scaled repeat of the motif, not inferred hidden detail.
    yy, xx = np.where(void)
    p = np.float32(np.c_[xx, yy])

    def paint(uv):
        side = np.max(abs(rotate(uv, -angle)), axis=1)
        tone = petals(uv, *params)
        n, phase, root, _, _ = params
        radius = np.linalg.norm(uv, axis=1)
        hub = max(root, 0.22)
        small = petals(uv / hub, n, phase + np.pi / n, 0, 1, 0.29)
        tone = np.where(radius < hub, small, tone)
        tone = np.where(
            side > 0.92, np.clip((0.09 - abs(side - 1)) / 0.045, 0, 1), tone
        )
        return dark + (light - dark) * tone[:, None]

    values = np.zeros((len(p), 3), float)
    for dx in (-1 / 3, 0, 1 / 3):
        for dy in (-1 / 3, 0, 1 / 3):
            values += paint((xy(F, p + [dx, dy]) - center) / R) / 9
    return np.uint8(np.clip(values + 0.5, 0, 255))
