"""Octagonal inlay contours + independent wall rails. No colour segmentation."""

import cv2 as cv
import numpy as np
from engine260.geometry import align, xy, require
from engine200.geometry import prepare

theta = np.deg2rad(157.5 + np.arange(8) * 45)
UNIT = np.c_[np.cos(theta), np.sin(theta)]


def rings(o, m):
    """Projective proposals from several edge scales, verified on unseen edge samples."""
    gray = cv.cvtColor(o, cv.COLOR_BGR2GRAY)
    for size in (800, 1280, 1024):
        k = min(1.0, size / max(m.shape))
        g = cv.resize(gray, None, fx=k, fy=k, interpolation=cv.INTER_AREA)
        h, w = g.shape
        mask = cv.dilate(
            cv.resize(np.uint8(m), (w, h), interpolation=cv.INTER_NEAREST),
            np.ones((7, 7), np.uint8),
        )
        edges = cv.Canny(g, 45, 104)
        edges[mask > 0] = 0
        dist = cv.distanceTransform(np.uint8(edges == 0), cv.DIST_L2, 3)
        for t in (25, 50, 80):
            z = cv.Canny(g, t, 2 * t)
            z[mask > 0] = 0
            for b in (1, 2):
                closed = cv.morphologyEx(z, cv.MORPH_CLOSE, np.ones((b, b), np.uint8))
                for c in cv.findContours(closed, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE)[
                    0
                ]:
                    if not 0.06 * w * h < cv.contourArea(c) < 0.85 * w * h:
                        continue
                    p = (
                        cv.approxPolyDP(cv.convexHull(c), 0.012 * min(h, w), True)
                        .reshape(-1, 2)
                        .astype("f")
                    )
                    if len(p) != 8:
                        continue
                    if cv.contourArea(p, oriented=True) < 0:
                        p = p[::-1]
                    p = np.roll(
                        p, 2 - np.argmin(p[:, 1] + np.roll(p[:, 1], -1)), axis=0
                    )
                    width = p[5, 0] - p[0, 0]
                    if width < 0.32 * min(h, w) or p[6, 0] <= p[7, 0]:
                        continue
                    H = cv.findHomography(UNIT, p)[0]
                    if H is None:
                        continue
                    q = xy(UNIT, H)
                    err = np.linalg.norm(q - p, axis=1).max() / width
                    if err > 0.024 or not cv.isContourConvex(q.astype("f")):
                        continue
                    i, j = (
                        np.rint(np.linspace(p, np.roll(p, -1, axis=0), 90)[5:-5])
                        .astype(int)
                        .T
                    )
                    support = (dist[j, i] < max(3, 0.007 * width)).mean(axis=1)
                    if min(support) < 0.42 or support.mean() < 0.78:
                        continue
                    yield np.diag([1 / k, 1 / k, 1]) @ H, dict(
                        reprojection=float(err), support=support.tolist(), scale=size
                    )


def segments(o, m):
    ls = []
    for size in (800, 1280):
        k = min(1.0, size / max(m.shape))
        g = cv.resize(cv.cvtColor(o, 6), None, fx=k, fy=k, interpolation=cv.INTER_AREA)
        found = cv.createLineSegmentDetector(0).detect(g)[0]
        if found is not None:
            ls.extend(found.reshape(-1, 2, 2) / k)
    require(ls, "Missing wall segments")
    lines = np.float32(ls)
    lines = lines[
        np.linalg.norm(lines[:, 0] - lines[:, 1], axis=1) > 0.045 * min(m.shape)
    ]
    y, x = m.shape
    forbidden = cv.dilate(np.uint8(m), np.ones((13, 13), np.uint8))
    i, j = np.rint(np.linspace(lines[:, 0], lines[:, 1], 40)).astype(int).T
    lines = lines[~forbidden[j.clip(0, y - 1), i.clip(0, x - 1)].any(axis=1)]
    lines[lines[:, 0, 0] > lines[:, 1, 0]] = lines[
        lines[:, 0, 0] > lines[:, 1, 0], ::-1
    ]
    return lines


