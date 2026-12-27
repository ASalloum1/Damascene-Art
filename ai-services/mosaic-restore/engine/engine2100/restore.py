"""Verify adjacent panel hypotheses on unmasked rails, render only within the mask."""

import cv2 as cv
import numpy as np
import json
from engine200.geometry import require
from engine200.assisted import rotation, CONFIG
from engine270.panels import corr
from auto_face import polygon
from .wall_geometry import plan
from engine200.assisted import propose
from .units import rectify, band, frames


def match(s, m, geo):
    cfg = json.loads(rotation.SETTINGS.read_text())
    target = polygon(m.shape, np.float32(geo["corners"]))
    require(target[m].all(), "Wall missing part of the mask")
    plane, loss, I = rectify(s, m, geo["corners"])
    height = band(plane, loss)
    destinations = list(frames(plane, loss, height, I))
    require(destinations, "No supported frame around damage")
    gray = cv.cvtColor(s, 6)
    d = cv.distanceTransform(np.uint8(~m), cv.DIST_L2, 5)
    x, y, w, h = cv.boundingRect(np.uint8(m))
    scale = max(w, h)
    ring = target & (d > max(3, 0.02 * scale)) & (d < max(10, 0.085 * scale))
    near = target & (d > 2) & (d <= max(4, 0.03 * scale))
    records = []
    best = None
    for side, q in enumerate(geo["neighbours"]):
        if not cv.isContourConvex(np.float32(q)):
            continue
        donor = polygon(m.shape, np.float32(q))
        if donor[m].any():
            continue
        donor = cv.erode(np.uint8(donor), np.ones((5, 5), "uint8")) > 0
        img, holes, S = rectify(s, m, q)
        if holes.any():
            continue
        try:
            span = band(img, holes, height)
        except ValueError:
            continue
        for src, continuity in frames(img, holes, span, S):
            for dst, _ in destinations:
                if len(records) > 128:
                    raise ValueError("Too many ambiguous frames")
                if not all(cv.isContourConvex(u) for u in (src, dst)):
                    continue
                T = cv.getPerspectiveTransform(src, dst)
                if not np.isfinite(T).all() or abs(np.linalg.det(T)) < 1e-8:
                    continue
                # Score independent left/right edges and both horizontal strips.
                region = np.s_[
                    max(0, y - scale // 3) : y + h + scale // 3,
                    max(0, x - scale // 3) : x + w + scale // 3,
                ]
                A = (
                    np.array(
                        [[1, 0, -region[1].start], [0, 1, -region[0].start], [0, 0, 1]]
                    )
                    @ T
                )
                warp = lambda a: cv.warpPerspective(a, A, m[region].shape[::-1])
                ok = warp(np.float32(donor)) > 0.99999
                cover = float(ok[m[region]].mean())
                if cover < 0.97:
                    continue
                patch = warp(gray)
                seen = ok & ring[region]
                score = corr(gray[region], patch, seen)
                inner = corr(gray[region], patch, near[region] & ok)
                rec = dict(
                    side=side,
                    continuity=continuity,
                    source=src,
                    destination=dst,
                    correlation=score,
                    close=inner,
                    support=cover,
                    check_pixels=int(seen.sum()),
                )
                records.append(rec)
                # A lock or blank wooden spacer between framed units is not a motif.
                interior = cv.warpPerspective(
                    gray,
                    cv.getPerspectiveTransform(
                        src, np.float32([[0, 0], [127, 0], [127, 79], [0, 79]])
                    ),
                    (128, 80),
                )[10:-10, 12:-12]
                rec["edge_density"] = float((cv.Canny(interior, 55, 120) > 0).mean())
                if rec["edge_density"] < 0.07:
                    continue
                if score < 0.48 or inner < max(0.25, cfg["min_ring_correlation"]):
                    continue
                rank = 0.45 * score + 0.25 * inner + 0.1 * cover + 0.20 * continuity
                rec["rank"] = rank
                if best is None or rank > best[0]:
                    best = rank, rec, T, donor
    return best, records


def render(s, m, geo):
    best, records = match(s, m, geo)
    require(best is not None, "No validated repeated panel")
    rank, choice, T, donor = best
    face = polygon(m.shape, np.float32(geo["corners"]))
    cfg = json.loads(rotation.SETTINGS.read_text())
    roi, ok, val, info = rotation.native(
        s, m, face | donor, m, T, json.loads(CONFIG.read_text())
    )
    score = info["correlation"][int(info["alignment_used"])]
    err = info["color_mae"][int(info["color_used"])]
    require(
        score is not None
        and score >= cfg["min_native_correlation"]
        and err is not None
        and err <= cfg["max_ring_mae"],
        "Native alignment failed",
    )
    out = s.copy()
    ids = np.zeros(m.shape, np.uint16)
    valid = cv.warpPerspective(np.float32(donor), T, m.shape[::-1]) > 0.99999
    ok &= valid[roi]
    ids[roi][ok] = 1001
    out[roi][ok] = val[ok]
    remain = m & (ids == 0)
    mirror = None
    if remain.any():
        plans, _, _ = plan(m, np.float32(geo["corners"]))
        image, valid, mirror = propose(
            s, m, plans[0], 1, m, dict(kind="mirror_x"), None
        )
        take = remain & valid
        out[take] = image[take]
        ids[take] = 6
    return (
        out,
        ids,
        dict(
            mirror=mirror, candidates=records, selected=choice, sampling=info, rank=rank
        ),
    )
