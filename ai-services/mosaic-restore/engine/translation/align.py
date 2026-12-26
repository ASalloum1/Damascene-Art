"""Refine each shift using visible patches, reserving a separate strip for testing."""

import cv2 as cv, numpy as np
from .detect import cfg


def normcorr(x, y):
    if len(x) < 20:
        return 0.0
    a, b = x.astype("f"), y.astype("f")
    a -= a.mean()
    b -= b.mean()
    return float((a * b).mean() / max(1.0, a.std() * b.std()))


def refine(gray, valid, zone, dist, spacing, delta, target, meta):
    r = int(np.clip(0.16 * spacing, 7, 23))
    step = max(6, int(0.12 * spacing))
    hold = int(np.clip(0.09 * spacing, 5, 14))
    # Neither the target nor its paired source patch may intersect the hole.
    safe = cv.erode(
        valid.astype("uint8"),
        np.ones((2 * r + 3, 2 * r + 3), "uint8"),
        borderType=cv.BORDER_CONSTANT,
        borderValue=0,
    )
    y, x = np.mgrid[r : gray.shape[0] - r : step, r : gray.shape[1] - r : step]
    keep = (
        (safe[y, x] > 0)
        & (dist[y, x] > r * 1.45 + hold)
        & (dist[y, x] < spacing * 1.28)
    )
    p = np.float32(np.c_[x[keep], y[keep]])
    if len(p) < cfg["min_samples"]:
        return
    if len(p) > 6000:
        p = p[np.linspace(0, len(p) - 1, 6000, dtype=int)]
    q = p + np.float32(delta)
    keep = cv.remap(safe, q[:, None], None, cv.INTER_NEAREST)[:, 0] > 0
    p, q = p[keep], q[keep]
    if len(p) < cfg["min_samples"]:
        return
    win = (2 * r + 1, 2 * r + 1)
    # No coarse levels: explicitly start at the spectral peak.
    q, st, _ = cv.calcOpticalFlowPyrLK(
        gray, gray, p, q, winSize=win, maxLevel=0, flags=cv.OPTFLOW_USE_INITIAL_FLOW
    )
    keep = (
        (st[:, 0] > 0)
        & (np.linalg.norm(q - p - delta, axis=1) < max(4, 0.085 * spacing))
        & (cv.remap(safe, q[:, None], None, cv.INTER_NEAREST)[:, 0] > 0)
    )
    p, q = p[keep], q[keep]

    def good(a, b):
        u = cv.getRectSubPix(gray, win, tuple(a))
        v = cv.getRectSubPix(gray, win, tuple(b))
        if min(u.std(), v.std()) < 18:
            return False
        # Reject straight rails with no texture across the second direction.
        grad = np.stack(np.gradient(u.astype("f")), axis=-1).reshape(-1, 2)
        return (
            np.linalg.eigvalsh(grad.T @ grad)[0] > 0.045 * np.sum(grad**2)
            and normcorr(u, v) > cfg["min_patch_corr"]
        )

    ids = [i for i in range(len(p)) if good(p[i], q[i])]
    meta["patches"] = len(ids)
    if len(ids) < cfg["min_samples"]:
        return
    p, q = p[ids], q[ids]
    residual = q - p - delta
    center = np.median(residual, axis=0)
    reliable = np.linalg.norm(residual - center, axis=1) < max(0.055 * spacing, 3)
    p, residual = p[reliable], residual[reliable]
    if (
        len(p) < cfg["min_samples"]
        or np.linalg.eigvalsh(np.cov(p.T))[0] < (0.25 * spacing) ** 2
    ):
        return
    # Smooth bounded correction from nearby visible repeats on a coarse grid.
    y0, x0 = target[0].start, target[1].start
    h, w = zone[target].shape
    gridy, gridx = np.mgrid[:h:12, :w:12]
    dx, dy = gridx[..., None] + x0, gridy[..., None] + y0
    field = np.empty((*gridx.shape, 2), "f")
    for start in range(0, len(dx), 8):
        rows = slice(start, start + 8)
        weights = np.exp(
            -((dx[rows] - p[:, 0]) ** 2 + (dy[rows] - p[:, 1]) ** 2)
            / (2 * (0.55 * spacing) ** 2)
        )
        field[rows] = (weights @ residual + center * 0.08) / (
            weights.sum(2, keepdims=True) + 0.08
        )
    yy, xx = np.mgrid[:h, :w].astype("f")
    field = cv.remap(
        field.astype("f"),
        xx / 12,
        yy / 12,
        cv.INTER_LINEAR,
        borderMode=cv.BORDER_REPLICATE,
    )
    field += np.stack([xx + x0, yy + y0], axis=2) + delta
    meta["median_shift"] = (center + delta).round(3).tolist()
    return field


def register_edge(photo, allowed, field, rgb, ok, ref, visible, z, spacing, sub):
    """After accepting a period, register only the seam to patches on the observed side."""
    radius = int(np.clip(0.175 * spacing, 10, 26))
    search = int(np.clip(0.073 * spacing, 3, 10))
    # Compare local windows with the known part of the target only.
    ref = cv.cvtColor(ref, cv.COLOR_BGR2GRAY)
    gray = cv.cvtColor(rgb, cv.COLOR_BGR2GRAY)
    points = []
    deltas = []
    H, W = z.shape
    safe = cv.erode(
        ok.astype("uint8"), np.ones((2 * search + 1, 2 * search + 1), "uint8")
    )
    for c in cv.findContours(z.astype("uint8"), cv.RETR_LIST, cv.CHAIN_APPROX_NONE)[0]:
        for x, y in c[:: max(5, radius // 2), 0]:
            r = min(
                radius, x - search, y - search, W - x - 1 - search, H - y - 1 - search
            )
            if r < 8:
                continue
            sl = np.s_[y - r : y + r + 1, x - r : x + r + 1]
            b = r + search
            known = visible[sl] & (safe[sl] > 0)
            if known.sum() < 0.7 * r * r or ref[sl][known].std() < 19:
                continue
            scores = cv.matchTemplate(
                gray[y - b : y + b + 1, x - b : x + b + 1],
                ref[sl],
                cv.TM_CCOEFF_NORMED,
                mask=known.astype("uint8"),
            )
            scores[~np.isfinite(scores)] = -1
            _, peak, _, (u, v) = cv.minMaxLoc(scores)
            if peak < 0.70 or min(u, v, 2 * search - u, 2 * search - v) < 1:
                continue

            def offset(a, b, c):
                return float(
                    np.clip(0.5 * (a - c) / min(-1.0e-5, a - 2 * b + c), -0.5, 0.5)
                )

            dx = u - search + offset(scores[v, u - 1], peak, scores[v, u + 1])
            dy = v - search + offset(scores[v - 1, u], peak, scores[v + 1, u])
            points.append((x, y))
            deltas.append((dx, dy))
    sub["edge_anchors"] = len(points)
    if len(points) < 5:
        return field, rgb, ok
    y, x = np.mgrid[:H, :W].astype("f")
    support = np.zeros((H, W, 3), "f")
    for (a, b), d in zip(points, deltas):
        support[b, a] = (*d, 1.0)
    sigma = max(8.0, spacing * 0.115)
    smooth = cv.GaussianBlur(support, (0, 0), sigma)
    d = smooth[:, :, :2] / (smooth[:, :, 2:] + 0.00010)
    revised = field + d
    inside = cv.remap(allowed, revised, None, cv.INTER_NEAREST) > 0
    return revised, cv.remap(photo, revised, None, cv.INTER_CUBIC), inside