def outline(o, m, H):
    # Align the planar design first, then hunt for the outermost inlay rim
    # supported across *all* eight sides. Reject a rail from a lower plane.
    k = min(1.0, 1200 / max(m.shape))
    gray = cv.resize(cv.cvtColor(o, 6), None, fx=k, fy=k, interpolation=cv.INTER_AREA)
    e = cv.Canny(gray, 40, 90)
    e[
        cv.dilate(cv.resize(np.uint8(m), gray.shape[::-1]), np.ones((7, 7), np.uint8))
        > 0
    ] = 0
    dist = cv.distanceTransform(np.uint8(e == 0), cv.DIST_L2, 3)
    radii = np.linspace(0.82, 1.22, 161)
    t = np.linspace(0.035, 0.965, 90)
    edges = (
        UNIT[:, None] * (1 - t)[None, :, None]
        + np.roll(UNIT, -1, axis=0)[:, None] * t[None, :, None]
    )
    pts = xy((edges[None] * radii[:, None, None, None]).reshape(-1, 2), H) * k
    d = cv.remap(
        dist,
        pts.astype("f").reshape(len(radii), -1, 2),
        None,
        1,
        borderMode=0,
        borderValue=100,
    )
    support = (d.reshape(len(radii), 8, -1) < 3.8).mean(2)
    ok = (support.min(1) > 0.55) & (support.mean(1) > 0.84)
    require(ok.any(), "Missing continuous eight-sided rim")
    idx = np.where(ok)[0][-1]
    return H @ np.diag([radii[idx], radii[idx], 1]), support[idx]


def wall(H, lines, m):
    points = xy(UNIT, H)
    a, b = points[[7, 6]]
    w = np.linalg.norm(b - a)
    u = (b - a) / w
    v = np.array([-u[1], u[0]])
    delta = (lines - a) / w
    along = delta @ u
    depth = delta @ v
    span = along[:, 1] - along[:, 0]
    accepted = (
        (span > 0.56)
        & (span < 1.23)
        & (abs(along.mean(1) - 0.5) < 0.2)
        & (abs(depth[:, 1] - depth[:, 0]) < 0.06)
    )
    top = accepted & (abs(depth.mean(1)) < 0.12)
    require(top.any(), "Missing independent rim")
    levels = depth.mean(1)
    # The rail immediately below the lid must have support at both ends.
    rails = accepted & (span > 0.83) & (levels > 0.045) & (levels < 0.33)
    require(rails.any(), "No middle front rail")
    rail = lines[np.argmax(np.where(rails, span, -1))]
    options = []
    for i in np.flatnonzero(accepted & (levels > 0.28) & (levels < 1.12)):
        if not (rails & (levels < levels[i] - 0.10)).any():
            continue
        base = lines[i].copy()
        if span[i] < 0.82:
            # One corner may be lost in a highlight. Extrapolate only when a
            # second long rail and one endpoint both constrain the extension.
            if min(abs(along[i, 0]), abs(along[i, 1] - 1)) > 0.09:
                continue
            inner = (
                accepted
                & (span > 0.83)
                & (levels < levels[i] - 0.04)
                & (levels > levels[i] - 0.38)
            )
            if not inner.any():
                continue
            guide = lines[np.argmax(np.where(inner, levels, -1))]
            d = base[1] - base[0]
            j = int(abs(along[i, 0]) < abs(along[i, 1] - 1))
            base[j] += d * ((guide[j] - base[j]) @ u / (d @ u))
        if np.max(np.abs((base - [a, b]) @ u)) > 0.155 * w:
            continue
        front = np.float32([a, b, base[1], base[0]])
        if (
            not cv.isContourConvex(front)
            or np.any(front < 0)
            or np.any(front >= m.shape[::-1])
        ):
            continue
        poly = np.zeros(m.shape, "uint8")
        cv.fillConvexPoly(poly, np.rint(points).astype("int32"), 1)
        if not (m & (poly == 1)).any():
            continue
        cv.fillConvexPoly(poly, np.rint(front).astype("int32"), 2)
        if not (m & (poly == 2)).any() or (m & (poly == 0)).any():
            continue
        score = (
            levels[i] - 0.14 * abs(span[i] - 0.95) - 0.2 * abs(along[i].mean() - 0.5)
        )
        options.append((score, front))
    require(options, "No supported base under the complete mask")
    front = max(options, key=lambda r: r[0])[1]
    return front, rail


