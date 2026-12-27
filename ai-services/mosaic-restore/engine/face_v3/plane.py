"""Estimate the perspective component of a centrally symmetric polygon, without assuming equal sides."""

import cv2 as cv
import numpy as np
from scipy.optimize import least_squares
from face_v2.planes import project, regular
from auto_face import ordered, polygon, valid, Evidence


def normalize(p):
    c = p.mean(0)
    w = np.ptp(p, axis=0).max()
    return np.array([[1.0, 0, -c[0]], [0, 1.0, -c[1]], [0, 0, w]]) / w


def fit(p):
    N = normalize(p)
    x = project(p, N).astype("d")

    def residual(z):
        u = x / (1 + x @ z)[:, None]
        return ((u + np.roll(u, len(p) // 2, axis=0)) / 2 - u.mean(0)).ravel()

    sol = least_squares(residual, [0.0, 0.0], bounds=(-0.85, 0.85))
    if not sol.success or (1 + x @ sol.x).min() < 0.54:
        return None
    M = np.eye(3)
    M[2, :2] = sol.x
    M = M @ N
    xy = project(p, M)
    # Choose axes from the opposite pairs; a half-turn is invariant under any residual affine transform.
    target = regular(len(p))
    affine = np.linalg.lstsq(np.c_[xy, np.ones(len(xy))], target, rcond=None)[0].T
    H = np.vstack([affine, [0, 0, 1]]) @ M
    q = project(p, H)
    extent = np.abs(q).max(0)
    q = q / extent
    err = float(np.max(np.linalg.norm(q + np.roll(q, len(q) // 2, axis=0), axis=1)) / 4)
    B = np.diag([1 / extent[0], 1 / extent[1], 1]) @ H
    return B, err


def snap(p, lines):
    # Associate every edge with a visible straight segment and intersect its fitted neighbours.
    edges = np.roll(p, -1, 0) - p
    output = []
    coverage = []
    for a, e in zip(p, edges):
        L = np.linalg.norm(e)
        u = e / L
        n = np.array([-u[1], u[0]])
        d = (lines - a) @ n
        t = (lines - a) @ u
        span = np.ptp(t, axis=1)
        frac = (np.minimum(t.max(1), L) - np.maximum(t.min(1), 0)) / L
        err = np.abs(d.mean(1)) + 0.45 * L * np.ptp(d, axis=1) / np.maximum(span, 1)
        score = np.minimum(frac, 0.93) - err / (0.14 * L)
        j = score.argmax()
        if score[j] < 0.24 or err[j] > 0.085 * L:
            return None
        b, c = lines[j]
        output.append(np.cross(np.r_[b, 1.0], np.r_[c, 1.0]))
        coverage.append(float(frac[j]))
    q = np.cross(np.roll(output, 1, axis=0), output)
    if np.min(abs(q[:, 2])) < 1e-5:
        return None
    return np.float32(q[:, :2] / q[:, 2:]), coverage


def hypotheses(gray, hidden):
    outlines = []
    for sigma in (0.0, 1.3, 2.1):
        g = cv.GaussianBlur(gray, (0, 0), sigma) if sigma else gray
        for kind in ("dark", "edge"):
            for cut in (
                [50, 85, 110, 135, 155, 185, 210] if kind == "dark" else [50, 120, 240]
            ):
                bw = (
                    np.uint8(g < cut) * 255
                    if kind == "dark"
                    else cv.Canny(g, cut // 2, cut)
                )
                bw[hidden] = 0
                for w in (1, 3, 7):
                    el = np.ones((w, w), "uint8")
                    field = cv.morphologyEx(bw, cv.MORPH_CLOSE, el)
                    for c in sorted(
                        cv.findContours(field, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE)[0],
                        key=cv.contourArea,
                        reverse=True,
                    )[:12]:
                        if cv.contourArea(c) < 0.085 * g.size:
                            break
                        hull = cv.convexHull(c)
                        for eps in (0.008, 0.015, 0.022, 0.028):
                            p = ordered(
                                cv.approxPolyDP(
                                    hull, eps * cv.arcLength(hull, True), True
                                )[:, 0]
                            )
                            if len(p) in (6, 8) and valid(p, g.shape):
                                yield p


def propose(photo, mask):
    g = cv.cvtColor(photo, cv.COLOR_BGR2GRAY)
    g[mask] = 127
    scale = min(1.0, 850 / max(g.shape))
    gray = cv.resize(g, None, fx=scale, fy=scale, interpolation=cv.INTER_AREA)
    h = cv.resize(np.uint8(mask), gray.shape[::-1], interpolation=cv.INTER_NEAREST) > 0
    hidden = cv.dilate(np.uint8(h), np.ones((9, 9), "uint8")) > 0
    ev = Evidence(gray, hidden)
    ls = cv.createLineSegmentDetector(0).detect(gray)[0]
    if ls is None:
        return []
    lines = ls.reshape(-1, 2, 2)
    lines = lines[
        np.linalg.norm(lines[:, 1] - lines[:, 0], axis=1) > min(gray.shape) * 0.035
    ]
    xy = np.rint(np.linspace(lines[:, 0], lines[:, 1], 25)).astype(int)
    ok = ((xy >= 0) & (xy < gray.shape[::-1])).all(axis=(0, 2))
    lines = lines[ok]
    xy = xy[:, ok]
    lines = lines[~hidden[xy[:, :, 1], xy[:, :, 0]].any(0)]
    if len(lines) < 6:
        return []
    seen = set()
    opts = []
    for p in hypotheses(gray, h):
        key = tuple(np.rint(p.ravel() / 3))
        if key in seen:
            continue
        seen.add(key)
        z = snap(p, lines)
        if z is None:
            continue
        q, coverage = z
        if not valid(q, gray.shape):
            continue
        if np.max(np.linalg.norm(p - q, axis=1)) > 0.088 * max(gray.shape):
            continue
        key = tuple(np.rint(q.ravel()))
        if key in seen:
            continue
        seen.add(key)
        r, c, v = ev.measure(q)
        if min(v) < 0.21 or r.min() < 0.44:
            continue
        field = polygon(gray.shape, q)
        frac = field[h].mean()
        if frac < 0.86:
            continue
        z = fit(q)
        if z is None:
            continue
        H, err = z
        score = float(
            r.mean()
            + np.mean(coverage) * 0.52
            + field.mean() * 0.68
            + frac * 0.32
            - err * 6
        )
        opts.append(
            (
                score,
                q / scale,
                H @ np.diag([scale, scale, 1]),
                err,
                dict(
                    coverage=coverage,
                    edges=r.tolist(),
                    visible=v.tolist(),
                    inside=float(frac),
                ),
            )
        )
    return sorted(opts, key=lambda x: -x[0])
