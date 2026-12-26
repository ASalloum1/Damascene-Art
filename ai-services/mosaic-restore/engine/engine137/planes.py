"""Planar lid recovery. No case identifiers, clean references or supplied poses."""

import cv2 as cv, numpy as np
from auto_face import ordered, polygon, valid, rectify, oblique_lids
from face_v3.plane import fit, snap
from face_v4.plane import propose as quadrilaterals


def fields(gray, hidden, lines):
    # Separate a one- or two-wall projection from a lid by the internal rim.
    for v in [
        cv.Canny(gray, 35, 100),
        np.uint8(gray < 205) * 255,
        np.uint8(gray < 120) * 255,
        cv.Canny(gray, 75, 210),
    ]:
        v[hidden] = 0
        for kernel in [3, 9]:
            u = cv.morphologyEx(v, cv.MORPH_CLOSE, np.ones((kernel, kernel), np.uint8))
            for cnt in sorted(
                cv.findContours(u, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE)[0],
                key=cv.contourArea,
                reverse=True,
            )[:12]:
                hull = cv.convexHull(cnt)
                if cv.contourArea(hull) < 0.12 * gray.size:
                    continue
                for eps in [0.006, 0.012, 0.02]:
                    p = ordered(
                        cv.approxPolyDP(hull, eps * cv.arcLength(hull, True), True)[
                            :, 0
                        ]
                    )
                    if len(p) not in [4, 6, 8] or not valid(p, gray.shape):
                        continue
                    if len(p) == 6:
                        if (
                            abs(p[0, 1] - p[1, 1]) < 0.09 * np.ptp(p[:, 0])
                            and p[2, 1] < p[3, 1]
                            and p[5, 1] < p[4, 1]
                        ):
                            yield p[[0, 1, 2, 5]], "shared_rim"
                        for q in oblique_lids(p, lines):
                            yield q, "oblique_rim"
                    if len(p) == 8:
                        yield from bevels(p, lines)
                    yield p, "contour"


def bevels(p, lines):
    # On a beveled lid three foreground edges terminate before the base.
    depth = np.ptp(p[:, 1])
    # Three connected lines define a near rim independently of the bottom wall.
    width = np.ptp(p[:, 0])
    L = np.linalg.norm(lines[:, 0] - lines[:, 1], axis=1)
    seg = lines[L > 0.145 * width]
    seg = seg[np.arange(len(seg))[:, None], np.argsort(seg[:, :, 0], axis=1)]
    delta = seg[:, 1] - seg[:, 0]
    mid = seg.mean(1)
    slope = delta[:, 1] / np.maximum(delta[:, 0], 1)
    near = (mid[:, 1] > p[:, 1].min() + 0.34 * depth) & (
        mid[:, 1] < p[:, 1].max() - 0.065 * depth
    )
    for a in seg[near & (slope > 0.25) & (slope < 1.6) & (mid[:, 0] < p[:, 0].mean())]:
        for b in seg[
            near
            & (abs(slope) < 0.22)
            & (np.linalg.norm(seg[:, 0] - a[1], axis=1) < 0.06 * width)
        ]:
            for c in seg[
                near
                & (slope < -0.25)
                & (slope > -1.6)
                & (np.linalg.norm(seg[:, 0] - b[1], axis=1) < 0.06 * width)
            ]:
                if c[1, 0] - a[0, 0] < 0.75 * width:
                    continue
                q = p.copy()
                q[3:7] = [c[1], (b[1] + c[0]) / 2, (b[0] + a[1]) / 2, a[0]]
                if not cv.isContourConvex(q):
                    continue
                yield q, "linked_bevel"
                z = snap(q, lines)
                if z is not None:
                    yield z[0], "linked_bevel"


