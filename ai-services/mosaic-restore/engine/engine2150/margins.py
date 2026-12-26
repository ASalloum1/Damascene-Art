"""Conservatively recover antialias pixels around painted black components."""

import cv2 as cv
import numpy as np


def ink(a, core, initial):
    dist = cv.distanceTransform(np.uint8(~core), 2, 5)
    y, x = np.where((dist <= 2.1) & ~initial)
    if not len(x):
        return initial
    g = cv.cvtColor(a, cv.COLOR_BGR2GRAY).astype("f")
    u = cv.Sobel(dist, cv.CV_32F, 1, 0)[y, x]
    v = cv.Sobel(dist, cv.CV_32F, 0, 1)[y, x]
    norm = np.maximum(0.01, np.hypot(u, v))

    def outer(t):
        j = np.rint(y + t * v / norm).astype(int).clip(0, g.shape[0] - 1)
        i = np.rint(x + t * u / norm).astype(int).clip(0, g.shape[1] - 1)
        return g[j, i]

    outside = np.minimum(outer(1.6), outer(2.6))
    use = g[y, x] + 3 < (outside + 3) * np.where(dist[y, x] < 1.5, 0.87, 0.56)
    r = initial.copy()
    r[y[use], x[use]] = True
    return r
