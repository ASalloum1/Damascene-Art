"""Estimate a projected regular octagon from independent closed frames and edge evidence."""

import json
from pathlib import Path
import cv2 as cv
import numpy as np

cfg = json.loads(Path(__file__).with_name("config.json").read_text())
theta = np.arange(8) * np.pi / 4
vertices = np.float32(np.column_stack([np.cos(theta), np.sin(theta)]))


def project(H, xy):
    return cv.perspectiveTransform(
        np.ascontiguousarray(xy, dtype="f").reshape(-1, 1, 2), H
    )[:, 0]


def frames(raw, mask):
    g = cv.cvtColor(raw, cv.COLOR_BGR2GRAY)
    side = min(g.shape)

    def maps():
        for channel in [
            g,
            cv.cvtColor(raw, cv.COLOR_BGR2HSV)[:, :, 1],
            cv.subtract(raw[:, :, 2], raw[:, :, 0]),
        ]:
            for t in range(10, 242, 10):
                yield cv.compare(channel, t, cv.CMP_GT)
        for sigma in [0.4, 1.4, 2.4]:
            edges = cv.Canny(cv.GaussianBlur(g, (0, 0), sigma), 40, 110)
            for k in [1, 2, 3, 5]:
                yield cv.morphologyEx(edges, cv.MORPH_CLOSE, np.ones((k, k), np.uint8))

    seen = set()
    for b in maps():
        for c in cv.findContours(b, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE)[0]:
            if abs(cv.contourArea(c)) < cfg["min_face_area"] * g.size:
                continue
            hull = cv.convexHull(c)
            for eps in [0.008, 0.013, 0.018, 0.024, 0.031]:
                v = cv.approxPolyDP(hull, eps * side, True)[:, 0]
                if len(v) != 8 or v.tobytes() in seen:
                    continue
                seen.add(v.tobytes())
                H = cv.findHomography(vertices, v, 0)[0]
                if H is None or np.linalg.norm(H[2, :2]) > 0.37:
                    continue
                p = project(H, vertices)
                if not cv.isContourConvex(p):
                    continue
                err = np.linalg.norm(project(np.linalg.inv(H), v) - vertices, axis=1)
                if np.mean(err) > cfg["max_reprojection"] or max(err) > 0.105:
                    continue
                if np.linalg.cond(H[:2, :2] - np.outer(H[:2, 2], H[2, :2])) > 2.65:
                    continue
                yield H, float(np.mean(err))


def detect(photo, mask):
    raw = photo.copy()
    raw[mask] = 127
    scale = min(1.0, 1320 / max(mask.shape))
    raw = cv.resize(raw, None, fx=scale, fy=scale, interpolation=cv.INTER_AREA)
    candidates = list(frames(raw, mask))
    if len(candidates) < 2:
        return None
    gray = cv.cvtColor(raw, cv.COLOR_BGR2GRAY)
    g = cv.GaussianBlur(gray, (3, 3), 0.75)
    dx = cv.Sobel(g, cv.CV_32F, 1, 0)
    dy = cv.Sobel(g, cv.CV_32F, 0, 1)
    # A rim has parallel, extended edges on all eight sides. Scan concentric
    # polygons, including ones larger than an interior contour on a tilted lid.
    t = np.linspace(0.075, 0.925, 60)[:, None]
    line = vertices[:, None] * (1 - t) + np.roll(vertices, -1, axis=0)[:, None] * t
    best = None
    for H, err in sorted(candidates, key=lambda x: x[1])[:55]:
        scales = np.linspace(0.94, 2.32, 346)
        grid = (line.reshape(1, -1, 2) * scales[:, None, None]).astype("f")
        xy = cv.perspectiveTransform(grid, H)
        v = np.diff(xy.reshape(len(scales), 8, -1, 2)[:, :, [0, -1]], axis=2)
        v /= np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 0.01)

        def sample(im):
            return cv.remap(im, xy, None, cv.INTER_LINEAR).reshape(len(scales), 8, -1)

        normal = np.abs(sample(dy) * v[:, :, :, 0] - sample(dx) * v[:, :, :, 1])
        edge = np.mean(np.minimum(normal / 120, 1), axis=2)
        edge = cv.dilate(np.float32(edge), np.ones((7, 1), np.uint8))
        vote = edge.mean(1) * 0.65 + np.quantile(edge, 0.20, axis=1) * 0.35
        # Reject silhouettes including the side wall without continuous lower rails.
        out = project(H, vertices * 1.0)
        areas = cv.contourArea(out) * scales**2 / gray.size
        ok = (vote > 0.53) & (edge.min(1) > 0.25) & (areas < 0.96)
        if not ok.any():
            continue
        scores = (
            vote * 0.36
            + 0.49 * np.sqrt(areas)
            + 0.16 * np.minimum(1, areas / 0.42)
            - err * 1.7
        )
        scores[~ok] = -1
        j = np.argmax(scores)
        M = H @ np.diag([scales[j], scales[j], 1.0])
        p = project(M, vertices)
        if np.any((p < -3) | (p > np.array(gray.shape[::-1]) + 3)):
            continue
        if best is None or scores[j] > best[0]:
            best = scores[j], M, err, vote[j]
    if best is None:
        return None
    _, M, err, vote = best
    M, outline = snap(raw, M)
    H = np.diag([1 / scale, 1 / scale, 1]) @ M
    return dict(
        corners=(outline / scale).tolist(),
        H=H.tolist(),
        frame_error=err,
        edge_support=float(vote),
        frames=len(candidates),
    )


