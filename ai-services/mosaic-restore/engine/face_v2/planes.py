"""Find a decorated coplanar polygon using nested straight inlay boundaries."""

import cv2 as cv
import numpy as np
from auto_face import ordered, valid, Evidence, polygon, rectify
from scipy.optimize import least_squares


def project(p, H):
    return cv.perspectiveTransform(np.float32(p)[:, None], H)[:, 0]


def regular(n):
    ang = (np.arange(n) - 0.5) * 2 * np.pi / n - np.pi / 2
    return np.float32(np.c_[np.cos(ang), np.sin(ang)])


def segments(gray, hidden):
    lines = cv.createLineSegmentDetector(0).detect(gray)[0]
    if lines is None:
        return np.empty((0, 2, 2), np.float32)
    seg = lines.reshape(-1, 2, 2)
    samples = np.rint(np.linspace(seg[:, 0], seg[:, 1], 23)).astype(int)
    ok = ((samples >= 0) & (samples < np.array(gray.shape[::-1]))).all(axis=(0, 2))
    seg = seg[ok]
    samples = samples[:, ok]
    seg = seg[~hidden[samples[:, :, 1], samples[:, :, 0]].any(0)]
    lengths = np.linalg.norm(seg[:, 0] - seg[:, 1], axis=1)
    return seg[np.argsort(-lengths)[:90]][: np.count_nonzero(lengths > 0.063 * min(gray.shape))]


def hexchains(seg, shape):
    if len(seg) < 3:
        return
    q = np.concatenate([seg, seg[:, ::-1]])
    u = q[:, 1] - q[:, 0]
    s = np.linalg.norm(u, axis=1)
    u = u / s[:, None]
    join = np.linalg.norm(q[:, 1, None] - q[None, :, 0], axis=2) / np.minimum(s[:, None], s)
    cross = u[:, 0, None] * u[:, 1] - u[:, 1, None] * u[:, 0]
    dot = u @ u.T
    nexts = (
        (join < 0.155)
        & (cross > 0.48)
        & (dot > -0.27)
        & (np.maximum(s[:, None], s) < np.minimum(s[:, None], s) * 1.95)
    )
    template = regular(6)
    seen = set()
    for j in np.flatnonzero(nexts.any(0) & nexts.any(1)):
        for i in np.flatnonzero(nexts[:, j]):
            for k in np.flatnonzero(nexts[j]):
                p = np.float32([q[i, 0], (q[i, 1] + q[j, 0]) / 2, (q[j, 1] + q[k, 0]) / 2, q[k, 1]])
                H = cv.getPerspectiveTransform(template[:4], p)
                z = template @ H[2, :2] + H[2, 2]
                if z.min() <= 0 or z.max() > 1.65 * z.min():
                    continue
                ring = ordered(project(template, H))
                if not valid(ring, shape):
                    continue
                key = tuple(np.rint(ring.ravel() / (min(shape) * 0.009)))
                if key not in seen:
                    seen.add(key)
                    yield ring


def chamfer(a, b):
    return np.float64(
        [[a, 0], [1 - a, 0], [1, b], [1, 1 - b], [1 - a, 1], [a, 1], [0, 1 - b], [0, b]]
    )


def octfit(p):
    # Estimate the horizontal and vertical bevel proportions jointly with the camera.
    start = int(
        np.linalg.norm(np.roll(p, -1, 0) - p, axis=1)[1::2].sum()
        > np.linalg.norm(np.roll(p, -1, 0) - p, axis=1)[::2].sum()
    )
    q = np.roll(p, -start, 0)
    center = q.mean(0)
    span = np.ptp(q, axis=0).max()
    obs = np.float64((q - center) / span)

    def warp(params):
        H = np.r_[params[2:], 1].reshape(3, 3)
        v = np.c_[chamfer(*params[:2]), np.ones(8)] @ H.T
        return v[:, :2] / v[:, 2:]

    H, _ = cv.findHomography(chamfer(0.2, 0.25), obs)
    if H is None:
        return None
    sol = least_squares(
        lambda x: (warp(x) - obs).ravel(), np.r_[0.2, 0.25, H.ravel()[:8]], max_nfev=100
    )
    a, b = sol.x[:2]
    if not sol.success or not (0.055 < min(a, b) and max(a, b) < 0.44):
        return None
    H = np.array([[span, 0, center[0]], [0, span, center[1]], [0, 0, 1.0]]) @ np.r_[
        sol.x[2:], 1
    ].reshape(3, 3)
    z = chamfer(a, b) @ H[2, :2] + H[2, 2]
    if z.min() <= 0 or z.max() / z.min() > 2:
        return None
    err = float(np.linalg.norm(warp(sol.x) - obs, axis=1).max())
    w = round(np.linalg.norm(q[1] - q[0]) / (1 - 2 * a))
    h = round(np.linalg.norm(q[3] - q[2]) / (1 - 2 * b))
    if min(w, h) < 50 or max(w, h) > 3400:
        return None
    # Prefer equal physical corner cuts when the approximate aspect ratio is compatible.
    if 0.68 < (w * a) / (h * b) < 1.48:
        w = round(h * b / a)
    return np.diag([w - 1, h - 1, 1.0]) @ np.linalg.inv(H), (w, h), err, [float(a), float(b)]


def score_segments(poly, seg):
    # Support must come from lines with compatible normals and nontrivial overlap.
    v = np.roll(poly, -1, 0) - poly
    L = np.linalg.norm(v, axis=1)
    u = v / L[:, None]
    normal = np.c_[-u[:, 1], u[:, 0]]
    diff = seg[None] - poly[:, None, None]
    perp = np.sum(diff * normal[:, None, None], axis=-1)
    para = np.sum(diff * u[:, None, None], axis=-1)
    cover = (
        np.maximum(0, np.minimum(para.max(2), L[:, None]) - np.maximum(para.min(2), 0)) / L[:, None]
    )
    err = np.max(abs(perp), axis=-1) / L[:, None]
    return cover, err


def propose(gray, hidden, mask, limit=3500):
    ev = Evidence(gray, hidden)
    seg = segments(gray, hidden)
    options = []
    moments = cv.moments(np.uint8(mask), True)
    mid = (moments["m10"] / moments["m00"], moments["m01"] / moments["m00"])
    for index, p in enumerate(hexchains(seg, gray.shape)):
        if index >= limit:
            break
        if cv.contourArea(p) / gray.size < 0.063:
            continue
        fraction = cv.pointPolygonTest(p, mid, True)
        if fraction < -0.2 * np.sqrt(cv.contourArea(p)):
            continue
        support, err = score_segments(p, seg)
        strong = np.max(support * (err < 0.047), axis=1)
        if (strong > 0.43).sum() < 4:
            continue
        r, c, v = ev.measure(p)
        good = v > 0.22
        quality = (
            np.minimum(1, strong / 0.8).sum()
            + 2 * r[good].mean()
            + np.sqrt(cv.contourArea(p) / gray.size)
        )
        options.append((quality, p, strong, r, v))
    return sorted(options, key=lambda x: -x[0]), seg
