"""Reconstruct an occluded frieze from an intact module of the same plane."""

import cv2 as cv
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.signal import find_peaks
from engine2140.band import sample
from engine2150.symmetry import atlas, xy, require


def rails(gray, valid):
    """Estimate the pencil of horizontal rulings using only intact segments."""
    h, w = gray.shape
    lines = cv.createLineSegmentDetector(0).detect(gray)[0]
    require(lines is not None, "No rails")
    obs = []
    for x, y, u, v in lines[:, 0]:
        length = abs(u - x)
        if length < 0.055 * w or abs(v - y) > 0.55 * h / w * length:
            continue
        t = np.linspace(0.05, 0.95, 20)
        if (
            valid[
                np.rint(y + t * (v - y)).astype(int),
                np.rint(x + t * (u - x)).astype(int),
            ].mean()
            < 0.8
        ):
            continue
        slope = (v - y) / (u - x)
        level = y + slope * (0.5 * w - x)
        if 0.025 * h < level < 1.10 * h:
            obs.append([level, slope, length])
    require(len(obs) >= 3, "Insufficient visible rails")
    levels, slopes, lengths = np.array(obs).T
    # In a rectified panel a residual projective tilt depends on row height.
    candidates = [(0.0, m) for m in slopes] + [(0.0, 0.0)]
    for i, j in zip(*np.where(levels[:, None] - levels[None, :] > 0.22 * h)):
        k = (slopes[i] - slopes[j]) / (levels[i] - levels[j])
        if abs(k * w) < 0.43:
            candidates.append((k, slopes[i] - k * levels[i]))

    def residual(k, b):
        return abs(slopes - (k * levels + b)) * w / h

    def score(p):
        return (lengths * np.exp(-((residual(*p) / 0.042) ** 2))).sum()

    k, b = max(candidates, key=score)
    good = residual(k, b) < 0.06
    require(
        lengths[good].sum() > 0.5 * w and np.ptp(levels[good]) > 0.22 * h,
        "Weak rail perspective",
    )
    require(max(abs(b), abs(b + h * k)) * w < 0.46 * h, "Unstable rail perspective")
    return float(k), float(b), int(good.sum())


def fold(x, start, end):
    """Even extension at the two measured dividers. Never chain predictions."""
    width = end - start
    return end - np.abs((x - start) % (2 * width) - width)


def strip_bounds(gray, valid):
    h, w = gray.shape
    # Keep one broad interval consistently visible over the decorated rows.
    rows = slice(round(0.10 * h), round(0.83 * h))
    usable = valid[rows].mean(axis=0) > 0.94
    changes = np.diff(np.r_[0, usable, 0].astype(int))
    ranges = list(zip(np.flatnonzero(changes == 1), np.flatnonzero(changes == -1)))
    require(ranges, "No full-height support")
    lo, hi = max(ranges, key=lambda p: p[1] - p[0])
    require(hi - lo > 0.13 * w, "Narrow visible strip")
    gx = np.abs(cv.Sobel(gray, cv.CV_32F, 1, 0, scale=0.125))
    gy = np.abs(cv.Sobel(gray, cv.CV_32F, 0, 1, scale=0.125))
    # Prefer dividers crossing the decorative band over a diagonal in a motif.
    strength = gaussian_filter1d(
        np.where(valid & (gx > 1.3 * gy), np.minimum(gx, 30), 0).mean(axis=0), 2
    )
    peaks = find_peaks(strength, distance=max(4, w // 100))[0]
    peaks = peaks[(peaks > lo + 3) & (peaks < hi - 4)]
    require(len(peaks) >= 2 and strength[peaks].max() > 0.65, "No ornamental division")
    peaks = peaks[strength[peaks] > 0.32 * strength[peaks].max()]
    pairs = [
        (int(l), int(r)) for l in peaks for r in peaks if 0.09 * w < r - l < 0.40 * w
    ]
    require(pairs, "Insufficient repeated strip evidence")

    def score(pair):
        l, r = pair
        return float(np.sqrt(strength[l] * strength[r]) * ((r - l) / w) ** 0.5)

    l, r = max(pairs, key=score)
    require(np.std(gray[rows, l:r]) >= 10, "Flat donor strip")
    return l, r


def repeat(s, r, q, target, log):
    M, img, valid = atlas(s, r, q, False)
    h, w = valid.shape
    gray = cv.cvtColor(img, cv.COLOR_BGR2GRAY)
    k, b, n = rails(gray, valid)

    def at(x, v):
        return v + (k * v + b) * (x - 0.5 * w)

    def level(x, y):
        return (y - b * (x - 0.5 * w)) / (1 + k * (x - 0.5 * w))

    Y, X = np.mgrid[:h, :w].astype("f")
    U = at(X, Y).astype("f")
    aligned = cv.remap(gray, X, U, cv.INTER_LINEAR)
    good = cv.remap(np.uint8(valid), X, U, cv.INTER_NEAREST) > 0
    l, u = strip_bounds(aligned, good)
    log.update(rails=n, tilt=[k, b], module=[l, u], method="reflected_strip")
    face = cv.fillConvexPoly(np.zeros(r.shape, "uint8"), np.int32(np.rint(q)), 1) > 0
    safe = cv.distanceTransform(np.uint8(face & ~r), cv.DIST_L2, 5)
    inv = np.linalg.inv(M)
    y, x = np.where(target)
    a, v = xy(M, np.c_[x, y]).T
    row = level(a, v)
    tx = fold(a, l, u)

    def back(x, t):
        return xy(inv, np.c_[x, at(x, t)])

    uv = back(tx, row)
    ok = sample(safe, uv) > 3.6
    # A converging side may end above the desired row in the donor tile.
    # Search on that same ruling only. Never sample beyond the face.
    log["outside_tile"] = int((~ok).sum())
    for step in range(3, round(0.8 * w), 3):
        ii = np.flatnonzero(~ok)
        if not len(ii):
            break
        for sign in (-1, 1):
            t = tx[ii] + sign * step
            pos = back(t, row[ii])
            chosen = (sample(safe, pos) > 3.6) & ~ok[ii] & (t > 2) & (t < w - 3)
            uv[ii[chosen]] = pos[chosen]
            ok[ii[chosen]] = True
    # For thin clipped rail ends, allow at most three rectified rows of drift.
    log["clipped_rail"] = int((~ok).sum())
    for dy in (-1, 1, -2, 2, -3, 3):
        ii = np.flatnonzero(~ok)
        if not len(ii):
            break
        for frac in np.linspace(0.03, 0.97, 48):
            jj = ii[~ok[ii]]
            if not len(jj):
                break
            pos = back(np.full(len(jj), frac * w), row[jj] + dy)
            hit = sample(safe, pos) > 3.6
            uv[jj[hit]] = pos[hit]
            ok[jj[hit]] = True
    vals = np.zeros((len(a), 3), "uint8")
    require(np.all(sample(safe, uv[ok]) > 3.6), "Unsafe strip donor")
    vals[ok] = sample(s, uv[ok], cv.INTER_CUBIC)
    return vals, ok, uv
