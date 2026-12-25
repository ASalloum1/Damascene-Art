"""Offline proposals for one planar decorated face. No paths or calibration inputs."""

import cv2 as cv
import numpy as np


def polygon(shape, p):
    field = np.zeros(shape, np.uint8)
    cv.fillConvexPoly(field, np.rint(p).astype(np.int32), 1)
    return field.astype(bool)


def ordered(p):
    p = np.float32(p)
    if cv.contourArea(p, oriented=True) < 0:
        p = p[::-1]
    # Start on the highest edge, proceeding clockwise in image coordinates.
    return np.roll(p, -np.argmin(p[:, 1] + np.roll(p[:, 1], -1)), axis=0).copy()


def hypotheses(gray, hidden):
    """Bridge occlusions for proposals only. High thresholds separate inlay from cloth."""
    seen = set()
    for cut in (135, 250, 390, 520, 670):
        edges = cv.Canny(gray, cut // 2, cut)
        edges[hidden] = 255
        for width in (5, 11):
            field = cv.morphologyEx(edges, cv.MORPH_CLOSE, np.ones((width, width), np.uint8))
            contours = cv.findContours(field, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE)[0]
            for c in sorted(contours, key=cv.contourArea, reverse=True)[:12]:
                if cv.contourArea(c) < 0.035 * gray.size:
                    break
                hull = cv.convexHull(c)
                if cv.contourArea(c) < 0.63 * cv.contourArea(hull):
                    continue
                perimeter = cv.arcLength(hull, True)
                for epsilon in (0.008, 0.015, 0.023, 0.034):
                    p = cv.approxPolyDP(hull, epsilon * perimeter, True)[:, 0]
                    if len(p) not in (4, 6, 8):
                        continue
                    p = ordered(p)
                    key = tuple(np.rint(p.ravel() / 4))
                    if key in seen or not valid(p, gray.shape):
                        continue
                    seen.add(key)
                    yield p


def valid(p, shape):
    if not np.isfinite(p).all() or not cv.isContourConvex(p):
        return False
    if np.min(p) < 1 or (p >= np.array(shape[::-1]) - 1).any():
        return False
    if not 0.04 < cv.contourArea(p) / np.prod(shape) < 0.94:
        return False
    delta = np.roll(p, -1, axis=0) - p
    lengths = np.linalg.norm(delta, axis=1)
    if min(lengths) < max(14, 0.037 * lengths.sum()):
        return False
    unit = delta / lengths[:, None]
    return np.max(np.abs((unit * np.roll(unit, 1, axis=0)).sum(1))) < 0.963


def bright_backdrop(gray, hidden):
    """Use silhouette evidence on a plain, light studio background."""
    margin = max(3, min(gray.shape) // 28)
    border = np.concatenate(
        [
            gray[:margin].ravel(),
            gray[-margin:].ravel(),
            gray[:, :margin].ravel(),
            gray[:, -margin:].ravel(),
        ]
    )
    background = np.median(border)
    if background < 200 or np.median(abs(border - background)) > 12:
        return
    field = np.uint8((gray < background - 35) | hidden)
    contours = cv.findContours(field, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)[0]
    if not contours:
        return
    hull = cv.convexHull(max(contours, key=cv.contourArea))
    p = ordered(cv.approxPolyDP(hull, 0.013 * cv.arcLength(hull, True), True)[:, 0])
    # The visible ends of a rim can touch the image border.
    p = np.clip(p, 1, np.array(gray.shape[::-1]) - 2).astype(np.float32)
    if len(p) in (4, 8):
        yield p
    if len(p) == 6 and abs(p[0, 1] - p[1, 1]) < 0.12 * np.ptp(p[:, 0]):
        if min(p[3:5, 1]) > max(p[[2, 5], 1]):
            yield p[[0, 1, 2, 5]]


def bevel_frame(p):
    """Extend alternating long sides of a chamfered rectangle to virtual corners."""
    lengths = np.linalg.norm(np.roll(p, -1, axis=0) - p, axis=1)
    start = int(lengths[1::2].sum() > lengths[::2].sum())
    pairs = np.roll(p, -start, axis=0).reshape(4, 2, 2)
    lines = np.cross(np.c_[pairs[:, 0], np.ones(4)], np.c_[pairs[:, 1], np.ones(4)])
    corners = np.cross(np.roll(lines, 1, axis=0), lines)
    if np.min(np.abs(corners[:, 2])) < 1e-5:
        return None
    quad = np.float32(corners[:, :2] / corners[:, 2:])
    if not cv.isContourConvex(quad) or not 1.02 < cv.contourArea(quad) / cv.contourArea(p) < 1.55:
        return None
    fit = rectify(quad)
    if fit is None:
        return None
    H, size, _ = fit
    q = cv.perspectiveTransform(p[:, None], H)[:, 0]
    # Opposite corners must coincide after a half turn in the rectified plane.
    error = np.linalg.norm(q + np.roll(q, 4, axis=0) - (np.array(size) - 1), axis=1).max() / max(
        size
    )
    return H, size, float(error)


def rectify(p):
    """Image-to-face transform, assuming a rectangle or a regular even polygon."""
    if len(p) == 8:
        return bevel_frame(p)
    if len(p) == 4:
        lengths = np.linalg.norm(np.roll(p, -1, axis=0) - p, axis=1)
        w, h = np.clip(np.rint([lengths[::2].mean(), lengths[1::2].mean()]), 16, 1600).astype(int)
        dst = np.float32([[0, 0], [w - 1, 0], [w - 1, h - 1], [0, h - 1]])
        H = cv.getPerspectiveTransform(np.float32(p), dst)
    else:
        ang = (np.arange(len(p)) - 0.5) * 2 * np.pi / len(p) - np.pi / 2
        xy = np.stack([np.cos(ang), np.sin(ang)], axis=1)
        dst = np.float32((xy - xy.min(0)) * np.clip(np.sqrt(cv.contourArea(p)) * 0.56, 32, 800))
        w, h = np.ceil(dst.max(0)).astype(int) + 1
        H, _ = cv.findHomography(p, dst, 0)
    if H is None or not np.isfinite(H).all() or abs(np.linalg.det(H)) < 1e-10:
        return None
    fit = cv.perspectiveTransform(p[:, None], H)[:, 0]
    error = np.linalg.norm(fit - dst, axis=1).max() / max(w, h)
    z = p @ H[2, :2] + H[2, 2]
    if z.min() * z.max() <= 0 or np.abs(z).max() > 5 * np.abs(z).min():
        return None
    return H, (int(w), int(h)), float(error)


def oblique_lids(p, segments):
    """Split a projected box silhouette using two meeting rim lines of its top face."""
    if len(p) not in (4, 6) or segments is None:
        return
    q = np.roll(p, 1 - np.argmin(p[:, 1]), axis=0)
    left, top, right = q[:3]
    span = right[0] - left[0]
    if (
        span < 0.85 * np.ptp(q[:, 0])
        or min(left[1], right[1]) - top[1] < 0.11 * span
        or abs(left[1] - right[1]) > 0.28 * span
    ):
        return
    seg = segments.reshape(-1, 2, 2)
    d = seg[:, 1] - seg[:, 0]
    size = np.linalg.norm(d, axis=1)
    u = d / np.maximum(size[:, None], 1e-4)
    lines = np.column_stack([-u[:, 1], u[:, 0], u[:, 1] * seg[:, 0, 0] - u[:, 0] * seg[:, 0, 1]])

    def rim(anchor, direction):
        dist = np.abs(lines @ np.r_[anchor, 1.0])
        off = (seg.mean(1)[:, 0] - anchor[0]) * direction
        ok = (
            (dist < 0.031 * span)
            & (size > 0.105 * span)
            & (off > 0.03 * span)
            & (off < 0.58 * span)
            & (direction * u[:, 0] * u[:, 1] > 0.16)
        )
        ids = np.where(ok)[0]
        ranked = sorted(ids, key=lambda i: dist[i] - 0.07 * size[i])
        return [lines[i] for i in ranked[:5]]

    seen = set()
    for a in rim(left, 1):
        for b in rim(right, -1):
            v = np.cross(a, b)
            if abs(v[2]) < 0.16:
                continue
            bottom = v[:2] / v[2]
            if not (
                left[0] + 0.18 * span < bottom[0] < right[0] - 0.18 * span
                and max(left[1], right[1]) + 0.09 * span < bottom[1] < q[:, 1].max() + 0.02 * span
            ):
                continue
            key = tuple(np.rint(bottom / 6))
            if key not in seen:
                seen.add(key)
                yield ordered(np.float32([left, top, right, bottom]))


class Evidence:
    def __init__(self, gray, hidden):
        self.hidden = hidden
        self.gx = cv.Sobel(gray, cv.CV_32F, 1, 0)
        self.gy = cv.Sobel(gray, cv.CV_32F, 0, 1)
        self.mag = cv.magnitude(self.gx, self.gy)
        self.mag[hidden] = 0
        self.texture = cv.blur(np.minimum(self.mag / 320.0, 1.0), (11, 11))
        self.shape = gray.shape

    def sides(self, a, b, offsets):
        d = b - a
        n = np.float32([-d[1], d[0]]) / np.linalg.norm(d)
        t = np.linspace(0.035, 0.965, 100, dtype=np.float32)[None, :]
        shift = offsets[:, :1] * (1 - t) + offsets[:, 1:] * t
        x = a[0] + d[0] * t + n[0] * shift
        y = a[1] + d[1] * t + n[1] * shift

        def sample(amount):
            return (
                np.clip(np.rint(y + n[1] * amount).astype(int), 0, self.shape[0] - 1),
                np.clip(np.rint(x + n[0] * amount).astype(int), 0, self.shape[1] - 1),
            )

        at = sample(0)
        vis = ~self.hidden[at]
        support = np.zeros_like(x)
        for step in (-1, 0, 1):
            idx = sample(step)
            dot = np.abs(self.gx[idx] * n[0] + self.gy[idx] * n[1])
            strength = np.minimum(self.mag[idx] / 125, 1.0)
            support = np.maximum(
                support, strength * (dot / np.maximum(self.mag[idx], dot + 1e-5)) ** 6
            )
        ratio = (support * vis).sum(1) / np.maximum(1, vis.sum(1))
        # Prefer an edge separating a detailed panel from its surroundings.
        radius = np.clip(min(self.shape) * 0.024, 6, 22)
        contrast = np.zeros_like(ratio)
        for k in (0.5, 1.0, 1.5):
            inside, outside = sample(k * radius), sample(-k * radius)
            ok = vis & ~self.hidden[inside] & ~self.hidden[outside]
            contrast += (
                ((self.texture[inside] - self.texture[outside]) * ok).sum(1)
                / np.maximum(1, ok.sum(1))
                / 3
            )
        return ratio, contrast, vis.mean(1), n

    def snap(self, p, outer=False, finish=False):
        span = np.clip(np.sqrt(cv.contourArea(p)) * 0.05, 5, 30)
        grid = np.linspace(-span, span * 0.6, 17, dtype=np.float32)
        if finish:
            span = np.clip(np.sqrt(cv.contourArea(p)) * 0.038, 4, 42)
            grid = (
                np.linspace(-span, span * 0.12, 21, dtype=np.float32)
                if len(p) == 4
                else np.linspace(-0.18 * span, 0.64 * span, 21, dtype=np.float32)
            )
        offsets = np.array(np.meshgrid(grid, grid)).reshape(2, -1).T
        lines = []
        for a, b in zip(p, np.roll(p, -1, axis=0)):
            r, c, v, n = self.sides(a, b, offsets)
            score = r + 0.55 * c - 0.08 * np.abs(offsets[:, 0] - offsets[:, 1]) / span
            if outer:
                score -= 0.46 * offsets.mean(1) / span
            if finish:
                slope = np.abs(offsets[:, 0] - offsets[:, 1]) / span
                if len(p) == 4:
                    score = (
                        np.minimum(r, 0.75) + 0.32 * c - 0.37 * offsets.mean(1) / span - 0.1 * slope
                    )
                    score[(r < 0.54) | (c < -0.02)] = -1
                else:
                    score = r + 0.62 * c - 0.14 * slope - 0.10 * np.abs(offsets.mean(1)) / span
            score[v < 0.22] = -1
            da, db = offsets[np.argmax(score)] if max(score) > 0.3 else (0.0, 0.0)
            line = np.cross(np.r_[a + n * da, 1.0], np.r_[b + n * db, 1.0])
            lines.append(line)
        q = np.cross(np.roll(lines, 1, axis=0), lines)
        if np.min(np.abs(q[:, 2])) < 1e-4:
            return None
        return np.float32(q[:, :2] / q[:, 2:])

    def measure(self, p):
        values = [
            self.sides(a, b, np.zeros((1, 2), np.float32))[:3]
            for a, b in zip(p, np.roll(p, -1, axis=0))
        ]
        r, c, v = np.array(values)[:, :, 0].T
        return r, c, v


def split_side(gray, mask, corners):
    """Look for a rim separating a decorated panel and a much smoother side wall."""
    dst = np.float32([[0, 0], [499, 0], [499, 499], [0, 499]])
    T = cv.getPerspectiveTransform(corners, dst)
    img = cv.warpPerspective(gray, T, (500, 500))
    lost = cv.warpPerspective(mask.astype(np.float32), T, (500, 500)) > 0
    exclude = cv.dilate(lost.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    solutions = []
    for k in range(4):
        rotated, hidden = np.rot90(img, k), np.rot90(exclude, k)
        ev = Evidence(np.ascontiguousarray(rotated), hidden)

        def band(start, stop):
            keep = ~hidden[start:stop, 20:-20]
            return ev.texture[start:stop, 20:-20][keep].mean() if keep.mean() > 0.50 else 0.0

        rim = band(450, 490)
        if rim <= 0 or rim > 0.55 * band(270, 365) or rim > 0.65 * band(10, 55):
            continue
        offsets = np.stack(np.meshgrid(np.arange(300, 441, 2), np.arange(-18, 19, 3)), axis=-1)
        offsets = np.float32(offsets.reshape(-1, 2))
        offsets[:, 1] += offsets[:, 0]
        r, _, v, _ = ev.sides(np.float32([0, 0]), np.float32([499, 0]), offsets)
        r[v < 0.72] = 0
        if max(r) < 0.84:
            continue
        index = int(np.argmax(r))
        y0, y1 = offsets[index]
        y = int((y0 + y1) / 2)
        if band(y + 14, 490) >= 0.6 * band(y - 85, y - 10) or lost[int(min(y0, y1)) :].any():
            continue
        q = dst.copy()
        q[3, 1], q[2, 1] = y0, y1
        back = cv.getPerspectiveTransform(dst, np.roll(corners, -k, axis=0))
        candidate = cv.perspectiveTransform(q[:, None], back)[:, 0]
        solutions.append(np.roll(candidate, k, axis=0))
    return solutions


def detect(photo, mask):
    if photo.ndim != 3 or mask.shape != photo.shape[:2] or not mask.any():
        raise ValueError("Supply a nonempty binary mask matching the image")
    mask = mask.astype(bool)
    if min(mask.shape) < 32:
        raise ValueError("Image too small for boundary detection")
    full = cv.cvtColor(photo, cv.COLOR_BGR2GRAY)
    full[mask] = 127
    scale = min(1.0, 960 / max(mask.shape))
    gray = cv.resize(full, None, fx=scale, fy=scale, interpolation=cv.INTER_AREA)
    lost = cv.resize(mask.astype(np.float32), gray.shape[::-1], interpolation=cv.INTER_AREA) > 0
    hidden = cv.dilate(lost.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
    evidence = Evidence(gray, hidden)
    candidates = []
    segments = cv.createLineSegmentDetector().detect(gray)[0]
    if segments is not None:
        line = segments.reshape(-1, 2, 2)
        samples = np.rint(np.linspace(line[:, 0], line[:, 1], 11)).astype(int)
        # LSD can return a fractional endpoint whose rounded pixel is outside the frame.
        inside = ((samples >= 0) & (samples < np.array(gray.shape[::-1]))).all(axis=(0, 2))
        samples = samples[:, inside]
        segments = segments[inside][~hidden[samples[:, :, 1], samples[:, :, 0]].any(0)]
    proposals = list(bright_backdrop(gray, hidden))
    for outline in hypotheses(gray, hidden):
        proposals.append(outline)
        proposals.extend(oblique_lids(outline, segments))
    for initial in proposals:
        if not valid(initial, gray.shape):
            continue
        if lost[~polygon(gray.shape, initial)].sum() > 0.2 * lost.sum():
            continue
        angled = len(initial) == 4 and abs(initial[0, 1] - initial[1, 1]) > 0.15 * np.ptp(
            initial[:, 0]
        )
        variants = [initial, evidence.snap(initial)]
        if not angled:
            variants.append(evidence.snap(initial, True))
        for p in variants:
            if p is None or not valid(p, gray.shape):
                continue
            field = polygon(gray.shape, p)
            spill = lost[~field].sum() / max(1, lost.sum())
            if spill > 0.06 or lost[field].mean() > 0.86:
                continue
            geom = rectify(p)
            if geom is None or geom[2] > 0.065:
                continue
            r, c, v = evidence.measure(p)
            if min(v) < 0.18 or min(r) < 0.22 or r.mean() < 0.49 or c.mean() < 0.035:
                continue
            score = (
                0.53 * r.mean()
                + 0.19 * min(r)
                + 0.75 * c.mean()
                + 0.24 * np.sqrt(field.mean())
                - 1.8 * spill
                - 1.2 * geom[2]
            )
            candidates.append((score, p, r, c, v))
    candidates.sort(key=lambda t: -t[0])
    report = dict(
        status="needs_review", whole_box_eligibility="unknown", candidates=len(candidates)
    )
    if not candidates:
        return dict(report, reason="Insufficient visible boundaries or mask crosses faces")
    score, p, r, c, v = candidates[0]
    factor = np.array(mask.shape[::-1]) / gray.shape[::-1]
    vertices = np.float32((p + 0.5) * factor - 0.5)
    # Refine the winning outline at higher resolution to retain narrow wooden rims.
    ratio = min(1.0, 1800 / max(mask.shape))
    fine = cv.resize(full, None, fx=ratio, fy=ratio, interpolation=cv.INTER_AREA)
    detail_mask = (
        cv.resize(mask.astype(np.float32), fine.shape[::-1], interpolation=cv.INTER_AREA) > 0
    )
    ev = Evidence(fine, cv.dilate(detail_mask.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0)
    native = np.array(mask.shape[::-1]) / fine.shape[::-1]
    q = ev.snap(np.float32((vertices + 0.5) / native - 0.5), finish=True)
    if len(p) == 4 and abs(p[0, 1] - p[1, 1]) > 0.15 * np.ptp(p[:, 0]):
        q = None  # The outside of a slanted rim can belong to a different face.
    if q is not None and valid(q, fine.shape):
        fitted = rectify(q)
        sr, sc, sv = ev.measure(q)
        if (
            fitted is not None
            and fitted[2] <= 0.035
            and min(sv) >= 0.18
            and min(sr) >= 0.33
            and (detail_mask & ~polygon(fine.shape, q)).sum() <= 0.055 * detail_mask.sum()
        ):
            vertices = np.float32((q + 0.5) * native - 0.5)
            r, c, v = sr, sc, sv
    if len(vertices) == 4:
        alternatives = split_side(full, mask, vertices)
        if len(alternatives) > 1:
            return dict(report, reason="Multiple possible side walls")
        if alternatives:
            refined = alternatives[0]
            if not valid(refined, mask.shape):
                return dict(report, reason="Unstable side-wall separation")
            vertices = refined
            r, c, v = ev.measure(np.float32((refined + 0.5) / native - 0.5))
            report["side_wall_removed"] = True
    field = polygon(mask.shape, vertices)
    rectification = rectify(vertices)
    if rectification is None:
        return dict(report, reason="Degenerate perspective")
    H, size, error = rectification
    report.update(
        corners=vertices.tolist(),
        side_count=len(p),
        edge_support=r.tolist(),
        visible_fraction=v.tolist(),
        ranking_score=float(score),
        fit_error_fraction=error,
        mask_outside_face=int((mask & ~field).sum()),
        rectified_size=list(size),
        image_to_face=H.tolist(),
        face_to_image=np.linalg.inv(H).tolist(),
    )
    if (
        min(v) < 0.18
        or report["mask_outside_face"] > 0.06 * mask.sum()
        or score < 0.71
        or min(r) < 0.33
        or error > 0.023
    ):
        return dict(report, reason="Weak boundary or unstable perspective fit")
    for s, q, *_ in candidates[1:]:
        if score - s > 0.032:
            break
        a, b = polygon(gray.shape, p), polygon(gray.shape, q)
        if (a & b).sum() < 0.87 * (a | b).sum():
            return dict(report, reason="Competing face boundaries")
    return dict(report, status="detected")

# Opt in only within the unified restore call. Other entry points keep legacy behavior.
from contextvars import ContextVar
from copy import deepcopy
from hashlib import sha256
_original_detect = detect
_lid_session = ContextVar("lid_session",default=None)
# Corners that a person marked, or a lid found before this job, replace the search.
_known_lid = ContextVar("known_lid",default=None)

# Every gate asks again about the same photo. The search has no random part, so remember it.
_searches = {}

def _once(search,photo,mask):
    key=(search,mask.shape,sha256(mask.tobytes()+photo.tobytes()).digest())
    if key not in _searches:_searches[key]=search(photo,mask)
    return deepcopy(_searches[key])

def _locate(photo,mask):
    lid=_known_lid.get()
    if lid is None or lid["image_size"]!=list(mask.shape[::-1]):return _once(_original_detect,photo,mask)
    outside=mask&~polygon(mask.shape,np.float32(lid["corners"]))
    return dict(deepcopy(lid),mask_outside_face=int(outside.sum()))

def detect(photo,mask):
    state=_lid_session.get()
    if state is None:return _locate(photo,mask)
    safe=photo.copy()
    safe[mask]=127
    token=(mask.shape,sha256(mask.tobytes()+safe.tobytes()).digest())
    if token in state:return deepcopy(state[token])
    base=_locate(safe,mask)
    if _known_lid.get() is None and (base['status']!='detected' or base.get('mask_outside_face',1)>0):
        from engine137.planes import find
        row=_once(find,safe,mask)
        if row:
            row['previous_reason']=base.get('reason','mask beyond original face')
            base=row
    state[token]=deepcopy(base)
    return base
