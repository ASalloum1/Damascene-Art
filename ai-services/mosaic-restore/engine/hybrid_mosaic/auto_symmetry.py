"""Estimate rotational repetition of the principal inlay from visible pixels alone."""

import cv2 as cv
import numpy as np

SIDE = 384
ORDERS = (2, 3, 4, 5, 6, 8, 10, 12, 16)


def prepare(photo, mask, face):
    size = np.array(face["rectified_size"]) - 1
    T = np.diag([(SIDE - 1) / size[0], (SIDE - 1) / size[1], 1.0]) @ np.array(face["image_to_face"])
    region = cv.fillConvexPoly(
        np.zeros(mask.shape, np.uint8), np.rint(face["corners"]).astype(np.int32), 1
    )
    valid = (region > 0) & ~mask

    def warp(im):
        return cv.warpPerspective(im, T, (SIDE, SIDE), flags=cv.INTER_LINEAR)

    gray = cv.cvtColor(photo, cv.COLOR_BGR2GRAY)
    gray[~valid] = 0
    im = warp(gray).astype(np.float32)
    ok = warp(valid.astype(np.float32)) > 0.99999
    im[~ok] = 0
    return im, ok, T


def features(im, ok, sigma):
    def blur(a, s):
        return cv.GaussianBlur(a, (0, 0), s, borderType=cv.BORDER_CONSTANT)

    def norm(a, s):
        return blur(a, s) / np.maximum(0.0001, blur(np.float32(ok), s))

    lo = norm(im, sigma)
    avg = norm(im, 5 * sigma)
    raw = (lo - avg) / np.sqrt(np.maximum(0, norm(im * im, 5 * sigma) - avg**2) + 80.0)
    valid = (
        cv.erode(
            ok.astype(np.uint8),
            np.ones((5, 5), np.uint8),
            borderType=cv.BORDER_CONSTANT,
            borderValue=0,
        )
        > 0
    )
    return np.clip(raw, -2.5, 2.5) * valid, valid


def centers(feat, valid, rad):
    """Masked normalized correlation with the half-turned image over all translations."""
    y, x = np.indices(valid.shape, dtype=np.float32)
    w = valid * np.exp(-((x - SIDE / 2) ** 2 + (y - SIDE / 2) ** 2) / (2 * rad**2))

    def corr(a, b):
        # Linear convolution: indices address twice the candidate center.
        a = cv.copyMakeBorder(a, SIDE - 1, SIDE - 1, SIDE - 1, SIDE - 1, cv.BORDER_CONSTANT)
        return cv.matchTemplate(a, np.ascontiguousarray(b[::-1, ::-1]), cv.TM_CCORR)

    energy = corr(w * feat**2, w)
    pairs = corr(w, w)
    score = corr(feat * w, feat * w) / np.maximum(energy, 1e-4)
    dy, dx = np.indices(score.shape)
    dist = np.hypot(dx - SIDE + 1, dy - SIDE + 1) / 2
    score[(dist > 0.195 * SIDE) | (pairs < 0.09 * np.pi * rad**2) | (energy < 0.015 * pairs)] = -1
    score -= np.float32(0.07 * (dist / (0.15 * SIDE)) ** 2)
    _, best, _, pt = cv.minMaxLoc(score)
    return np.float32(pt) / 2, float(best)


SAMPLES = 240
ANGLES = 2 * np.pi * np.arange(SAMPLES, dtype=np.float32) / SAMPLES


def basis(aspect, shear):
    return np.float32([[np.sqrt(aspect), shear * np.sqrt(aspect)], [0, 1 / np.sqrt(aspect)]])


def polar(feat, valid, center, A, radii):
    u, v = A @ np.vstack([np.cos(ANGLES), np.sin(ANGLES)])
    xy = np.dstack([center[0] + np.outer(radii, u), center[1] + np.outer(radii, v)]).astype(
        np.float32
    )
    raw = cv.remap(feat, xy, None, cv.INTER_LINEAR)
    ok = cv.remap(valid, xy, None, cv.INTER_LINEAR) > 0.99999
    # Subtract the mean of each visible ring so plain concentric bands do not count.
    mean = (raw * ok).sum(1) / np.maximum(1, ok.sum(1))
    val = (raw - np.float32(mean[:, None])) * ok
    return val, ok


def compare(val, ok, j):
    b = np.roll(val, j, 1)
    pair = ok & np.roll(ok, j, 1)
    return np.stack([(val * b).sum(1), ((val**2 + b**2) * pair).sum(1) * 0.5, pair.sum(1)], axis=1)


