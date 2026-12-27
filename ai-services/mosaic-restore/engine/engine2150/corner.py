"""Recover a projected cuboid from six silhouette edges and the interior Y joint."""

import cv2 as cv
import numpy as np
from engine2140.pipeline import require
from engine2120.geometry import estimate
from dual_face.geometry import fit_segment, intersect, checks, line


def hypotheses(gray, mask):
    h, w = gray.shape
    scale = max(h, w)
    smooth = cv.GaussianBlur(gray, (5, 5), 1.0)
    otsu, _ = cv.threshold(smooth, 0, 255, cv.THRESH_OTSU)
    seen = []
    k = max(3, round(scale * 0.006)) | 1
    for level in (0.68, 0.55, 0.8, 0.93, 1.0, 1.1):
        inside = np.uint8((smooth < level * otsu) | mask)
        body = cv.morphologyEx(inside, cv.MORPH_CLOSE, np.ones((k, k), "uint8"))
        contours = cv.findContours(body, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE)[0]
        for c in sorted(contours, key=cv.contourArea, reverse=True)[:3]:
            hull = cv.convexHull(c)
            if not 0.12 * h * w < cv.contourArea(hull) < 0.91 * h * w:
                continue
            for eps in [0.008, 0.015, 0.022]:
                p = cv.approxPolyDP(hull, eps * cv.arcLength(hull, True), True)[
                    :, 0
                ].astype(float)
                if len(p) != 6:
                    continue
                p = np.roll(p, -np.argmin(p[:, 1]), axis=0)
                if p[1, 0] < p[-1, 0]:
                    p = p[[0, 5, 4, 3, 2, 1]]
                if any(np.max(abs(p - u)) < 0.004 * scale for u in seen):
                    continue
                seen.append(p)
                lines = [
                    fit_segment(p[i - 1], p[i], c[:, 0].astype(float)) for i in range(6)
                ]
                try:
                    q = np.float32(
                        [intersect(lines[i], lines[(i + 1) % 6]) for i in range(6)]
                    )
                except ValueError:
                    continue
                t, b, br, v, bl, a = q
                span = b[0] - a[0]
                if not (
                    cv.isContourConvex(q)
                    and (q >= 0).all()
                    and (q < [w, h]).all()
                    and span > 0.35 * w
                    and a[0] + span * 0.14
                    < min(t[0], v[0])
                    <= max(t[0], v[0])
                    < b[0] - span * 0.14
                    and min(a[1], b[1]) - t[1] > 0.06 * span
                    and min(br[1] - b[1], bl[1] - a[1]) > 0.06 * span
                    and max(abs(br[0] - b[0]), abs(bl[0] - a[0])) < 0.15 * span
                    and v[1] - max(br[1], bl[1]) > 0.08 * span
                ):
                    continue
                yield q


def junction(q, segments, dist, valid):
    t, b, br, v, bl, a = q
    span = b[0] - a[0]

    def rays(end):
        rays = []
        for p, u in segments:
            if abs(p[0] - u[0]) < 0.17 * abs(end[0] - v[0]):
                continue
            l = line(p, u)
            error = abs(l[:2] @ end + l[2])
            if (
                error > 0.025 * span
                or min(p[0], u[0]) < min(end[0], v[0]) - 0.05 * span
                or max(p[0], u[0]) > max(end[0], v[0]) + 0.05 * span
            ):
                continue
            y = -(l[0] * v[0] + l[2]) / l[1]
            if max(a[1], b[1]) + 0.07 * span < y < v[1] - 0.06 * span:
                rays.append(
                    (error / span, l, np.linalg.norm(p - u) / np.linalg.norm(v - end))
                )
        return sorted(rays, key=lambda r: r[0] - 0.009 * r[2])[:16]

    left, right = rays(a), rays(b)
    for el, L, sl in left:
        for er, R, sr in right:
            try:
                c = intersect(L, R)
            except ValueError:
                continue
            depth = v[1] - c[1]
            if not (
                0.73 < depth / np.mean([bl[1] - a[1], br[1] - b[1]]) < 1.6
                and abs(c[0] - v[0]) < 0.16 * depth
            ):
                continue
            faces = np.float32([[t, b, c, a], [a, c, v, bl], [c, b, br, v]])
            if not all(cv.isContourConvex(face) for face in faces):
                continue
            hits, vis = zip(*(checks(face, dist, valid) for face in faces))
            hits = np.array(hits)
            vis = np.array(vis)
            if hits.min() < 0.52 or hits.mean() < 0.84 or vis.min() < 0.20:
                continue
            # A T-junction requires both long lid seams and a visible central post.
            score = (
                hits.mean()
                + 0.14 * hits.min()
                - 0.9 * abs(c[0] - v[0]) / span
                - 3 * (el + er)
                + 0.03 * (sl + sr)
            )
            yield score, faces, dict(edge=hits.tolist(), visible=vis.tolist())


def outline(s, r):
    h, w = r.shape
    factor = min(1.0, 1500 / max(h, w))
    size = round(w * factor), round(h * factor)
    gray = cv.resize(
        cv.cvtColor(s, cv.COLOR_BGR2GRAY), size, interpolation=cv.INTER_AREA
    )
    mask = cv.resize(np.float32(r), size, interpolation=cv.INTER_AREA) > 0
    valid = cv.dilate(np.uint8(mask), np.ones((7, 7), "uint8")) == 0
    edge = cv.Canny(gray, 25, 65)
    edge[~valid] = 0
    dist = cv.distanceTransform(np.uint8(edge == 0), 2, 5)
    raw = cv.createLineSegmentDetector(0).detect(gray)[0]
    require(raw is not None, "No lines")
    seg = raw.reshape(-1, 2, 2)
    seg = seg[np.linalg.norm(seg[:, 0] - seg[:, 1], axis=1) > 0.05 * max(size)]
    best = max(
        (
            item
            for q in hypotheses(gray, mask)
            for item in junction(q, seg, dist, valid)
        ),
        key=lambda t: t[0],
        default=None,
    )
    require(best is not None, "No supported three-face corner")
    score, faces, meta = best
    return np.float32((faces + 0.5) * np.array([w, h]) / size - 0.5), meta


def detect(s, r):
    faces, meta = outline(s, r)
    owner = np.zeros_like(r, "uint8")
    for i, face in enumerate(faces, 1):
        field = cv.fillConvexPoly(np.zeros_like(owner), np.int32(np.rint(face)), 1) > 0
        owner[r & field & (owner == 0)] = i
    require(not (r & (owner == 0)).any(), "Mask extends beyond confirmed faces")
    require((owner == 1).any() and (owner > 1).any(), "Expected lid and side loss")
    geo = dict(zip(("lid", "left", "right"), faces))
    # For any damaged subset of the three visible *adjacent* faces, total
    # loss fraction is at most half the largest conservative face fraction.
    area = estimate(geo, owner)
    area["basis"] = "synthetic_closed_cuboid_three_adjacent_faces"
    return dict(corners=faces.tolist(), area=area, validation=meta), owner
