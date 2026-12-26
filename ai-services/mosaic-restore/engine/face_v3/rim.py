"""Estimate local offsets with only the exposed half of patches crossing the mask."""

import cv2 as cv
import numpy as np
from face_v2.orbit import normalized


def matches(g, donor, valid, dvalid, hole):
    a = normalized(np.float32(g), np.float32(valid), 0.85)
    b = normalized(np.float32(donor), np.float32(dvalid), 0.85)
    w, r = 14, 16
    yy, xx = np.mgrid[-r : r + 1, -r : r + 1]
    penalty = 0.013 * np.hypot(xx, yy)
    for path in cv.findContours(np.uint8(hole), cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE)[
        0
    ]:
        for x, y in path[::7, 0]:
            if min(x, y, g.shape[0] - 1 - y, g.shape[1] - 1 - x) < w + r:
                continue
            zone = np.s_[y - w : y + w + 1, x - w : x + w + 1]
            roi = np.s_[y - w - r : y + w + r + 1, x - w - r : x + w + r + 1]
            m = np.float32(valid[zone])
            t = a[zone] * m
            if m.sum() < 220 or np.sum(t * t) < 60:
                continue

            def corr(u, v):
                return cv.matchTemplate(np.float32(u), np.float32(v), cv.TM_CCORR)

            block = b[roi]
            support = np.float32(dvalid[roi])
            agree = corr(block * support, t) / np.sqrt(
                np.maximum(1, corr(block**2 * support, m) * corr(support, t * t))
            )
            agree[corr(support, m) < 0.92 * m.sum()] = -2
            j, i = np.unravel_index((agree - penalty).argmax(), agree.shape)
            if agree[j, i] > 0.62:
                yield [x, y, i - r, j - r]
