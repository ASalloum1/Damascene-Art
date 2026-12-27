"""Blind selection between fixed-geometry material corrections. No clean image is used."""

import json
from pathlib import Path
import cv2 as cv
import numpy as np
from material.evidence import lab

cfg = json.loads(Path(__file__).with_name("config.json").read_text())


def blend(a, b, t):
    return np.uint8(np.rint(a + (np.float32(b) - a) * np.float32(t)[:, :, None]))


def confidence(hint, fill, info, coverage):
    w = info.get("wood", {})
    p = info.get("pearl", {})
    gain = 1 - w.get("error_after", 1) / max(1e-6, w.get("error_before", 1))
    wok = bool(
        w.get("accepted")
        and w.get("checks", 0) >= cfg["min_wood_checks"]
        and gain >= cfg["min_wood_gain"]
    )
    strong = sum(
        item[0]
        for item in p.get("corrected_components", [])
        if item[3] >= cfg["min_pearl_lift"]
    )
    pok = strong >= max(64, cfg["min_pearl_area"] * fill.sum())
    if coverage < cfg["min_coverage_for_palette"]:
        wok = pok = False
    return dict(
        wood=wok,
        pearl=bool(pok),
        wood_check_gain=float(gain),
        strong_pearl_area=int(strong),
    )


def proposals(a, b, hint, fill, observed, info):
    """Produce coherent, soft selections. A single weight modulates all three channels."""
    f = np.float32(fill)
    smooth = lambda g, s: cv.GaussianBlur(np.float32(g), (0, 0), s)

    def matte(t):
        return np.clip(smooth(t, 1.65) / np.maximum(0.05, smooth(f, 1.65)), 0, 1) * f

    wood = matte(hint == 1)
    pearl = matte(hint == 2)
    yield "previous", np.zeros_like(f)
    yield "full", f
    yield "wood", wood
    yield "pearl", pearl
    local = wood * info["wood"] + pearl * info["pearl"]
    # Propagate the material choice through transition pixels near matching surfaces.
    confidence = smooth(local, 4) / np.maximum(0.05, smooth(wood + pearl, 4))
    transition = matte(hint == 3) * confidence
    local = np.clip(local + transition, 0, 1)
    g = cv.cvtColor(a, cv.COLOR_BGR2GRAY).astype("f")
    u = cv.cvtColor(b, cv.COLOR_BGR2GRAY).astype("f")

    # Attenuate only where orientation, local contrast or grain would be lost.
    def grad(z):
        return np.stack([cv.Sobel(z, -1, i, 1 - i, scale=0.125) for i in [1, 0]], 2)

    v = grad(g)
    z = grad(u)
    energy = smooth((v * v).sum(2), 2)
    risk = np.maximum(0, 1 - (smooth((v * z).sum(2), 2) + 12) / (energy + 12))
    shift = smooth(((v - z) ** 2).sum(2), 2) / (energy + 25)
    penalty = np.clip((risk - 0.055) * 4 + (shift - 0.045) * 2.5, 0, 0.85)
    # Reject large palette shifts on individual inlays if they move away from visible samples.
    if info["pearl"]:
        lum = lab(a)[:, :, 0]
        after = lab(b)[:, :, 0]
        colors = lab(a)
        seen = observed & (lum > 58) & (np.linalg.norm(colors[:, :, 1:], axis=2) < 17)
        if seen.sum() > 100:
            target = np.percentile(lum[seen], 65)
            n, ids, stats, _ = cv.connectedComponentsWithStats(np.uint8(hint == 2))
            accept = np.zeros(n, np.float32)
            for i, (x, y, w, h, area) in enumerate(stats[1:], 1):
                if area < 24:
                    continue
                region = np.s_[y : y + h, x : x + w]
                sel = ids[region] == i
                err = np.median(abs(lum[region][sel] - target)) - np.median(
                    abs(after[region][sel] - target)
                )
                accept[i] = np.clip((err + 0.5) / 3, 0, 1)
            local = np.clip(local - pearl + matte(accept[ids]), 0, 1)
    local *= 1 - smooth(penalty, 1.5)
    for strength in cfg["mix_levels"]:
        yield "regional_" + str(strength), local * strength


def crossings(gray, mask, fill, depth):
    """Count long line segments genuinely supported on both sides of the damaged boundary."""
    raw = cv.createLineSegmentDetector().detect(gray)[0]
    if raw is None:
        return np.empty((0, 5))
    p = raw.reshape(-1, 2, 2)
    lengths = np.linalg.norm(p[:, 1] - p[:, 0], axis=1)
    points = p[lengths >= 12]
    if not len(points):
        return np.empty((0, 5))
    xy = np.rint(np.linspace(points[:, 0], points[:, 1], 41)).astype(int)
    xy = np.clip(xy, [0, 0], np.array(mask.shape[::-1]) - 1)
    x, y = xy.transpose(2, 0, 1)
    visible = ~mask[y, x]
    inside = fill[y, x]
    length = lengths[lengths >= 12]
    a = visible.mean(0) * length
    b = inside.mean(0) * length
    valid = (a >= 4) & (b >= 6) & ((a + b) >= 0.96 * length)
    near = depth[y, x]
    valid &= (near.max(0) >= 4) & (near.min(0) <= -3)
    rows = []
    for j in np.flatnonzero(valid):
        # Exclude lines along the seam with no real depth on either side.
        v = points[j, 1] - points[j, 0]
        v = v / length[j]
        mid = xy[np.where(visible[:-1, j] != visible[1:, j])[0][0], j]
        rows.append([*mid, *v, min(1, a[j] / 10, b[j] / 12)])
    return np.asarray(rows).reshape(-1, 5)


