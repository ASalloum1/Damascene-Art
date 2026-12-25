"""Find the rhythmic bright inlays of a dark braid, and measure its cross sections."""

import numpy as np
import cv2 as cv
from scipy.spatial import cKDTree


def chains(g, valid, scale=None):
    if scale is None:
        scale = np.clip(max(g.shape) / 1450.0, 0.5, 1.8)
    n, lab, stat, c = cv.connectedComponentsWithStats(np.uint8((g > 139) & valid))
    x, y, u, v, area = stat.T
    ok = (
        (area >= 12 * scale**2)
        & (area < 146 * scale**2)
        & (u < 16 * scale)
        & (v < 16 * scale)
        & (u >= 3 * scale)
        & (v >= 3 * scale)
        & (np.maximum(u, v) < 2.1 * np.minimum(u, v))
    )
    xy = c[ok]
    if len(xy) < 5:
        return
    d, i = cKDTree(xy).query(xy, k=3)
    stable = (
        (d[:, 1] > 8 * scale)
        & (d[:, 2] < 25 * scale)
        & (d[:, 2] < d[:, 1] * 1.3)
        & (np.linalg.norm(xy[i[:, 1]] + xy[i[:, 2]] - 2 * xy, axis=1) < 4 * scale)
    )
    if stable.sum() < 5:
        return
    centers = xy[stable]
    line = xy[i[stable, 2]] - xy[i[stable, 1]]
    length = np.linalg.norm(line, axis=1)
    dirs = line / length[:, None]
    return centers, dirs, length / 2


def angles(dirs):
    a = np.arctan2(dirs[:, 1], dirs[:, 0]) % np.pi
    votes = []
    while len(a):
        dist = abs(np.sin(a[:, None] - a))
        q = a[(dist < 0.17).sum(1).argmax()]
        near = abs(np.sin(a - q)) < 0.17
        votes.append([round(float(np.rad2deg(q)), 2), int(near.sum())])
        a = a[abs(np.sin(a - q)) > 0.49]
    return votes


def sections(g, pts, dirs, pitch):
    norm = np.c_[-dirs[:, 1], dirs[:, 0]]
    t = np.arange(-2, 2.01, 0.025)
    q = pts[:, None] + norm[:, None] * t[None, :, None] * pitch
    f = cv.remap(np.float32(g), np.float32(q), None, cv.INTER_LINEAR)

    def side(x):
        # Enter a dark rail, then find its outer half-contrast crossing.
        lo = x[:, int(0.20 / 0.025) : int(0.61 / 0.025)].min(1)
        high = x[:, int(0.65 / 0.025) :].max(1)
        hits = x > ((lo + high) / 2)[:, None]
        hits[:, :17] = False
        j = hits.argmax(1)
        y = np.arange(len(j))
        k = (x[y, j] - (lo + high) / 2) / np.maximum(1, x[y, j] - x[y, j - 1])
        edge = (j - k) * 0.025 * pitch
        valid = (j > 17) & (j < 66) & (lo < 86) & (high > 155)
        sharp = (x[y, np.minimum(j + 3, 80)] - x[y, np.maximum(0, j - 4)]) / np.maximum(
            1, high - lo
        )
        return edge, valid, sharp

    a, u, r = side(f[:, 80:])
    b, v, s = side(f[:, 80::-1])
    ok = u & v
    return a + b, ok, (r + s) / 2