def scene(o, m):
    lines = segments(o, m)
    candidates = sorted(
        rings(o, m),
        key=lambda r: cv.contourArea(xy(UNIT, r[0]).astype("f")) / m.size
        - 0.55 * r[1]["reprojection"],
        reverse=True,
    )
    require(candidates, "No closed octagonal frame")
    tried = []
    reason = "Unsupported repeat"
    for h, info in candidates:
        outline0 = xy(UNIT, h)
        if any(
            np.linalg.norm(outline0 - q, axis=1).mean() < 0.014 * min(m.shape)
            for q in tried
        ):
            continue
        tried.append(outline0)
        if len(tried) > 4:
            break
        try:
            H, n, scores = align(o, m, h.copy())
            require(n in (4, 8), "Unsupported polygon motif")
            H, support = outline(o, m, H)
            lid = xy(UNIT, H)
            front, rail = wall(H, lines, m)
            info.update(
                order=n,
                angle_scores=scores,
                center=H[:2, 2],
                orientation=H,
                outer_support=support,
                rail=rail,
            )
            return lid, front, H, info
        except ValueError as ex:
            reason = str(ex)
    raise ValueError(reason)


def adjacent(H, front):
    # Recover translation between two parallel planes in homogeneous coordinates.
    top = np.c_[UNIT, np.ones(8)] @ H.T
    a, b = top[[7, 6]]
    left, right = front[[3, 2]]
    dz = ((b[0] - a[0]) - right[0] * b[2] + left[0] * a[2]) / (right[0] - left[0])
    shift = np.mean(front[[3, 2]] * (top[[7, 6], 2:] + dz) - top[[7, 6], :2], axis=0)
    bottom = (top[:, :2] + shift) / (top[:, 2:] + dz)
    lid = top[:, :2] / top[:, 2:]
    return [
        np.float32([lid[i], lid[j], bottom[j], bottom[i]]) for i, j in [(0, 7), (6, 5)]
    ]


def detect(o, m):
    lid, front, H, log = scene(o, m)
    n = log["order"]
    face = dict(id="lid", corners=lid.tolist())
    opts = []
    for phase in np.linspace(0, 2 * np.pi / n, 48, endpoint=False):
        angles = np.arange(n) * 2 * np.pi / n + phase
        pts = xy(0.56 * np.c_[np.cos(angles), np.sin(angles)], H)
        i, j = np.rint(pts).astype(int).T
        if min(i.min(), j.min()) < 0 or i.max() >= m.shape[1] or j.max() >= m.shape[0]:
            continue
        seen = np.where(~m[j, i])[0]
        if len(seen) >= 4:
            opts.append((len(seen), seen, pts[seen]))
    require(opts, "Not enough visible landmarks")
    _, indices, anchors = max(opts, key=lambda x: x[0])
    face["motif"] = dict(
        order=n, indices=indices.tolist(), anchors=anchors.tolist(), band=[20, 118]
    )
    sm = np.zeros_like(m, "uint8")
    cv.fillConvexPoly(sm, np.rint(front).astype("int32"), 1)
    count, labels = cv.connectedComponents(sm * np.uint8(m))
    routes = []
    for tag in range(1, count):
        y, x = np.where(labels == tag)
        routes.append(
            dict(
                at=[int(x[len(y) // 2]), int(y[len(y) // 2])],
                primary=dict(kind="mirror_x"),
            )
        )
    require(routes, "No front mask")
    spec = dict(
        size=list(m.shape[::-1]),
        faces=[face, dict(id="front", corners=front.tolist(), routes=routes)],
    )
    plans, owner, area = prepare(spec, m, None)
    for p in plans:
        p["face"]["method"] = "supported_projective_rings"
    plans[0]["sym"].update(
        method="visible_sector_alignment",
        plane_px=(H @ np.diag([0.0056, 0.0056, 1])).tolist(),
        center_xy=H[:2, 2].tolist(),
    )
    return plans, owner, area, adjacent(H, front), log