def candidates(photo, mask):
    scale = min(1.0, 850 / max(mask.shape))
    gray = cv.resize(
        cv.cvtColor(photo, cv.COLOR_BGR2GRAY),
        None,
        fx=scale,
        fy=scale,
        interpolation=cv.INTER_AREA,
    )
    hidden = (
        cv.dilate(
            cv.resize(mask.astype("f"), gray.shape[::-1], interpolation=cv.INTER_AREA),
            np.ones((9, 9), np.uint8),
        )
        > 0
    )
    edges = cv.Canny(gray, 32, 90)
    edges[hidden] = 0
    dist = cv.distanceTransform(np.uint8(edges == 0), cv.DIST_L2, 5)
    seg = cv.createLineSegmentDetector(0).detect(gray)[0]
    if seg is None:
        return
    seg = seg.reshape(-1, 2, 2)
    seg = seg[np.linalg.norm(seg[:, 0] - seg[:, 1], axis=1) > 0.036 * max(gray.shape)]
    x, y = np.rint(np.linspace(seg[:, 0], seg[:, 1], 31)).astype(int).transpose(2, 0, 1)
    seg = seg[
        ~hidden[y.clip(0, gray.shape[0] - 1), x.clip(0, gray.shape[1] - 1)].any(0)
    ]
    if len(seg) < 4:
        return
    seen = set()
    points = cv.convexHull(cv.findNonZero(np.uint8(mask)))[:, 0]

    def gen():
        for p, kind in fields(gray, hidden, seg):
            yield p, kind
        from face_v3.plane import propose as rings

        for _, p, _, err, stats in rings(photo, mask)[:8]:
            if err < 0.018:
                yield p * scale, "paired_polygon"
            if len(p) == 8:
                yield from bevels(p * scale, seg)
        for _, p, c, *_ in quadrilaterals(photo, mask)[:16]:
            if c > 0.22:
                yield p * scale, "paired_inlay"

    expanded = set()
    for p, kind in gen():
        key = tuple(np.rint(p.ravel() / 3))
        if key in seen or not valid(p, gray.shape):
            continue
        seen.add(key)
        if cv.contourArea(p) < 0.12 * gray.size:
            continue
        v = snap(p, seg)
        for q in [p] + ([v[0]] if v else []):
            key = tuple(np.rint(q.ravel() / 1.5))
            if key in expanded or not valid(q, gray.shape):
                continue
            expanded.add(key)
            native = np.float32(
                (q + 0.5) * np.array(mask.shape[::-1]) / gray.shape[::-1] - 0.5
            )
            if any(
                cv.pointPolygonTest(native, tuple(map(float, a)), False) < 0
                for a in points
            ):
                continue
            coords = np.float32(np.linspace(q, np.roll(q, -1, 0), 122)[3:-3])
            visible = (
                cv.remap(np.float32(~hidden), coords, None, cv.INTER_NEAREST) > 0.5
            )
            good = (cv.remap(dist, coords, None, cv.INTER_LINEAR) < 2.6) & visible
            support = good.sum(0) / np.maximum(1, visible.sum(0))
            if (
                min(visible.mean(0)) < 0.32
                or min(support) < 0.56
                or np.mean(support) < 0.80
            ):
                continue
            if len(q) == 4:
                a = rectify(native)
                if a is None:
                    continue
                H, size, err = a
            else:
                a = fit(native)
                if a is None:
                    continue
                h, err = a
                if err > 0.018:
                    continue
                s = int(np.clip(np.sqrt(cv.contourArea(native)), 200, 1500))
                size = (s, s)
                H = (
                    np.array(
                        [
                            [(s - 1) / 2, 0, (s - 1) / 2],
                            [0, (s - 1) / 2, (s - 1) / 2],
                            [0, 0, 1],
                        ]
                    )
                    @ h
                )
            z = native @ H[2, :2] + H[2, 2]
            if z.max() / z.min() > 3 or min(z) <= 0:
                continue
            yield native, H, size, err, support, visible.mean(0), kind


