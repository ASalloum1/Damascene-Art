"""Estimate extent of an outer trim, separately from the plane of the inner rosette."""

import cv2 as cv, numpy as np
from .planes import regular, project


def profiles(gray, hidden, B):
    r = np.arange(0.90, 1.391, 0.005)
    v = regular(6)
    pts = np.linspace(v, np.roll(v, -1, axis=0), 181, axis=1)[:, 20:-20, :]
    field = np.float32(r[:, None, None, None] * pts[None])
    xy = cv.perspectiveTransform(field.reshape(len(r), -1, 2), B)

    def sample(f):
        return cv.remap(f, xy, None, cv.INTER_LINEAR).reshape(len(r), 6, -1).transpose(1, 0, 2)

    a = sample(np.float32(gray))
    ok = sample(np.float32(~hidden)) > 0.99999
    tang = np.abs(a[:, :, 2:] - a[:, :, :-2])
    w = ok[:, :, 2:] & ok[:, :, :-2]
    strength = (np.minimum(tang, 65) * w).sum(2) / np.maximum(1, w.sum(2))
    radial = abs(a[:, 2:] - a[:, :-2])
    vis = ok[:, 2:] & ok[:, :-2]
    jump = (np.minimum(radial, 55) * vis).sum(2) / np.maximum(1, vis.sum(2))
    return r, strength, np.pad(jump, ((0, 0), (1, 1))), ok.mean(2)


def trim(gray, hidden, p):
    from .planes import valid

    B, _ = cv.findHomography(regular(6), p)
    r, t, j, v = profiles(gray, hidden, B)
    ends = []
    strength = []
    for a, b, w in zip(t, j, v):
        # A termination requires sustained fine striping followed by a much smoother band.
        cand = []
        for i in np.flatnonzero((r >= 1.075) & (r <= 1.33)):
            inside = np.mean(a[i - 9 : i - 2])
            outside = np.mean(a[i + 2 : i + 7])
            support = np.mean(w[i - 9 : i + 7])
            val = inside - outside + 0.32 * b[i]
            if support > 0.30 and inside > 16 and outside < 0.54 * inside and val > 15:
                cand.append((val, i))
        if not cand:
            ends.append(None)
            strength.append(0.0)
            continue
        quality, i = max(cand)
        ends.append(float(r[i]))
        strength.append(float(quality))
    found = np.array([v for v in ends if v is not None])
    if len(found) < 4 or np.ptp(found) > 0.145:
        return None
    median = np.median(found)
    # Trim back uncertain boundaries rather than extending onto walls or cloth.
    radii = np.array([v - 0.018 if v else median - 0.035 for v in ends])
    edges = regular(6)
    p0 = project(edges * radii[:, None], B)
    p1 = project(np.roll(edges, -1, 0) * radii[:, None], B)
    lines = np.cross(np.c_[p0, np.ones(6)], np.c_[p1, np.ones(6)])
    corners = np.cross(np.roll(lines, 1, 0), lines)
    poly = np.float32(corners[:, :2] / corners[:, 2:])
    if not valid(poly, gray.shape):
        return None
    return poly, dict(
        ends=ends, strength=strength, visible_sides=len(found), median_scale=float(median)
    )
