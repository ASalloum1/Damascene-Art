"""Find framed decorative panels on neighbouring walls, for aesthetic transfer only."""

import cv2 as cv, numpy as np
from itertools import product
from auto_rotation import xy


def lines(panel):
    L = cv.createLineSegmentDetector(0).detect(cv.cvtColor(panel, 6))[0]
    if L is None:
        return [], []
    parts = L[:, 0].reshape(-1, 2, 2)
    dx, dy = np.abs(np.diff(parts, axis=1)[:, 0]).T
    return parts[(dx > 105) & (dy < 0.14 * dx)], parts[(dy > 47) & (dx < 0.23 * dy)]


def frames(panel):
    h, v = lines(panel)

    def line(p):
        return np.cross([*p[0], 1], [*p[1], 1])

    def meet(a, b):
        pt = np.cross(line(a), line(b))
        return pt[:2] / pt[2]

    h = sorted(h, key=lambda p: p[:, 1].mean())
    v = sorted(v, key=lambda p: p[:, 0].mean())
    for t, b in product(h[:24], h[:24]):
        span = b[:, 1].mean() - t[:, 1].mean()
        if not (55 < span < 110 and t[:, 1].mean() > 50):
            continue
        L, R = np.mean([np.sort(i[:, 0]) for i in (t, b)], 0)
        if not (126 < R - L < 235 and abs(L + R - 480) < 155):
            continue
        for l, r in product(v, v):
            if abs(l[:, 0].mean() - L) > 18 or abs(r[:, 0].mean() - R) > 18:
                continue
            q = np.float32([meet(t, l), meet(t, r), meet(b, r), meet(b, l)])
            if q[:, 1].max() > 179 or not cv.isContourConvex(q):
                continue
            err = 0
            for i, edge in enumerate([t, r, b, l]):
                err += np.linalg.norm(
                    np.sort(edge, axis=0) - np.sort(q[[i, (i + 1) % 4]], axis=0)
                )
            if err > 65:
                continue
            yield cv.contourArea(q) / 1000 - 0.14 * err, q


def panel_transfer(o, m, owner, geo, out, labels):
    loss = m & (owner == 2)
    if not loss.any():
        return {}
    c = max(cv.findContours(np.uint8(loss), 0, 2)[0], key=cv.contourArea)
    p = cv.approxPolyDP(c, 0.02 * cv.arcLength(c, True), True)[:, 0].astype("f")
    if len(p) != 4 or cv.contourArea(p) < 0.88 * loss.sum():
        return {}
    dst = np.roll(p, -np.argmin(p.sum(1)), axis=0)[[0, 3, 2, 1]]
    width = np.linalg.norm(dst[1] - dst[0])
    face = np.array(geo["faces"][1]["face"]["corners"])
    if abs(dst[:, 0].mean() - face[:, 0].mean()) > 0.21 * width:
        return {}
    corners = np.float32([[0, 0], [479, 0], [479, 179], [0, 179]])
    candidates = []
    for i, side in enumerate(geo["sides"]):
        H = cv.getPerspectiveTransform(np.float32(side), corners)
        panel = cv.warpPerspective(o, H, (480, 180))
        matches = list(frames(panel))
        if not matches:
            continue
        score, Q = max(matches, key=lambda t: t[0])
        src = xy(Q, np.linalg.inv(H))
        A = cv.getPerspectiveTransform(src, dst)
        overlap = cv.warpPerspective(
            np.float32(cv.dilate(np.uint8(m), np.ones((7, 7), "uint8"))),
            A,
            m.shape[::-1],
            borderValue=1,
        )
        if overlap[loss].any():
            continue
        img = cv.warpPerspective(o, A, m.shape[::-1], flags=cv.INTER_CUBIC)
        if cv.cvtColor(img, 6)[loss].std() < 24:
            continue
        candidates.append((score, src, i, img))
    if not candidates:
        return {}
    score, src, i, img = max(candidates, key=lambda t: t[0])
    out[loss] = img[loss]
    labels[loss] = 600 + i
    return dict(
        aesthetic_only=True,
        side=i,
        other_candidates=len(candidates) - 1,
        quad=src,
        score=score,
    )
