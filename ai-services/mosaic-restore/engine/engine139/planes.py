"""Conservative studio-outline fallback. Work exclusively on the masked view."""

import numpy as np, cv2 as cv
from auto_face import polygon, ordered, rectify
from face_v3.plane import fit
from inlay.limit import classify


def rails(seg, anchor, sign, width):
    dx, dy = (seg[:, 1] - seg[:, 0]).T
    slopes = dy / (dx + 1.0e-6)
    intercept = seg[:, 0, 1] + slopes * (anchor[0] - seg[:, 0, 0])
    offset = abs(intercept - anchor[1])
    ok = (
        (sign * slopes > 0.16)
        & (sign * slopes < 2)
        & (offset < 0.023 * width)
        & ((seg.mean(1)[:, 0] - anchor[0]) * sign > 0.03 * width)
    )
    for i in np.argsort(offset - 0.024 * abs(dx)):
        if ok[i]:
            yield np.array([slopes[i], intercept[i] - slopes[i] * anchor[0]])


def cross(a, b):
    x = (b[1] - a[1]) / (a[0] - b[0])
    return np.float32([x, a[0] * x + a[1]])


def rectangle(p, seg, w):
    l, t, r, u, v, z = np.roll(p, 1 - np.argmin(p[:, 1]), axis=0)
    if (
        r[0] - l[0] < 0.86 * w
        or min(l[1], r[1]) - t[1] < 0.075 * w
        or min(u[1] - r[1], z[1] - l[1]) < 0.055 * w
    ):
        return
    for a in rails(seg, l, 1, w):
        for b in rails(seg, r, -1, w):
            j = cross(a, b)
            if (
                abs(j[0] - v[0]) < 0.075 * w
                and max(l[1], r[1]) + 0.11 * w < j[1] < v[1] - 0.055 * w
            ):
                lid = np.float32([l, t, r, j])
                return [lid, np.float32([l, j, v, z]), np.float32([j, r, u, v])]


def octagon(p, seg, w):
    if len(p) == 10:
        p = p[[0, 1, 2, 4, 5, 6, 7, 9]]
    if not (
        0.18 * w < p[1, 0] - p[0, 0] < 0.6 * w
        and p[2, 0] > p[1, 0]
        and p[7, 0] < p[0, 0]
    ):
        return
    # Match three connected, near-facing lengths of the upper rim.
    sides = seg[np.arange(len(seg))[:, None], np.argsort(seg[:, :, 0], axis=1)]
    a, b = sides[:, 0], sides[:, 1]
    slope = (b[:, 1] - a[:, 1]) / (b[:, 0] - a[:, 0] + 1e-6)
    mid = (a + b) * 0.5
    ok = (mid[:, 1] < p[4:6, 1].mean() - 0.12 * w) & (
        mid[:, 1] > p[[2, 7], 1].mean() + 0.055 * w
    )
    left = ok & (slope > 0.32) & (slope < 1.6) & (a[:, 0] < p[:, 0].min() + 0.15 * w)
    right = ok & (slope < -0.32) & (slope > -1.6) & (b[:, 0] > p[:, 0].max() - 0.15 * w)
    center = (
        ok
        & (abs(slope) < 0.22)
        & (b[:, 0] - a[:, 0] > 0.25 * w)
        & (abs(mid[:, 0] - p[:, 0].mean()) < 0.09 * w)
    )
    choices = []

    def line(i):
        return np.array([slope[i], a[i, 1] - slope[i] * a[i, 0]])

    for i in np.flatnonzero(center):
        for j in np.flatnonzero(left & (np.linalg.norm(b - a[i], axis=1) < 0.05 * w)):
            for k in np.flatnonzero(
                right & (np.linalg.norm(a - b[i], axis=1) < 0.05 * w)
            ):
                q = p.copy()
                q[3:7] = [b[k], cross(line(k), line(i)), cross(line(j), line(i)), a[j]]
                if cv.isContourConvex(q) and max(abs(q[3:7, 0] - p[3:7, 0])) < 0.09 * w:
                    cost = (
                        mid[i, 1]
                        + 0.75 * (a[j, 0] - p[:, 0].min() + p[:, 0].max() - b[k, 0])
                        + 1.1
                        * (np.linalg.norm(b[j] - a[i]) + np.linalg.norm(a[k] - b[i]))
                    )
                    choices.append((cost, q))
    if choices:
        return [min(choices, key=lambda item: item[0])[1]]