def connector_score(lines, ref):
    if not len(lines):
        return 0.0, 0
    count = float(lines[:, 4].sum())
    if not len(ref):
        return count, 0
    c = np.abs(ref[:, 2:4] @ lines[:, 2:4].T)
    delta = lines[None, :, :2] - ref[:, None, :2]
    dx = np.abs((delta * ref[:, None, 2:4][:, :, ::-1] * [1, -1]).sum(2))
    match = ((c > 0.99) & (dx < 2.8) & ((delta * delta).sum(2) < 100)).any(1)
    return count, int((~match).sum())


def choose(a, b, m, fill, hint, report):
    if not fill.any() or np.array_equal(a, b):
        return (
            a.copy(),
            np.zeros(m.shape, np.uint8),
            dict(selected="previous", reason="no_change", scores=[]),
        )
    # Work in the same local coordinates for every alternative.
    x, y, w, h = cv.boundingRect(np.uint8(m))
    s = np.s_[max(0, y - 24) : y + h + 24, max(0, x - 24) : x + w + 24]
    old = a[s]
    new = b[s]
    mask = m[s]
    f = fill[s]
    mats = hint[s]
    info = confidence(
        mats, f, report.get("photometry", {}), float(fill.sum() / m.sum())
    )
    g = cv.cvtColor(old, cv.COLOR_BGR2GRAY)
    depth = cv.distanceTransform(np.uint8(f), cv.DIST_L2, 5) - cv.distanceTransform(
        np.uint8(~mask), cv.DIST_L2, 5
    )
    ref = crossings(g, mask, f, depth)
    inside = cv.erode(np.uint8(f), np.ones((7, 7), np.uint8)) > 0
    if not inside.any():
        inside = f

    def detail(gray):
        q = np.float32(gray)
        return float(np.mean(abs(q - cv.GaussianBlur(q, (0, 0), 1.25))[inside]))

    d0 = detail(g)
    # Measure colour transitions from assigned pixels to healthy neighbours only.
    edge = []
    for i, j in [(1, 0), (0, 1), (-1, 0), (0, -1)]:
        yy, xx = np.where(f & np.roll(~mask, (i, j), axis=(0, 1)))
        k = (
            (yy - i >= 0)
            & (xx - j >= 0)
            & (yy - i < f.shape[0])
            & (xx - j < f.shape[1])
        )
        edge.append(np.c_[yy[k], xx[k], yy[k] - i, xx[k] - j])
    y, x, oy, ox = np.concatenate(edge).T

    def seam(im):
        if not len(x):
            return 0.0
        target = lab(im[oy, ox][:, None])[:, 0]
        cand = lab(im[y, x][:, None])[:, 0]
        return float(np.minimum(28, np.linalg.norm(cand - target, axis=1)).mean())

    s0 = seam(old)
    changed = np.any(old != new, axis=2)
    trusted = changed & (((mats == 1) & info["wood"]) | ((mats == 2) & info["pearl"]))
    weak = changed & (
        ((mats == 1) & ~np.bool_(info["wood"]))
        | ((mats == 2) & ~np.bool_(info["pearl"]))
    )
    mass = np.linalg.norm(np.float32(new) - old, axis=2)
    refscore, _ = connector_score(ref, ref)
    rows = []
    best = -1e9
    for name, t in proposals(old, new, mats, f, ~mask, info):
        candidate = blend(old, new, t)
        gray = cv.cvtColor(candidate, cv.COLOR_BGR2GRAY)
        lines = crossings(gray, mask, f, depth)
        amount, lost = connector_score(lines, ref)
        dr = (detail(gray) + 0.05) / (d0 + 0.05)
        jump = seam(candidate)
        benefit = float((t * mass * trusted).sum() / max(1, (mass * trusted).sum()))
        risk = float((t * mass * weak).sum() / max(1, mass.sum()))
        reasons = []
        if name != "previous":
            if not (info["wood"] or info["pearl"]):
                reasons.append("weak_palette")
            if name in ("wood", "pearl") and not info[name]:
                reasons.append("unsupported_material")
            if not cfg["min_detail_ratio"] <= dr <= cfg["max_detail_ratio"]:
                reasons.append("detail")
            if jump > s0 + 0.15:
                reasons.append("seam")
            if benefit < cfg["min_material_fraction"]:
                reasons.append("no_evidence")
            if lost > max(1, len(ref) * 0.20):
                reasons.append("lost_connections")
        value = (
            (amount - refscore) * 0.48
            - 0.24 * lost
            + min(3, s0 - jump) * 0.82
            + benefit * 2.35
            - 3 * risk
            - abs(dr - 1) * 12
        )
        rows.append(
            dict(
                name=name,
                score=round(value, 5),
                crossings=len(lines),
                lost=lost,
                detail_ratio=round(dr, 4),
                seam=round(jump, 4),
                supported_gain=round(benefit, 4),
                rejected=reasons,
            )
        )
        if not reasons and value > best + 1e-5:
            best = value
            result = candidate
            selected = name
            weight = t
    out = a.copy()
    out[s] = result
    alpha = np.zeros_like(m, np.uint8)
    alpha[s] = np.rint(weight * 255).astype("uint8") * changed
    return out, alpha, dict(selected=selected, evidence=info, scores=rows)