def snap(raw, H):
    # Long straight native edges determine the perimeter independently of the star.
    g = cv.cvtColor(raw, cv.COLOR_BGR2GRAY)
    side = min(g.shape)
    lines = cv.createLineSegmentDetector(cv.LSD_REFINE_STD).detect(g)[0]
    if lines is None:
        return H, project(H, vertices)
    seg = lines.reshape(-1, 2, 2)
    uv = project(np.linalg.inv(H), seg).reshape(-1, 2, 2)
    step = np.linalg.norm(uv[:, 1] - uv[:, 0], axis=1)
    if not (step > 0.15).any():
        return H, project(H, vertices)
    edges = cv.Canny(g, 35, 100)
    dist = cv.distanceTransform(255 - edges, cv.DIST_L2, 3)
    all_lines = []
    for j in range(8):
        normal = (vertices[j] + vertices[(j + 1) % 8]) / 2
        tangent = np.array([-normal[1], normal[0]])
        y = uv @ normal / (normal @ normal)
        x = uv @ tangent / (normal @ normal)
        slope = (y[:, 1] - y[:, 0]) / (x[:, 1] - x[:, 0] + 1e-8)
        height = y.mean(1) - slope * x.mean(1)
        good = (
            (step > 0.105)
            & (height > 0.958)
            & (height < 1.17)
            & (abs(slope) < 0.105)
            & (np.abs(x.mean(1)) < 0.43)
        )
        axis = np.linspace(-0.385, 0.385, 130)
        if not good.any():
            all_lines.append(normal / (normal @ normal))
            continue
        h = height[good]
        s = slope[good]
        points = (h[:, None] + axis * s[:, None])[:, :, None] * normal + axis[
            :, None
        ] * tangent
        pp = cv.perspectiveTransform(np.float32(points), H)
        d = cv.remap(
            dist,
            pp,
            None,
            cv.INTER_LINEAR,
            borderMode=cv.BORDER_CONSTANT,
            borderValue=100,
        )
        support = np.mean(d < max(1.7, side * 0.0025), 1)
        rank = (
            1.6 * h + 0.6 * support + 0.22 * np.minimum(step[good], 0.8) - 0.25 * abs(s)
        )
        rank[support < 0.68] = -1
        i = rank.argmax()
        all_lines.append(
            (normal - s[i] * tangent) / (h[i] * (normal @ normal))
            if rank[i] > 0
            else normal / (normal @ normal)
        )
    pts = np.float32(
        [np.linalg.solve([all_lines[i - 1], all_lines[i]], [1, 1]) for i in range(8)]
    )
    fitted = cv.findHomography(vertices, project(H, pts), 0)[0]
    if fitted is None:
        return H, project(H, vertices)
    p = project(fitted, vertices)
    if np.any((p < -3) | (p > np.array(g.shape[::-1]) + 3)):
        return H, project(H, vertices)
    outline = project(H, pts)
    if (
        cv.isContourConvex(outline)
        and (outline >= 0).all()
        and (outline < np.array(g.shape[::-1])).all()
    ):
        return fitted, outline
    return fitted, p
