"""Find a four-arm junction first, then test both possible overpasses."""

import cv2 as cv
import numpy as np
from itertools import combinations


def direction(angle):
    rad = np.deg2rad(angle)
    return np.array([np.cos(rad), np.sin(rad)])


def frame(angles):
    return np.array([direction(a + 90) for a in angles])


def scale_params(info):
    pitch = info["pitch"]
    # Separate near-horizontal tracks from diagonals to account for foreshortening.
    axes = sorted(
        [a % 180 for a, n in info["orientations"] if n >= 7],
        key=lambda a: min(a, 180 - a),
    )[:3]
    axes = [a - 180 if a > 163 else a for a in axes]
    axes.sort()
    width = np.array([p["observed"] for p in info["profiles"]])
    widths = np.array([width[0] if abs(a) < 20 else width[-1] for a in axes])
    return pitch, np.array(axes), widths


def detect(gray, info):
    pitch, axes, widths = scale_params(info)
    if len(axes) != 3:
        return []
    r = round(pitch * 2.85)
    if min(gray.shape) < 2 * r + 1:
        return []
    y, x = np.mgrid[-r : r + 1, -r : r + 1]
    xy = np.dstack((x, y))
    dark = np.clip((186 - np.float32(gray)) / 146, 0, 1)
    k = 2 * round(0.4 * pitch) + 1
    filled = cv.morphologyEx(
        dark, cv.MORPH_CLOSE, cv.getStructuringElement(cv.MORPH_ELLIPSE, (k, k))
    )
    signal = cv.GaussianBlur(0.62 * filled + 0.38 * dark, (0, 0), pitch * 0.13)
    peaks = []
    for pair in combinations(range(3), 2):
        ix = list(pair)
        a = axes[ix]
        w = widths[ix]
        signed = np.abs(xy @ frame(a).T) - w / 2
        model = np.float32(np.min(signed, axis=2) < 0)
        model = cv.GaussianBlur(model, (0, 0), pitch * 0.16)
        score = cv.matchTemplate(signal, model, cv.TM_CCOEFF_NORMED)
        hi = cv.dilate(score, np.ones((r, r), np.uint8))
        for j, i in np.argwhere((score >= hi) & (score > 0.59)):
            peaks.append((float(score[j, i]), i + r, j + r, ix))
    found = []
    for v, x, y, pair in sorted(peaks, reverse=True):
        if any(np.linalg.norm(z["p"] - [x, y]) < pitch * 2.8 for z in found):
            continue
        found.append(
            dict(
                p=np.float64([x, y]),
                pair=pair,
                angles=axes[pair],
                widths=widths[pair],
                score=v,
            )
        )
    return found
