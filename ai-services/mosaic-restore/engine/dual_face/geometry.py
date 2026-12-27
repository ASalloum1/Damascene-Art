"""Two visible quadrilateral surfaces of a closed rectangular wooden box.
Find a shared physical edge before assigning any damage pixels.
"""

import cv2 as cv, numpy as np, json
from pathlib import Path

cfg = json.loads(Path(__file__).with_name("config.json").read_text())


def project(T, p):
    return cv.perspectiveTransform(np.float32(p).reshape(-1, 1, 2), T)[:, 0]


def line(a, b):
    v = np.array(b) - a
    q = np.array([-v[1], v[0]], float) / np.linalg.norm(v)
    return np.r_[q, -q @ a]


def intersect(L, K):
    p = np.cross(L, K)
    if abs(p[2]) < 1.0e-6:
        raise ValueError("parallel lines")
    return p[:2] / p[2]


def fit_segment(a, b, pts):
    L = line(a, b)
    d = b - a
    t = (pts - a) @ d / (d @ d)
    select = (
        (t > 0.08)
        & (t < 0.92)
        & (abs(pts @ L[:2] + L[2]) < max(5, 0.07 * np.linalg.norm(d)))
    )
    if select.sum() < 12:
        return L
    u, v, x, y = cv.fitLine(
        np.float32(pts[select]), cv.DIST_HUBER, 0, 0.01, 0.01
    ).ravel()
    return np.array([-v, u, v * x - u * y], float)


def crossbar(a, b, edge, valid, axis, window, kind):
    # Search near an outline edge, using distributed, unmasked gradient support.
    t = np.linspace(0.035, 0.965, 201).astype("f")
    span = np.linalg.norm(b - a)
    base = a + (b - a) * t[:, None]
    steps = max(3, int(window * 2))
    offset = np.arange(-steps, steps + 1) * 0.5
    slope = np.arange(-0.055, 0.0551, max(0.002, 1.0 / span))
    dy = (offset[:, None, None] + slope[None, :, None] * span * (t - 0.5)).reshape(
        -1, len(t)
    )
    pts = np.float32(base[None, :, :] + dy[..., None] * axis)
    power = cv.remap(edge, pts, None, cv.INTER_LINEAR)
    ok = cv.remap(np.float32(valid), pts, None, cv.INTER_LINEAR) > 0.999
    value = np.minimum(power / 17, 1) * ok
    # A long rail must have evidence away from the image center as well.
    cost = value.sum(1) / np.maximum(1, ok.sum(1))
    cost -= 0.17 * (abs(dy[:, 0]) + abs(dy[:, -1])) / window
    cost[ok.mean(1) < cfg["min_visible"]] = -10
    if kind == "bottom":
        # A recessed base can be above protruding feet. Favour the transition to exterior.
        tail = cv.remap(
            edge, np.float32(pts + axis * max(4, span * 0.013)), None, cv.INTER_LINEAR
        )
        cost -= 0.22 * np.mean(np.minimum(tail / 13, 1), axis=1)
    idx = int(cost.argmax())
    if cost[idx] < 0.15:
        return line(a, b)
    return line(pts[idx, 0], pts[idx, -1])


def checks(q, dist, valid):
    t = np.linspace(0.04, 0.96, 100)[None, :, None]
    p = np.float32(q[:, None] * (1 - t) + np.roll(q, -1, axis=0)[:, None] * t)
    v = cv.remap(np.float32(valid), p, None, cv.INTER_LINEAR) > 0.99
    d = cv.remap(dist, p, None, cv.INTER_LINEAR, borderValue=999)
    hit = ((d < max(2.8, 0.005 * max(dist.shape))) & v).sum(1) / np.maximum(1, v.sum(1))
    return hit, v.mean(1)


