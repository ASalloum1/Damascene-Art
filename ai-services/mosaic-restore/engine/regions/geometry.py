"""Oriented measurements in a rectified panel. Pixels from holes are never evidence."""

from pathlib import Path
import cv2 as cv
import numpy as np
from scipy.signal import find_peaks


def panel(im, mask, report, vertical):
    w, h = report["rectified_size"]
    A = np.float64(report["image_to_face"])
    if vertical:
        A = np.array([[0, 1, 0], [-1, 0, w - 1], [0, 0, 1.0]]) @ A
        w, h = h, w
    # Retain a short overhang so a clipped trim can be verified on both sides.
    margin = int(0.12 * h)
    A[1] += margin * A[2]
    sz = (w, h + 2 * margin)
    g = cv.cvtColor(im, cv.COLOR_BGR2GRAY)
    g[mask] = 127
    warp = lambda x: cv.warpPerspective(x, A, sz)
    v = warp(np.float32(~mask)) > 0.99999
    seen = cv.erode(np.uint8(v), np.ones((9, 9), np.uint8), borderValue=0) > 0
    return A, warp(g), seen, warp(np.uint8(mask) * 255) > 0


def horizontal(g, v):
    # Estimate residual roll by the concentration of long signed luminance transitions.
    scale = min(1.0, 900 / g.shape[1])
    im = cv.resize(g, None, fx=scale, fy=scale, interpolation=cv.INTER_AREA)
    seen = (
        cv.resize(np.float32(v), im.shape[::-1], interpolation=cv.INTER_AREA) > 0.9999
    )
    d = cv.Sobel(cv.GaussianBlur(np.float32(im), (0, 0), 0.9), -1, 0, 1, scale=0.125)
    h, w = d.shape
    yy, xx = np.mgrid[:h, :w:3].astype("f")
    src = np.clip(d, -48, 48) * seen
    choices = []
    for slope in np.arange(-0.055, 0.0551, 0.0025):
        val = cv.remap(
            src, xx, yy + (xx - w * 0.5) * slope, None, cv.INTER_LINEAR
        ).mean(1)
        choices.append((np.sum(abs(val) ** 4), float(slope)))
    return max(choices)[1]


def straight(im, m, r, vert=False):
    A, g, v, lost = panel(im, m, r, vert)
    slope = horizontal(g, v)
    A[1] -= slope * (A[0] - 0.5 * g.shape[1] * A[2])

    def warp(x):
        return cv.warpPerspective(x, A, g.shape[::-1])

    gray = cv.cvtColor(im, cv.COLOR_BGR2GRAY)
    gray[m] = 127
    g = warp(gray)
    v = (
        cv.erode(
            np.uint8(warp(np.float32(~m)) > 0.99999),
            np.ones((9, 9), np.uint8),
            borderValue=0,
        )
        > 0
    )
    hole = warp(np.uint8(m) * 255) > 0
    d = cv.Sobel(cv.GaussianBlur(np.float32(g), (0, 0), 1.25), -1, 0, 1, scale=0.125)
    den = np.maximum(v.sum(1), 0.42 * g.shape[1])
    strength = np.abs((np.clip(d, -42, 42) * v).sum(1) / den)
    coherence = abs((np.sign(d) * (abs(d) > 7) * v).sum(1)) / den
    peaks = find_peaks(strength, distance=4, height=5.5)[0]
    peaks = peaks[coherence[peaks] > 0.19]
    return A, g, v, hole, peaks, strength, coherence
