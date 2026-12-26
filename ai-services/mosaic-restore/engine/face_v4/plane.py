"""Find an inlaid quadrilateral from mutually supporting rim lines and visible pattern symmetry."""

from pathlib import Path
import cv2 as cv, numpy as np
from auto_face import polygon, ordered, rectify, valid
from itertools import combinations


def lines(g, lost):
    h, w = g.shape
    e = cv.Canny(g, 40, 120)
    e[lost] = 0
    lsd = cv.createLineSegmentDetector(0).detect(g)[0]
    hp = cv.HoughLinesP(e, 1, np.pi / 720, 55, minLineLength=75, maxLineGap=12)
    batches = [a.reshape(-1, 2, 2) for a in (lsd, hp) if a is not None]
    if not batches:
        return None
    l = np.concatenate(batches).astype("f")
    s = np.linalg.norm(l[:, 1] - l[:, 0], axis=1)
    l = l[np.argsort(-s)[:600]]
    # A hidden edge cannot be evidence for any line.
    q = np.rint(np.linspace(l[:, 0], l[:, 1], 43)).astype(int)
    bad = lost[q[:, :, 1].clip(0, h - 1), q[:, :, 0].clip(0, w - 1)].mean(0)
    l = l[bad < 0.08]
    if not len(l):
        return None
    center = np.array([0.5 * w, 0.41 * h])
    cand = []
    for a, b in l:
        length = np.linalg.norm(b - a)
        if length < 0.065 * max(h, w):
            break
        n = (b - a)[::-1] * [1, -1] / length
        if (a - center) @ n < 0:
            n = -n
        if (a - center) @ n < 0.046 * min(h, w):
            continue
        if any(
            max(abs(a @ u - t), abs(b @ u - t)) < 5 and abs(u @ n) > 0.998
            for u, t, *_ in cand
        ):
            continue
        cand.append((n, n @ a, length, (a + b) * 0.5))
        if len(cand) >= 55:
            break
    if len(cand) < 4:
        return None
    return tuple(np.array(z) for z in zip(*cand))


def quads(data, shape):
    n, t, length, mid = data
    h, w = shape
    # Two pairs of approximately opposite edges may converge under perspective.
    dots = n @ n.T
    i, j = np.where(np.triu(dots < -0.83, 1))
    if len(i) < 2:
        return []
    a, b = np.triu_indices(len(i), 1)
    ok = (
        np.maximum.reduce([abs(dots[u, v]) for u in (i[a], j[a]) for v in (i[b], j[b])])
        < 0.875
    )
    ids = np.stack([i[a[ok]], i[b[ok]], j[a[ok]], j[b[ok]]], 1)
    if not len(ids):
        return []

    def cross(a, b):
        return a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]

    u = n[ids]
    v = np.roll(u, 1, 1)
    rho = t[ids]
    sig = np.roll(rho, 1, 1)
    det = cross(v, u)
    p = (
        (sig[:, :, None] * u - rho[:, :, None] * v)[:, :, ::-1]
        * [1, -1]
        / det[:, :, None]
    )
    d = np.roll(p, -1, 1) - p
    L = np.linalg.norm(d, axis=2)
    area = abs(cross(p[:, 2] - p[:, 0], p[:, 3] - p[:, 1])) * 0.5 / (h * w)
    where = ((mid[ids] - p) * d).sum(2) / np.maximum(1, L**2)
    ok = (
        (area > 0.105)
        & (area < 0.92)
        & (p.min((1, 2)) > 0)
        & (p[:, :, 0].max(1) < w - 1)
        & (p[:, :, 1].max(1) < h - 1)
        & (L.min(1) > min(h, w) * 0.105)
        & (np.maximum(L / np.maximum(np.roll(L, 2, 1), 1), 1).max(1) < 2.05)
        & (where.min(1) > -0.035)
        & (where.max(1) < 1.035)
        & ((length[ids] / np.maximum(L, 1)).max(1) < 1.23)
    )
    # Reward long arcs but allow a severed side.
    merit = np.minimum(1, length[ids] / np.maximum(L, 1)).mean(1) + 0.72 * area
    ix = np.flatnonzero(ok)
    return np.float32(p[ix[np.argsort(-merit[ix])[:6500]]])


def propose(photo, mask):
    s = min(1.0, 800 / max(mask.shape))
    gray = cv.cvtColor(photo, cv.COLOR_BGR2GRAY)
    gray[mask] = 127
    g = cv.resize(gray, None, fx=s, fy=s, interpolation=cv.INTER_AREA)
    lost = (
        cv.dilate(
            cv.resize(np.float32(mask), g.shape[::-1], interpolation=cv.INTER_AREA),
            np.ones((7, 7), np.uint8),
        )
        > 0
    )
    data = lines(g, lost)
    if data is None:
        return []
    P = quads(data, g.shape)
    if not len(P):
        return []
    edges = cv.Canny(g, 45, 120)
    edges[lost] = 0
    dist = cv.distanceTransform(np.uint8(edges == 0), cv.DIST_L2, 3)
    strength = np.exp(-0.5 * (dist / 1.65) ** 2)
    rank = []
    for start in range(0, len(P), 300):
        p = P[start : start + 300]
        pts = (
            p[:, :, None]
            + (np.roll(p, -1, 1) - p)[:, :, None]
            * np.linspace(0.025, 0.975, 85)[None, None, :, None]
        )
        x, y = np.rint(pts).astype(int).transpose(3, 0, 1, 2)
        visible = ~lost[y, x]
        vis = visible.mean(2)
        side = (strength[y, x] * visible).sum(2) / np.maximum(1, visible.sum(2))
        for q, v, b in zip(p, vis, side):
            if v.min() < 0.14 or b.min() < 0.33 or b.mean() < 0.60:
                continue
            area = cv.contourArea(q) / g.size
            rank.append((0.53 * b.mean() + 0.17 * b.min() + 0.52 * area, q, b, v))
    rank.sort(key=lambda z: -z[0])
    # A half turn in the rectified plane should preserve the exposed pattern.
    out = []
    seen = set()
    K = 136
    dst = np.float32([[0, 0], [K - 1, 0], [K - 1, K - 1], [0, K - 1]])
    sm = cv.GaussianBlur(g, (0, 0), 1.3).astype("f")
    high = sm - cv.GaussianBlur(sm, (0, 0), 7)
    usable = np.float32(~lost)
    for merit, q, b, v in rank[:1250]:
        q = ordered(q)
        key = tuple(np.rint(q.ravel() / 4))
        if key in seen:
            continue
        seen.add(key)
        T = cv.getPerspectiveTransform(q, dst)
        vis = cv.warpPerspective(usable, T, (K, K)) > 0.9999
        good = vis & vis[::-1, ::-1]
        if good.mean() < 0.21:
            continue
        a = cv.warpPerspective(high, T, (K, K))
        u = a[good]
        den = u @ u
        if den < len(u) * 25:
            continue
        corr = float(u @ u[::-1] / den)
        out.append(
            (
                float(merit + 0.66 * corr),
                np.float32(
                    (q + 0.5) * np.array(mask.shape[::-1]) / g.shape[::-1] - 0.5
                ),
                corr,
                b.tolist(),
                v.tolist(),
            )
        )
    return sorted(out, key=lambda r: -r[0])


from face_v2.planes import project

unit = np.float32([[-1, -1], [1, -1], [1, 1], [-1, 1]])
