"""Align the strip on an adjacent edge with the occluded edge in a rectified lid."""

import numpy as np, cv2 as cv
from scipy.spatial import cKDTree


def reflect(p, target):
    # anti-diagonal of the projected lid, the axis through the front corner
    m = p.warp(np.float32(target)) > 0.05
    if not m.any():
        return
    z = p.gray
    gap = cv.distanceTransform(np.uint8(~m), cv.DIST_L2, 5)
    safe = cv.erode(np.uint8(p.ok), np.ones((7, 7), np.uint8), borderValue=0) > 0
    anchors = cv.erode(np.uint8(safe), np.ones((25, 25), np.uint8), borderValue=0) > 0
    pts = np.argwhere((anchors & (gap > 27) & (gap < 100))[::10, ::10]) * 10
    band = cv.GaussianBlur(z, (0, 0), 1.0) - cv.GaussianBlur(z, (0, 0), 5)
    pad = 22
    radius = 12
    ext = pad + radius
    donor = np.pad(band.T, ext)
    support = np.pad(anchors.T, pad)
    ygrid, xgrid = np.mgrid[-pad : pad + 1, -pad : pad + 1]
    penalty = 0.00035 * (xgrid**2 + ygrid**2)
    pairs = []
    for y, x in pts:
        patch = band[y - radius : y + radius + 1, x - radius : x + radius + 1]
        if patch.std() < 7:
            continue
        tile = donor[y : y + 2 * ext + 1, x : x + 2 * ext + 1]
        val = cv.matchTemplate(tile, patch, cv.TM_CCOEFF_NORMED)
        val[~support[y : y + 2 * pad + 1, x : x + 2 * pad + 1]] = -1
        j, i = np.unravel_index((val - penalty).argmax(), val.shape)
        if val[j, i] > 0.62:
            pairs.append([x, y, i - pad, j - pad, val[j, i]])
    if len(pairs) < 12:
        return
    q = np.float64(pairs)
    # Interpolate robustly at low resolution. Hold out the inner band for scoring.
    gy, gx = np.mgrid[0:1010:10, 0:1010:10]
    xy = np.column_stack([gx.ravel(), gy.ravel()])
    d, idx = cKDTree(q[:, :2]).query(xy, k=min(34, len(q)))
    weights = np.exp(-0.5 * (d / 95) ** 2) * q[idx, 4] ** 6
    shifts = q[idx, 2:4]
    for _ in range(3):
        weights /= np.maximum(1e-8, weights.sum(1, keepdims=True))
        offset = (shifts * weights[:, :, None]).sum(1)
        weights /= np.maximum(1, np.linalg.norm(shifts - offset[:, None], axis=2) / 3)
    fld = cv.resize(
        offset.reshape(*gy.shape, 2).astype("f"),
        (1000, 1000),
        interpolation=cv.INTER_CUBIC,
    )
    yy, xx = np.indices(m.shape, dtype="f")

    def score(f):
        u = yy + f[:, :, 1]
        v = xx + f[:, :, 0]
        ok = (
            (gap > 6)
            & (gap < 18)
            & safe
            & (cv.remap(np.float32(safe), u, v, cv.INTER_LINEAR) > 0.999)
        )
        if ok.sum() < 200:
            return 0
        b = cv.remap(band, u, v, cv.INTER_LINEAR)
        return float(
            np.sum(b[ok] * band[ok])
            / max(1, np.linalg.norm(b[ok]) * np.linalg.norm(band[ok]))
        )

    smooth = cv.GaussianBlur(offset.reshape(*gy.shape, 2).astype("f"), (0, 0), 4.0)
    local = cv.resize(smooth, (1000, 1000), interpolation=cv.INTER_CUBIC)

    def affine():
        pts = np.column_stack([q[:, :2] / 1000, np.ones(len(q))])
        W = q[:, 4] ** 6
        for _ in range(6):
            mat = np.linalg.lstsq(pts * W[:, None], q[:, 2:4] * W[:, None], rcond=None)[
                0
            ]
            W = q[:, 4] ** 6 / np.maximum(
                1.0, np.linalg.norm(pts @ mat - q[:, 2:4], axis=1) / 3
            )
        return np.float32(
            xx[:, :, None] * mat[0] / 1000 + yy[:, :, None] * mat[1] / 1000 + mat[2]
        )

    linear = affine()
    candidates = [local, cv.GaussianBlur(fld[::5, ::5], (0, 0), 3)]
    candidates[1] = cv.resize(candidates[1], (1000, 1000), interpolation=cv.INTER_CUBIC)
    if np.isfinite(linear).all() and abs(linear[m]).max() < 35:
        candidates.extend([linear, (linear + local) * 0.5])
    corr, idx = max((score(val), i) for i, val in enumerate(candidates))
    fld = candidates[idx]
    raw = score(np.zeros_like(fld))
    if raw > corr:
        fld *= 0
    x, y = p.coords(target)
    ix = np.rint(x).astype(int).clip(0, 999)
    iy = np.rint(y).astype(int).clip(0, 999)
    u = y + fld[iy, ix, 1]
    v = x + fld[iy, ix, 0]
    pix, ok = p.sample(u, v)
    return (
        pix,
        ok,
        dict(
            train_points=len(q),
            validation=max(corr, raw),
            initial=raw,
            support=float(ok.mean()),
        ),
    )


def bridge(p, target, pix, ok):
    """Continue short gaps in a reflection along the narrow axis of each gap."""
    failed = target.copy()
    failed[target] = ~ok
    n, labels, stats, _ = cv.connectedComponentsWithStats(np.uint8(failed))
    result = p.a.copy()
    result[target] = pix
    trusted = p.safe.copy()
    trusted[target] = ok
    used = np.zeros_like(target)
    for i, (x, y, w, h, area) in enumerate(stats[1:], 1):
        if area > 0.02 * len(pix) or min(w, h) > min(30, 0.12 * len(pix) ** 0.5):
            continue
        axis = 1 if w < h else 0
        # Sample only reliable pixels from each side of the gap.
        for r in range(y, y + h) if axis else range(x, x + w):
            line = (r, slice(None)) if axis else (slice(None), r)
            idx = np.flatnonzero(labels[line] == i)
            if not idx.size:
                continue
            left, right = idx[0] - 1, idx[-1] + 1
            if (
                left < 0
                or right >= len(trusted[line])
                or not trusted[line][[left, right]].all()
            ):
                continue
            a, b = result[line][[left, right]].astype("f")
            if np.linalg.norm(a - b) > 80:
                continue
            u = ((idx - left) / (right - left))[:, None]
            result[line][idx] = a * (1 - u) + b * u
            used[line][idx] = True
    return result[target], ok | used[target], int(used.sum())
