"""Recover isolated black tips removed by opening, without growing into shadows."""

import cv2 as cv
import numpy as np
from engine2160.paint import get_mask as extract


def restore_tips(pure, base):
    if not base.any() or base.all():
        return base
    keep = base != 0
    residual = np.uint8(pure & ~keep)
    kernel = np.ones((3, 3), "uint8")
    near = cv.dilate(np.uint8(keep), kernel)
    if not (near & residual).any():
        return base
    _, owners, stats, _ = cv.connectedComponentsWithStats(np.uint8(keep))
    black = np.bincount(owners[pure], minlength=len(stats))
    _, labels, parts, _ = cv.connectedComponentsWithStats(residual)
    out = base.copy()
    # Only small, entirely adjacent residuals with broad support from a
    # single, predominantly pure-black mark. Never propagate iteratively.
    ids = np.unique(labels[near & residual != 0])
    for i in ids:
        x, y, w, h, n = map(int, parts[i])
        if n > 6 or max(w, h) > 4:
            continue
        roi = np.s_[max(y - 1, 0) : y + h + 1, max(x - 1, 0) : x + w + 1]
        pixels = labels[roi] == i
        core = keep[roi] & pure[roi]
        if any(
            np.count_nonzero(core[max(0, j - 1) : j + 2, max(0, k - 1) : k + 2]) < 3
            for j, k in zip(*np.where(pixels))
        ):
            continue
        around = cv.dilate(np.uint8(pixels), kernel) > 0
        adjacent = np.unique(owners[roi][around & keep[roi]])
        if len(adjacent) != 1:
            continue
        k = adjacent[0]
        if black[k] >= 0.95 * stats[k, 4]:
            out[roi][pixels] = 255
    return out


def get_mask(image, *, audit=None):
    base = extract(image, audit=audit)
    return restore_tips(image.max(axis=2) == 0, base)