def proposals(photo, mask):
    scale = min(1.0, cfg["max_side"] / max(mask.shape))
    h, w = np.int32(np.rint(np.array(mask.shape) * scale))
    ratio = np.array(mask.shape[::-1]) / [w, h]
    img = photo.copy()
    img[mask] = 127
    g = cv.GaussianBlur(
        cv.resize(
            cv.cvtColor(img, cv.COLOR_BGR2GRAY), (w, h), interpolation=cv.INTER_AREA
        ),
        (5, 5),
        1,
    )
    lost = cv.resize(np.float32(mask), (w, h), interpolation=cv.INTER_AREA) > 0
    valid = cv.dilate(np.uint8(lost), np.ones((9, 9), "uint8")) == 0
    edges = cv.Canny(g, 22, 55)
    edges[~valid] = 0
    dist = cv.distanceTransform(np.uint8(edges == 0), cv.DIST_L2, 5)
    gx, gy = (cv.Sobel(g, cv.CV_32F, i, 1 - i, scale=0.125) for i in [1, 0])
    for factor in [0.009, 0.017, 0.027]:
        d = 2 * int(max(h, w) * factor / 2) + 1
        closed = cv.morphologyEx(edges, cv.MORPH_CLOSE, np.ones((d, d), "uint8"))
        contours = cv.findContours(closed, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE)[0]
        for contour in sorted(contours, key=cv.contourArea, reverse=True)[:5]:
            hull = cv.convexHull(contour)
            if cv.contourArea(hull) < cfg["min_area"] * w * h:
                continue
            field = np.zeros_like(g)
            cv.fillConvexPoly(field, hull, 1)
            pts = cv.findContours(field, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE)[0][0][
                :, 0
            ].astype(float)
            perimeter = cv.arcLength(hull, True)
            for eps in [0.006, 0.009, 0.012, 0.016, 0.02, 0.025, 0.03]:
                poly = cv.approxPolyDP(hull, eps * perimeter, True)[:, 0].astype(float)
                if len(poly) != 6:
                    continue
                for i in range(3):
                    a, b = poly[[i, i + 3]]
                    if a[0] > b[0]:
                        a, b = b, a
                    width = np.linalg.norm(b - a)
                    if width < cfg["min_width"] * w or abs(a[1] - b[1]) > 0.48 * width:
                        continue
                    tangent = (b - a) / width
                    normal = np.array([-tangent[1], tangent[0]])
                    local = (poly - a) @ normal
                    if (local < -cfg["min_plane_depth"] * width).sum() != 2 or (
                        local > cfg["min_plane_depth"] * width
                    ).sum() != 2:
                        continue

                    def ordered(test):
                        p = poly[test]
                        return p[np.argsort(p @ tangent)]

                    tl, tr = ordered(local < -1)
                    bl, br = ordered(local > 1)
                    if min((tr - tl) @ tangent, (br - bl) @ tangent) < width * 0.32:
                        continue
                    if (
                        max(abs((tr - tl) @ normal), abs((br - bl) @ normal))
                        > width * 0.16
                    ):
                        continue
                    if (
                        min((a - tl) @ normal, (b - tr) @ normal)
                        < min((bl - a) @ normal, (br - b) @ normal) * 0.50
                    ):
                        continue
                    side = [
                        fit_segment(p, q, pts)
                        for p, q in [(tl, a), (tr, b), (a, bl), (b, br)]
                    ]
                    edge = np.abs(gx * normal[0] + gy * normal[1]).astype("f")
                    rear = crossbar(tl, tr, edge, valid, normal, 0.032 * width, "top")
                    joint = crossbar(a, b, edge, valid, normal, 0.018 * width, "joint")
                    lower = crossbar(
                        bl, br, edge, valid, normal, 0.073 * width, "bottom"
                    )
                    try:
                        p, q, r, s = side
                        l, m = intersect(joint, p), intersect(joint, q)
                        ll, mm = intersect(joint, r), intersect(joint, s)
                        if (
                            max(np.linalg.norm(l - ll), np.linalg.norm(m - mm))
                            > 0.045 * width
                        ):
                            continue
                        l = (l + ll) / 2
                        m = (m + mm) / 2
                        lid = np.array([intersect(p, rear), intersect(q, rear), m, l])
                        front = np.array(
                            [l, m, intersect(s, lower), intersect(r, lower)]
                        )
                    except ValueError:
                        continue
                    values = []
                    resolution = []
                    for plane in [lid, front]:
                        if (
                            not cv.isContourConvex(np.float32(plane))
                            or np.any(plane < -0.015 * width)
                            or np.any(plane > [w + width * 0.015, h + width * 0.015])
                        ):
                            break
                        hit, vis = checks(plane, dist, valid)
                        if min(hit) < cfg["min_edge"] or min(vis) < cfg["min_visible"]:
                            break
                        values.extend(hit)
                        resolution.append(
                            dict(edge_support=hit.tolist(), visible=vis.tolist())
                        )
                    if len(resolution) != 2:
                        continue
                    rating = float(
                        np.mean(values)
                        + 0.18 * min(values)
                        + 0.15 * cv.contourArea(hull) / (w * h)
                    )
                    yield rating, [
                        (x + 0.5) * ratio - 0.5 for x in (lid, front)
                    ], resolution
                break


def detect(photo, mask):
    if (
        photo.ndim != 3
        or photo.shape[:2] != mask.shape
        or mask.dtype != bool
        or min(mask.shape) < 96
    ):
        raise ValueError("bad input")
    options = sorted(proposals(photo, mask), key=lambda o: -o[0])
    if not options:
        return None
    score, pair, ev = options[0]
    if any(
        score - s < 0.02
        and np.max(np.linalg.norm(np.array(pair) - q, axis=2)) > 0.08 * max(mask.shape)
        for s, q, _ in options[1:]
    ):
        return None
    return dict(
        lid=np.float32(pair[0]),
        front=np.float32(pair[1]),
        score=score,
        checks=ev,
        candidates=len(options),
    )


def assign(mask, geom, tolerance=True):
    labels = np.zeros_like(mask, "uint8")
    if geom is None:
        return labels
    # Clip against both polygons. A shared-edge pixel belongs to the lid exactly once.
    for i, n in enumerate(["lid", "front"], 1):
        poly = (
            cv.fillConvexPoly(np.zeros_like(labels), np.int32(np.rint(geom[n])), 1) > 0
        )
        labels[mask & poly & (labels == 0)] = i
    # Resolve small rasterization errors only for nearly fully claimed components.
    if tolerance and np.any(mask & (labels == 0)):
        count, parts, stats, _ = cv.connectedComponentsWithStats(mask.astype("uint8"))
        radius = max(1.0, 0.002 * max(mask.shape))
        for i in [1, 2]:
            counts = np.bincount(parts[labels == i], minlength=count)
            owned = counts >= 0.99 * stats[:, cv.CC_STAT_AREA]
            owned[0] = False
            near = cv.distanceTransform(np.uint8(labels != i), cv.DIST_L2, 5) <= radius
            labels[mask & (labels == 0) & owned[parts] & near] = i
    return labels
