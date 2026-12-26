"""Reflect homologous wings about two separately validated local axes."""

import cv2 as cv
import numpy as np
from .geometry import CFG, sample


def fit_axes(photo, known, H, R):
    # Work in symmetry coordinates. Score only pairs of visible original pixels.
    S = 88
    W = 4 * S
    h = 2 * S
    M = np.float64([[S / R, 0, W], [0, S / R, h], [0, 0, 1]]) @ np.linalg.inv(H)
    shape = (2 * W + 1, 2 * h + 1)
    valid = cv.warpPerspective(np.float32(known), M, shape) > 0.99999
    valid = cv.erode(valid.astype("uint8"), np.ones((5, 5), "uint8")) > 0
    im = cv.warpPerspective(cv.cvtColor(photo, cv.COLOR_BGR2GRAY), M, shape).astype("f")
    im = cv.GaussianBlur(im, (0, 0), 1.25)
    im -= cv.GaussianBlur(im, (0, 0), 7)

    def score(a, b, good):
        if good.sum() < 420:
            return -1.0
        x = a[good]
        y = b[good]
        return float(np.mean(x * y) / np.sqrt((np.mean(x * x) + 5) * (np.mean(y * y) + 5)))

    answers = []
    for sign in [-1, 1]:
        grid = np.arange(-round(1.64 * S), round(1.64 * S) + 1, 2)
        dx = np.arange(4, int(1.25 * S), 2)
        t, u = np.meshgrid(grid, dx, indexing="ij")
        fit = (t // 15) % 2 == 0

        def trial(c, tilt):
            x = W + sign * np.rint(c + tilt * t).astype(int)
            a = x - u
            b = x + u
            y = h + t
            ok = valid[y, a] & valid[y, b]
            one = im[y, a]
            two = im[y, b]
            return score(one, two, ok & fit), score(one, two, ok & ~fit)

        best = max((trial(c, 0)[0], c) for c in range(round(1.02 * S), round(1.8 * S)))
        val, c, slope = max(
            (trial(c, s)[0], c, s)
            for c in range(best[1] - 3, best[1] + 4)
            for s in np.arange(-0.055, 0.056, 0.005)
        )
        check = trial(c, slope)[1]
        answers.append(
            dict(axis=float(sign * c * R / S), slope=float(sign * slope), fit=val, check=check)
        )
    return answers


def pair(photo, known, H, uv, axis, extent):
    swap = np.eye(3) if axis == 0 else np.eye(3)[[1, 0, 2]]
    H = H @ swap
    xy = uv if axis == 0 else uv[:, ::-1]
    R = float(max(extent))
    found = fit_axes(photo, known, H, R)
    a, b = found
    if (
        min(min(p["fit"], p["check"]) for p in found) < CFG["min_mirror_score"]
        or abs(a["axis"] + b["axis"]) > 0.12 * R
    ):
        return None, dict(reason="unconfirmed_twin_axes", axes=found)
    middle = (a["axis"] + b["axis"]) * 0.5
    x, y = xy.T
    side = x >= middle
    axes = np.where(side, b["axis"], a["axis"]) + np.where(side, b["slope"], a["slope"]) * y
    donor = np.column_stack([2 * axes - x, y])
    ok = sample(np.float32(known), H, donor) > 0.99999
    # Some inner tips have no visible counterpart. Refuse an unsupported extrapolation.
    if not ok.all():
        return None, dict(reason="hidden_wing", axes=found, valid=float(ok.mean()))
    return sample(photo, H, donor), dict(mode="paired_wings", axes=found, vertical=bool(axis))
