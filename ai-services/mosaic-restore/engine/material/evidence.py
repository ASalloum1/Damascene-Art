"""Use only uncloaked, visible surroundings to estimate illumination."""

import cv2 as cv
import numpy as np
from face_v3.field import invert
from face_v3.align import kernel


def lab(bgr):
    return cv.cvtColor(np.float32(bgr) / 255, cv.COLOR_BGR2LAB)


def bounds(m):
    x, y, w, h = cv.boundingRect(np.uint8(m))
    r = max(w, h)
    pad = round(0.43 * r) + 10
    return (
        max(0, x - pad),
        max(0, y - pad),
        min(m.shape[1], x + w + pad),
        min(m.shape[0], y + h + pad),
        r,
    )


def samples(photo, mask, frame, xy):
    """Reuse the frozen 1.13 correspondence on *visible* nearby pixels for photometry."""
    A = np.asarray(frame["control_points"])
    W = np.asarray(frame["weights"])
    scale = frame["local_checks_800px"]["scale"]
    model = (
        np.asarray(frame["midpoint_coefficients"]),
        0,
        np.asarray(frame["center_seed"]),
        frame["span"],
    )
    field = np.zeros_like(mask, np.uint8)
    cv.fillConvexPoly(field, np.rint(frame["corners"]).astype("int32"), 1)
    field[mask] = 0
    v = cv.erode(field, np.ones((7, 7), np.uint8), borderValue=0)
    a = cv.GaussianBlur(photo, (5, 5), 1)
    out = []
    valid = []
    for pts in np.array_split(xy, 1 + len(xy) // 2500):
        delta = kernel(pts * scale, A) @ W / scale
        src, err = invert(pts + delta, model)
        uv = np.float32(src[:, None])
        ok = (cv.remap(v, uv, None, cv.INTER_NEAREST)[:, 0] == 1) & (err < 0.0005)
        colors = cv.remap(a, uv, None, cv.INTER_LINEAR)[:, 0]
        # Reject donors adjacent to a strong structural edge.
        for shift in [[2, 0], [0, 2], [-2, 0], [0, -2]]:
            side = cv.remap(a, uv + np.float32(shift), None, cv.INTER_LINEAR)[:, 0]
            ok &= np.max(cv.absdiff(side, colors), 1) < 24
        out.append(colors)
        valid.append(ok)
    return lab(np.vstack(out)[:, None])[:, 0], np.concatenate(valid)


def clipping(x):
    return np.clip(x, 0.0, 1.0)


def pearl_map(colors, valid, r, cfg):
    L, a, b = cv.split(colors)
    # Low chroma alone can identify the background or a dark groove. Require a solid inlay.
    c = np.hypot(a, b)
    strength = clipping((cfg["pearl_chroma"] - c) / 8) * clipping((L - 37) / 15)
    binary = np.uint8((strength > 0.28) & valid)
    d = max(1, round(0.005 * r))
    solid = cv.morphologyEx(
        binary,
        cv.MORPH_OPEN,
        cv.getStructuringElement(cv.MORPH_ELLIPSE, (2 * d + 1, 2 * d + 1)),
    )
    n, ids, stats, _ = cv.connectedComponentsWithStats(solid)
    accept = (stats[:, 4] >= max(32, r * r * 0.00018)) & (stats[:, 4] < r * r * 0.10)
    accept[0] = False
    good = cv.dilate(np.uint8(accept[ids]), np.ones((3, 3), "uint8"))
    # Blend toward an interior plateau so speckled shell keeps its native texture.
    soft = cv.GaussianBlur(good.astype("f"), (0, 0), 1.25)
    return np.float32(
        np.maximum(soft * clipping((L - 32) / 13), good * strength) * valid
    )


def pairs(photo, mask, frame, colors, m, fill, inside, origin, r, cfg):
    L = colors[:, :, 0]
    dist = cv.distanceTransform(np.uint8(~m), cv.DIST_L2, 5)
    valid = inside & ~m
    done = cv.distanceTransform(np.uint8(fill), cv.DIST_L2, 5)
    delta = cv.dilate(L, np.ones((5, 5), np.uint8)) - cv.erode(
        L, np.ones((5, 5), np.uint8)
    )
    # Match the two sides at short distances along the normal. Skip gaps and sharp edges.
    signed = done - dist
    t = cv.GaussianBlur(signed, (0, 0), 2.5)
    gy, gx = np.gradient(t)
    y, x = np.where((done > 0) & (done <= 1.41))
    normal = np.c_[gx[y, x], gy[y, x]]
    normal /= np.maximum(1e-5, np.linalg.norm(normal, axis=1, keepdims=True))
    groups = []
    for length in (max(3, round(0.006 * r)), max(6, round(0.014 * r))):
        q = np.c_[x, y]
        a = np.rint(q + normal * length).astype(int)
        b = np.rint(q - normal * (length + 1)).astype(int)
        use = ((np.minimum(a, b) >= 0) & (np.maximum(a, b) < m.shape[::-1])).all(1)
        X, Y = a[use].T
        u, v = b[use].T
        ok = (
            (done[Y, X] > 2)
            & (dist[v, u] > 2)
            & valid[v, u]
            & (delta[Y, X] < 19)
            & (delta[v, u] < 19)
        )
        groups.append(
            (
                a[use][ok],
                colors[Y[ok], X[ok]],
                colors[v[ok], u[ok]],
                np.ones(ok.sum(), bool),
            )
        )
    if frame.get("status") == "detected" and "control_points" in frame:
        step = max(3, round(r / 115))
        y, x = np.where(valid & (dist < r * 0.315) & (dist > 4) & (delta < 16))
        keep = (y % step == 0) & (x % step == 0)
        xy = np.c_[x[keep], y[keep]]
        if len(xy) > 32:
            donor, ok = samples(photo, mask, frame, xy + origin)
            groups.append(
                (
                    xy[ok],
                    donor[ok],
                    colors[xy[ok, 1], xy[ok, 0]],
                    np.zeros(ok.sum(), bool),
                )
            )
    xy, a, b, near = [np.concatenate(v) for v in zip(*groups)]
    ca = np.linalg.norm(a[:, 1:], axis=1)
    cb = np.linalg.norm(b[:, 1:], axis=1)
    angle = (a[:, 1:] * b[:, 1:]).sum(1) / np.maximum(ca * cb, 1)
    wood = (
        (ca > 12)
        & (cb > 12)
        & (angle > 0.90)
        & (abs(ca - cb) < 22)
        & (a[:, 2] > 6)
        & (b[:, 2] > 6)
    )
    wood &= (
        (np.minimum(a[:, 0], b[:, 0]) > 12)
        & (np.maximum(a[:, 0], b[:, 0]) < 92)
        & (abs(a[:, 0] - b[:, 0]) < 32)
    )
    return xy[wood], a[wood], b[wood], near[wood]
