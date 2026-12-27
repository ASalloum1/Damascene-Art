"""Conservative studio-outline fallback. Work exclusively on the masked view."""

import numpy as np, cv2 as cv
from auto_face import polygon, ordered, rectify
from face_v3.plane import fit
from inlay.limit import classify


def cross(a, b):
    x = (b[1] - a[1]) / (a[0] - b[0])
    return np.float32([x, a[0] * x + a[1]])


def rectangle(p, seg, w):
    l, t, r, u, v, z = np.roll(p, 1 - np.argmin(p[:, 1]), axis=0)

    def robust(anchor, sign):
        dx, dy = (seg[:, 1] - seg[:, 0]).T
        slopes = dy / (dx + 1.0e-6)
        inter = seg[:, 0, 1] + slopes * (anchor[0] - seg[:, 0, 0])
        offset = inter - anchor[1]
        sel = (
            (slopes * sign > 0.16)
            & (slopes * sign < 2)
            & (abs(offset) < 0.05 * w)
            & ((seg.mean(1)[:, 0] - anchor[0]) * sign > 0.03 * w)
        )
        candidates = slopes[sel]
        weights = np.abs(dx[sel])
        if len(candidates) < 3:
            return
        q = np.sum(weights * (abs(candidates[:, None] - candidates) < 0.026), axis=1)
        subset = abs(candidates - candidates[q.argmax()]) < 0.026
        if subset.sum() < 3 or q.max() < 0.5 * w:
            return
        slope = np.average(candidates[subset], weights=weights[subset])
        return np.array([slope, anchor[1] - slope * anchor[0]])

    a = robust(l, 1)
    b = robust(r, -1)
    if a is None or b is None:
        return
    j = cross(a, b)
    if (
        r[0] - l[0] < 0.86 * w
        or min(l[1], r[1]) - t[1] < 0.075 * w
        or min(u[1] - r[1], z[1] - l[1]) < 0.055 * w
        or abs(j[0] - v[0]) > 0.075 * w
        or not (max(l[1], r[1]) + 0.11 * w < j[1] < v[1] - 0.055 * w)
    ):
        return
    return [
        np.float32([l, t, r, j]),
        np.float32([l, j, v, z]),
        np.float32([j, r, u, v]),
    ]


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
    if len(p) != 6 or w < 0.45 * g.shape[1] or cv.contourArea(p) < 0.18 * g.size:
        return
    seg = cv.createLineSegmentDetector(0).detect(g)[0]
    if seg is None:
        return
    seg = seg.reshape(-1, 2, 2)
    seg = seg[np.linalg.norm(seg[:, 0] - seg[:, 1], axis=1) > 0.047 * w]
    if not len(seg):
        return
    samples = np.linspace(seg[:, 0], seg[:, 1], 25).astype("f")
    seg = seg[
        (cv.remap(np.uint8(visible), samples, None, cv.INTER_NEAREST) > 0).mean(0)
        > 0.85
    ]
    faces = rectangle(p, seg, w)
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