def initial_search(feat, valid, center):
    feats = {}
    radii = np.arange(12, 154, 3, dtype=np.float32)
    for aspect in np.exp(np.arange(-0.64, 0.65, 0.08)):
        A = basis(aspect, 0)
        val, ok = polar(feat, np.float32(valid), center, A, radii)
        for n in ORDERS[1:]:
            a, b, c = np.cumsum(compare(val, ok, SAMPLES // n), axis=0).T
            idx = np.arange(12, len(a), 4)
            score = a / np.maximum(b, 0.001)
            score[(c < 1000) | (b < 0.04 * c)] = -1
            best = idx[(score[idx] + 0.08 * idx / len(a)).argmax()]
            if n not in feats or feats[n][0] < score[best]:
                feats[n] = (score[best], aspect, radii[best])
    return feats


def assess(feat, valid, center, n, aspect):
    """Refine the metric on alternating rings, then verify on the other rings."""
    radii = np.arange(12, 156, dtype=np.float32)
    fit = ((radii // 6) % 2) == 0
    check = ~fit
    step = SAMPLES // n
    best = None
    for delta in [0] if n == 2 else np.arange(-0.06, 0.061, 0.03):
        for shear in [0] if n == 2 else [-0.06, -0.03, 0.0, 0.03, 0.06]:
            A = basis(aspect * np.exp(delta), shear)
            val, ok = polar(feat, valid, center, A, radii)
            stats = compare(val, ok, step)
            a, b, c = np.cumsum(stats * fit[:, None], axis=0).T
            scores = a / np.maximum(b, 0.001)
            scores[(c < 1000) | (b < c * 0.05)] = -1
            q = scores + 0.12 * radii / 150
            i = q.argmax()
            if best is None or q[i] > best[0]:
                best = q[i], A, val, ok, stats, i
    _, A, val, ok, stats, i = best
    # Keep a contiguous interval of corroborating rings, without extending to the frame.
    groups = stats.reshape(-1, 12, 3).sum(1)
    strengths = groups[:, 0] / np.maximum(0.001, groups[:, 1])
    strong = (strengths > 0.32) & (groups[:, 2] > 360) & (groups[:, 1] > 0.04 * groups[:, 2])
    if not strong.any():
        return None
    ids = np.flatnonzero(strong)
    chunks = np.split(ids, np.flatnonzero(np.diff(ids) > 1) + 1)
    chunk = max(chunks, key=lambda ids: np.sum(groups[ids, 0]) / np.sqrt(np.sum(groups[ids, 1])))
    band = (radii >= radii[chunk[0] * 12]) & (radii <= radii[(chunk[-1] + 1) * 12 - 1])

    def corr(j, take):
        a, b, c = compare(val[take], ok[take], j).sum(0)
        return float(a / max(0.001, b)) if c > 300 and b > 0.035 * c else 0.0

    test = check & band
    train = fit & band
    direct = corr(step, test)
    shift = min(10, step // 2)
    baseline = max(corr(step - shift, test), corr(step + shift, test))
    pairs = ok[test] & np.roll(ok[test], step, 1)
    sectors = np.array_split(pairs, n, axis=1)
    supported = sum(1 for sec in sectors if sec.mean() > 0.20)
    other = [corr(k * step, test) for k in range(2, n // 2 + 1)]
    evidence = float(np.median(other)) if other else direct
    diagnostics = dict(
        order=n,
        angle_deg=360.0 / n,
        fit=round(corr(step, train), 4),
        check=round(direct, 4),
        nearby_angle=round(baseline, 4),
        other_turns=round(evidence, 4),
        angular_sectors=supported,
        sample_pairs=int(pairs.sum()),
        radii=[int(radii[band].min()), int(radii[band].max())],
        basis=A.tolist(),
    )
    diagnostics["supported"] = bool(
        len(chunk) >= 2
        and direct >= 0.42
        and corr(step, train) >= 0.39
        and direct - baseline > 0.13
        and evidence > 0.22
        and supported >= max(2, int(np.ceil(0.4 * n)))
        and pairs.sum() >= 600
    )
    return diagnostics


def odd_center(feat, valid, n):
    """Match a rotated image by translation when a half turn has little support."""
    mid = np.float32([0.5 * (SIDE - 1)] * 2)
    M = cv.getRotationMatrix2D(tuple(map(float, mid)), 360.0 / n, 1.0)

    def turn(data):
        return cv.warpAffine(data, M, (SIDE, SIDE))

    y, x = np.indices(valid.shape, dtype=np.float32)
    w = valid * np.exp(-((x - mid[0]) ** 2 + (y - mid[1]) ** 2) / (2 * 78**2))
    wr = turn(w) * (turn(valid.astype(np.float32)) > 0.99999)
    fr = turn(feat)
    pad = 115

    def corr(a, b):
        padded = cv.copyMakeBorder(a, pad, pad, pad, pad, cv.BORDER_CONSTANT)
        return cv.matchTemplate(padded, b, cv.TM_CCORR)

    den = 0.5 * (corr(w * feat**2, wr) + corr(w, wr * fr**2))
    pairs = corr(w, wr)
    evidence = corr(w * feat, wr * fr) / np.maximum(den, 0.01)
    yy, xx = np.indices(evidence.shape)
    distance = np.hypot(yy - pad, xx - pad) / (2 * np.sin(np.pi / n))
    evidence[(distance > 0.18 * SIDE) | (pairs < 2000) | (den < 0.04 * pairs)] = -1
    evidence -= 0.05 * (distance / 60) ** 2
    _, score, _, pt = cv.minMaxLoc(evidence)
    delta = np.linalg.solve(np.eye(2) - M[:, :2], np.array(pt) - pad)
    return np.float32(mid + delta), float(score)


def appearance(photo, mask, face, plane, band, n):
    """Compare visible Lab samples only. This ranks angles, never certifies a donor."""
    region = cv.fillConvexPoly(
        np.zeros(mask.shape, np.uint8), np.rint(face["corners"]).astype(np.int32), 1
    )
    valid = (region > 0) & ~mask
    xy = np.dstack(
        [
            np.outer(np.arange(band[0], band[1] + 1), np.cos(ANGLES)),
            np.outer(np.arange(band[0], band[1] + 1), np.sin(ANGLES)),
        ]
    ).astype(np.float32)
    points = cv.perspectiveTransform(xy, plane)
    known = cv.remap(np.float32(valid), points, None, cv.INTER_LINEAR) > 0.99999
    obs = photo.copy()
    obs[~valid] = 0
    samples = cv.remap(obs, points, None, cv.INTER_LINEAR)
    lab = cv.cvtColor(samples.astype(np.float32) / 255, cv.COLOR_BGR2LAB)

    def distance(k):
        keep = known & np.roll(known, k, axis=1)
        if keep.sum() < max(400, known.size * 0.09):
            return None
        a, b = lab[keep], np.roll(lab, k, axis=1)[keep]
        diff = a - b
        diff[:, 0] -= np.median(diff[:, 0])
        return round(float(np.median(np.linalg.norm(diff, axis=1))), 2)

    rows = []
    for i in range(1, n // 2 + 1):
        k = i * SAMPLES // n
        err = distance(k)
        shift = min(10, SAMPLES // n // 2)
        controls = [distance(k - shift), distance(k + shift)]
        if err is None or None in controls:
            continue
        rows.append(
            dict(
                angle_deg=i * 360.0 / n,
                median_lab_distance=err,
                nearby_distance=min(controls),
                distinct=bool(err < 0.82 * min(controls)),
            )
        )
    candidates = [r for r in rows if r["distinct"]]
    return rows, (
        min(candidates, key=lambda r: r["median_lab_distance"])["angle_deg"] if candidates else None
    )


def analyze(photo, mask, face):
    if face["status"] != "detected":
        return dict(status="needs_review", reason="face_not_detected")
    im, ok, T = prepare(photo, mask, face)
    feat, valid = features(im, ok, 1.3)
    mid, score = centers(feat, valid, 81)
    if score < 0.32:
        mid, score = centers(feat, valid, 135)
    seed_angle = 180.0
    if score < 0.60:
        for odd in (3, 5):
            c, q = odd_center(feat, valid, odd)
            if q > max(0.35, score + 0.08):
                mid, score, seed_angle = c, q, 360.0 / odd
    if score < 0.16:
        return dict(status="needs_review", reason="weak_center")
    coarse = initial_search(feat, valid, mid)
    diagnostics = []
    for n in ORDERS:
        # A low first-pass score can conceal a valid repetition after shear correction.
        d = assess(feat, np.float32(valid), mid, n, 1.0 if n == 2 else coarse[n][1])
        if d is not None:
            diagnostics.append(d)
    supported = [d for d in diagnostics if d["supported"] and d["order"] > 2]
    half = next((d for d in diagnostics if d["order"] == 2 and d["supported"]), None)
    if half:
        supported = [
            d for d in supported if d["radii"][1] >= 60 or d["check"] >= half["check"] - 0.10
        ]
    if not supported:
        supported = [d for d in diagnostics if d["supported"] and d["order"] == 2 and score > 0.38]
    report = dict(
        status="needs_review",
        center_score=round(score, 4),
        seed_angle_deg=seed_angle,
        candidates=diagnostics,
    )
    if not supported:
        return dict(report, reason="insufficient_repetition")

    def quality(d):
        return 0.5 * (d["fit"] + d["check"])

    best = max(supported, key=quality)
    group = [
        d
        for d in supported
        if quality(d) >= quality(best) - 0.13 and d["order"] % best["order"] == 0
    ]
    best = max(group, key=lambda d: d["order"])
    n = best["order"]
    if any(
        n % d["order"] and d["order"] % n and quality(d) > quality(best) - 0.035 for d in supported
    ):
        return dict(report, reason="competing_orders")
    uv = np.eye(3)
    uv[:2, :2] = best["basis"]
    uv[:2, 2] = mid
    plane = np.linalg.inv(T) @ uv
    plane /= plane[2, 2]
    xy = plane[:2, 2]
    if not np.isfinite(xy).all() or np.any(xy < 0) or np.any(np.rint(xy) >= mask.shape[::-1]):
        return dict(report, reason="unstable_projection")
    turns, angle = appearance(photo, mask, face, plane, best["radii"], n)
    report.update(visible_color_comparisons=turns, appearance_angle_candidate_deg=angle)
    report.update(
        status="detected",
        center_xy=xy.tolist(),
        order=n,
        angle_deg=360.0 / n,
        center_occluded=bool(mask[tuple(np.rint(xy[::-1]).astype(int))]),
        plane_px=plane.tolist(),
        radial_support=best["radii"],
        scope="half_turn_only" if n == 2 else "local_rotational_pattern",
    )
    return report