def symmetry(a, m, p, H, size):
    n = 192
    R = np.diag([(n - 1) / (q - 1) for q in size] + [1]) @ H

    def warp(x):
        return cv.warpPerspective(x, R, (n, n))

    im = warp(a).astype("f")
    ok = (
        cv.erode(
            np.uint8(warp(np.float32((~m) & polygon(m.shape, p))) > 0.999),
            np.ones((9, 9), "uint8"),
            borderValue=0,
        )
        > 0
    )
    hp = cv.GaussianBlur(im, (0, 0), 1.25) - cv.GaussianBlur(im, (0, 0), 6)
    # Estimate a small offset from alternating strips. Check unseen blocks.
    col = np.arange(n) // 32
    train = (col == 0) | (col == 2) | (col == 5)
    shift = 12

    def corr(x, y):
        return cv.matchTemplate(np.pad(x[:, ::-1][::-1], shift), y, cv.TM_CCORR)

    x = hp * ok
    top = corr(x, x * train)
    den = corr(x * x, np.float32(ok * train)) * corr(np.float32(ok), x * x * train)
    c = top / np.sqrt(np.maximum(den, 1))
    j, i = np.unravel_index(c.argmax(), c.shape)

    def offset(v):
        return np.pad(v[::-1, ::-1], shift)[j : j + n, i : i + n]

    overlap = ok & offset(ok)
    if overlap.mean() < 0.20:
        return -1, 0

    def blocks(a):
        return a.reshape(6, 32, 6, 32).sum((1, 3))

    x = hp * overlap
    y = offset(hp) * overlap
    xx = blocks(x * x)
    yy = blocks(y * y)
    corr = blocks(x * y) / np.sqrt((xx + 1) * (yy + 1))
    take = (blocks(overlap) > 260) & (xx > 4000) & (yy > 4000)
    test = take.copy()
    test[:, [0, 2, 5]] = False
    if (test & (corr > 0.27)).sum() < 3:
        return -1, 0
    return float(np.mean(corr[take])), int(((corr > 0.27) & take).sum())


def find(photo, mask, debug=None):
    safe = photo.copy()
    safe[mask] = 127
    g = cv.GaussianBlur(cv.cvtColor(safe, cv.COLOR_BGR2GRAY), (5, 5), 1.2)
    ranks = []
    for p, H, size, err, e, v, kind in candidates(safe, mask):
        c, tiles = symmetry(g, mask, p, H, size)
        area = cv.contourArea(p) / mask.size
        score = c + 0.28 * area + 0.14 * e.mean() - err
        if debug is not None:
            debug.append(
                (
                    round(c, 3),
                    tiles,
                    kind,
                    len(p),
                    round(area, 3),
                    np.rint(p).astype(int).tolist(),
                )
            )
        if tiles < 8 or c < 0.38 or (mask & ~polygon(mask.shape, p)).any():
            continue
        ranks.append(
            (
                score,
                dict(
                    status="detected",
                    whole_box_eligibility="unknown",
                    method=kind,
                    corners=p.tolist(),
                    side_count=len(p),
                    image_size=list(mask.shape[::-1]),
                    mask_outside_face=0,
                    rectified_size=list(size),
                    image_to_face=H.tolist(),
                    face_to_image=np.linalg.inv(H).tolist(),
                    fit_error_fraction=float(err),
                    edge_support=e.tolist(),
                    visible_fraction=v.tolist(),
                    ranking_score=float(score),
                    half_turn=c,
                    matched_blocks=tiles,
                ),
            )
        )
    if not ranks:
        return None
    ranks.sort(key=lambda r: -r[0])
    score, best = ranks[0]
    f = polygon(mask.shape, best["corners"])
    for s, r in ranks[1:]:
        if s < score - 0.045:
            break
        q = polygon(mask.shape, r["corners"])
        if (f & q).sum() < 0.86 * min(f.sum(), q.sum()):
            return None
    return best