def geometry(photo, mask):
    g = cv.cvtColor(photo, cv.COLOR_BGR2GRAY)
    g[mask] = 127
    visible = cv.dilate(np.uint8(mask), np.ones((9, 9), "uint8")) == 0
    e = cv.Canny(g, 45, 115)
    e[~visible] = 0
    pts = cv.findNonZero(e)
    if pts is None or len(pts) < 200:
        return
    hull = cv.convexHull(pts)
    p = ordered(cv.approxPolyDP(hull, cv.arcLength(hull, True) * 0.014, True)[:, 0])
    w = np.ptp(p[:, 0])
    if (
        len(p) not in [6, 8, 10]
        or w < 0.45 * g.shape[1]
        or cv.contourArea(p) < 0.18 * g.size
    ):
        return
    seg = cv.createLineSegmentDetector(0).detect(g)[0]
    if seg is None:
        return
    seg = seg.reshape(-1, 2, 2)
    seg = seg[np.linalg.norm(seg[:, 0] - seg[:, 1], axis=1) > 0.105 * w]
    if not len(seg):
        return
    samples = np.linspace(seg[:, 0], seg[:, 1], 25).astype("f")
    seg = seg[
        (cv.remap(np.uint8(visible), samples, None, cv.INTER_NEAREST) > 0).mean(0)
        > 0.85
    ]
    faces = rectangle(p, seg, w) if len(p) == 6 else octagon(p, seg, w)
    if not faces:
        return
    dist = cv.distanceTransform(np.uint8(e == 0), cv.DIST_L2, 5)
    regions = []
    reports = []
    for name, q in zip(["lid", "left", "right"], faces):
        if not cv.isContourConvex(q) or cv.contourArea(q) < 0.025 * g.size:
            return
        coords = np.linspace(q, np.roll(q, -1, 0), 160)[5:-5].astype("f")
        seen = cv.remap(np.uint8(visible), coords, None, cv.INTER_NEAREST) > 0
        hit = (cv.remap(dist, coords, None, cv.INTER_LINEAR) < max(4, 0.007 * w)) & seen
        support = hit.sum(0) / np.maximum(1, seen.sum(0))
        if min(seen.mean(0)) < 0.2 or support.mean() < 0.68 or min(support) < 0.24:
            return
        if len(q) == 4:
            f = rectify(q)
            if f is None:
                return
            H, size, err = f
        else:
            f = fit(q)
            if f is None or f[1] > 0.04:
                return
            M, err = f
            s = int(np.clip(np.sqrt(cv.contourArea(q)), 200, 1500))
            size = (s, s)
            H = (
                np.array(
                    [
                        [(s - 1) / 2, 0, (s - 1) / 2],
                        [0, (s - 1) / 2, (s - 1) / 2],
                        [0, 0, 1],
                    ]
                )
                @ M
            )
        z = q @ H[2, :2] + H[2, 2]
        if z.min() <= 0 or max(z) > 3 * min(z):
            return
        field = polygon(mask.shape, q)
        regions.append(field)
        reports.append(
            dict(
                name=name,
                status="detected",
                whole_box_eligibility="unknown",
                method="linked_visible_rims",
                corners=q.tolist(),
                side_count=len(q),
                image_size=list(g.shape[::-1]),
                rectified_size=list(size),
                image_to_face=H.tolist(),
                face_to_image=np.linalg.inv(H).tolist(),
                fit_error_fraction=float(err),
                edge_support=support.tolist(),
                visible_fraction=seen.mean(0).tolist(),
                ranking_score=float(support.mean()),
            )
        )
    return regions, reports


def split(photo, mask):
    geo = geometry(photo, mask)
    if not geo:
        return None
    fields, faces = geo
    ids = np.zeros(mask.shape, "uint8")
    for i, field in enumerate(fields, 1):
        ids[mask & field & (ids == 0)] = i
    if np.any(mask & (ids == 0)):
        return None
    # A pixel belongs to only one face. Project area using the local Jacobian,
    # including a rim sensitivity margin on the denominator of each plane.
    upper = 0
    for i, (field, face) in enumerate(zip(fields, faces), 1):
        H = np.array(face["image_to_face"])
        y, x = np.where(field)
        weight = abs(np.linalg.det(H)) / abs(H[2, 0] * x + H[2, 1] * y + H[2, 2]) ** 3
        trim = cv.distanceTransform(np.uint8(field), cv.DIST_L2, 5)[y, x] > 0.06 * min(
            face["rectified_size"]
        )
        if not trim.any():
            return None
        loss = ids[y, x] == i
        face.update(
            mask_pixels=int(loss.sum()),
            mask_outside_face=int((mask & ~field).sum()),
            estimated_fraction=float(weight[loss].sum() / weight.sum()),
        )
        margin = cv.dilate(np.uint8(mask), np.ones((9, 9), np.uint8))[y, x] > 0
        fraction = min(1.0, float(weight[margin].sum() / weight[trim].sum()))
        face["sensitivity_upper"] = fraction
        upper = max(upper, fraction)
    return (
        ids,
        faces,
        dict(
            status=classify(0, upper),
            basis="synthetic_max_projected_face_bound",
            lower=0.0,
            upper=upper,
            other_loss_assumed_zero=True,
            estimated=True,
        ),
    )
