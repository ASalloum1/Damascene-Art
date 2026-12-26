"""Fit colour residuals to the visible side of the mask, with screened diffusion."""

import cv2 as cv
import numpy as np
from scipy import sparse
from scipy.sparse.linalg import spsolve
from . import CONFIG


def repair(image, mask, area, depth, pitch):
    width = np.clip(pitch * CONFIG["boundary_fraction"], 5, 17)
    near = area & (depth <= width)
    y, x = np.where(near)
    if not len(y):
        return image
    h, w = near.shape
    z = image.astype("f")
    index = np.full(near.shape, -1, "i")
    index[near] = np.arange(len(x))
    diag = 0.042 + 0.24 * (depth[near] / width) ** 2
    rhs = np.zeros((len(x), 3), "d")
    rows = []
    cols = []
    coeff = []
    for dx, dy in [(0, 1), (0, -1), (1, 0), (-1, 0)]:
        u = x + dx
        v = y + dy
        valid = (u >= 0) & (u < w) & (v >= 0) & (v < h)
        u = np.clip(u, 0, w - 1)
        v = np.clip(v, 0, h - 1)
        ix = index[v, u]
        adj = ix >= 0
        delta = z[v, u] - z[y, x]
        edge = np.linalg.norm(delta, axis=1) / np.sqrt(3)
        conduct = 0.15 + 0.85 * np.exp(-((edge / 38.0) ** 2))
        # Apply a small correction on either side of an authentic high-contrast edge.
        bound = valid & (~mask[v, u])
        diag += conduct * valid * mask[v, u]
        rows.append(np.flatnonzero(adj))
        cols.append(ix[adj])
        coeff.append(-conduct[adj])
        if not bound.any():
            continue
        incoming = z[v, u] - z[np.clip(v + dy, 0, h - 1), np.clip(u + dx, 0, w - 1)]
        outgoing = z[np.clip(y - dy, 0, h - 1), np.clip(x - dx, 0, w - 1)] - z[y, x]
        expected = 0.5 * (incoming + outgoing)
        # Only trust one-sided slopes with matching sign and similar magnitude.
        consistent = (incoming * outgoing > 0) & (abs(incoming - outgoing) < 40)
        slope = np.where(consistent, np.clip(expected, -58, 58), 0)
        jump = delta + slope
        penalty = 0.95 * bound
        diag += penalty
        rhs += penalty[:, None] * np.clip(jump, -105, 105)
    L = sparse.csr_matrix(
        (np.concatenate(coeff), (np.concatenate(rows), np.concatenate(cols))),
        shape=(len(x), len(x)),
    ) + sparse.diags(diag)
    offset = spsolve(L.tocsc(), rhs)
    out = image.copy()
    out[y, x] = np.uint8(np.clip(z[y, x] + offset + 0.5, 0, 255))
    return out
