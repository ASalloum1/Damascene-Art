"""Audit each proposed local fragment against visible lid evidence at native resolution."""

import json
from pathlib import Path
import cv2 as cv
import numpy as np
from engine142.score import Score, sample, deriv, profile
from engine142.selector import polygon

C = json.loads(Path(__file__).with_name("policy.json").read_text())


def crossings(image, origin, target):
    # No support from another synthetic patch, or from the grey placeholders.
    score = Score(image, origin, target)
    if not score.n:
        return []

    def pull(b):
        return sample(b, score.xy.reshape(-1, 27, 2)).reshape(score.n, 4, 27)

    ok = (
        pull(cv.erode(target.astype("f"), np.ones((5, 5), "uint8"), borderValue=0))
        > 0.995
    )
    dx, dy = map(pull, deriv(image))
    g = profile(dx, dy, score.nrm) * np.sign(score.amp[:, None, None])
    angle = g / np.maximum(np.hypot(dx, dy), 1.0)
    offset = np.arange(27)[None, None, :] - score.z[:, None, None]
    threshold = np.maximum(
        C["min_gradient"], abs(score.amp[:, None, None]) * C["contrast"]
    )
    valid = (
        ok
        & (abs(offset) <= C["offset"])
        & (angle >= np.cos(np.deg2rad(C["degrees"])))
        & (g >= threshold)
    )
    best = np.argmax(np.where(valid, g / (1 + offset**2 * 0.25), -1), axis=2)
    gap = np.arange(27)[None, None, :] - best[:, :, None]
    w = score.w[:, None, None]
    # Check that the actual opposite edge lies at the expected signed width.
    pair = (
        ok
        & (-g >= C["min_gradient"])
        & (-angle > 0.90)
        & (abs(gap - w) <= np.maximum(1, abs(w) * C["width_fraction"]))
        & (w * gap > 0)
    )
    hits = valid.any(2)
    paired = (hits & pair.any(2)).sum(1)
    records = []
    for i, ref in enumerate(score.refs):
        if not (ok[i, :, score.z[i]].sum() >= 3):
            continue
        aligned = bool(hits[i].sum() >= 3 and hits[i, :2].any() and hits[i, 2:].any())
        good = aligned and (not score.pair[i] or paired[i] >= 2)
        records.append(
            dict(
                xy=ref[:2],
                direction=ref[2:],
                aligned=aligned,
                width=int(score.w[i]) if score.pair[i] else None,
                matched=bool(good),
            )
        )
    return records


def assess(image, known, frag):
    incoming = crossings(image, known, frag)
    outgoing = crossings(image, frag, known)
    anchors = [p for p in incoming if p["matched"]]
    returning = [p for p in outgoing if p["matched"]]
    reciprocal = []
    for p in anchors:
        if any(
            np.linalg.norm(np.subtract(p["xy"], q["xy"])) <= C["offset"] + 1
            and np.dot(p["direction"], q["direction"])
            <= -np.cos(np.deg2rad(C["degrees"]))
            for q in returning
        ):
            reciprocal.append(p)

    def span(points):
        if len(points) < 2:
            return 0.0
        xy = np.array([p["xy"] for p in points])
        return round(
            float(
                np.linalg.norm(xy[:, None] - xy[None], axis=-1).max()
                / max(1, max(cv.boundingRect(np.uint8(frag))[2:]))
            ),
            3,
        )

    return dict(
        incoming=incoming,
        outgoing=outgoing,
        forward=len(anchors),
        reverse=len(returning),
        reciprocal=len(reciprocal),
        width_matches=sum(p["width"] is not None for p in anchors),
        spread=span(anchors),
        mutual_spread=span(reciprocal),
    )


def fragments(m, old, route, r):
    proposed = route == 143
    if not proposed.any():
        return
    face = polygon(m.shape, r["lid137"]["corners"])
    known = face & ~m
    _, lab, stats, _ = cv.connectedComponentsWithStats(np.uint8(proposed))
    for j, (x, y, w, h, size) in enumerate(stats[1:].tolist(), 1):
        s = np.s_[max(0, y - 48) : y + h + 48, max(0, x - 48) : x + w + 48]
        frag = lab[s] == j
        log = dict(box=[x, y, w, h], pixels=size)
        if size >= C["pixels"]:
            log.update(assess(old[s], known[s], frag))
            log["straight"] = straight_runs(old[s], known[s], frag, log)
            # Secondary short probes may confirm spatial support but cannot overrule
            # failed native orientation, width or straight-through checks.
            if log["forward"] >= C["min_anchors"] and log["spread"] < C["min_span"]:
                up = (
                    lambda mask: cv.resize(
                        np.uint8(mask), None, fx=2, fy=2, interpolation=cv.INTER_NEAREST
                    )
                    > 0
                )
                scaled = assess(
                    cv.resize(old[s], None, fx=2, fy=2, interpolation=cv.INTER_CUBIC),
                    up(known[s]),
                    up(frag),
                )
                log["short_probe_span"] = scaled["mutual_spread"]
                log["short_probe_pairs"] = scaled["reciprocal"]
            log["roi_origin"] = [s[1].start, s[0].start]
        yield s, frag, log


def straight_runs(image, known, frag, log):
    """Trace visible straight edges back out of the fragment.
    A turn, gap in coverage or occlusion is not evidence for a straight run.
    """
    if not log["incoming"]:
        return []
    dx, dy = deriv(image)
    distance = np.arange(-7, int(np.hypot(*frag.shape)) + 2)
    bands = []
    safe = cv.erode(known.astype("f"), np.ones((5, 5), "uint8"), borderValue=0)
    interior_mask = frag.astype("f")
    for j, line in enumerate(log["incoming"]):
        v = np.array(line["direction"])
        n = v[::-1] * [-1, 1]
        xy = line["xy"] + distance[:, None] * v
        inside = sample(interior_mask, xy[:, None])[:, 0] > 0.5
        exit_ids = np.flatnonzero((distance >= 5) & ~inside)
        if not len(exit_ids):
            continue
        end = distance[exit_ids[0]]
        if end < 20:
            continue
        outside = (distance >= end + 4) & (distance <= end + 10)
        if outside.sum() != 7 or (sample(safe, xy[outside, None]) < 0.99).any():
            continue
        pts = xy[:, None] + n * np.arange(-2, 3)[None, :, None]
        u, b = sample(dx, pts), sample(dy, pts)
        proj = u * n[0] + b * n[1]
        polarity = np.sign(np.median(proj[:4, 2]))
        strong = proj * polarity > np.maximum(
            C["min_gradient"], np.hypot(u, b) * np.cos(np.deg2rad(C["degrees"]))
        )
        interior = (distance >= 4) & (distance <= end - 4)
        aligned = strong.any(1)
        if aligned[interior].mean() < C["long_band_fraction"]:
            continue
        # Do not extrapolate past a corner if the edge has already turned.
        if aligned[(distance >= end - 9) & (distance <= end - 3)].sum() < 6:
            continue
        # A visible straight run must have a compatible edge at both ends.
        end_ok = bool(aligned[outside].sum() >= 4)
        bands.append(
            dict(
                probe=j,
                length=int(end),
                entry=line["aligned"],
                width_verified=line["matched"],
                exit=end_ok,
            )
        )
    return bands


def decide(log):
    if log["pixels"] < C["pixels"]:
        return "small_fragment"
    if any(not (b["entry"] and b["exit"]) for b in log["straight"]):
        return "broken_band"
    if log["forward"] < C["min_anchors"] or log["reverse"] < C["min_return"]:
        return "insufficient_crossings"
    if log["forward"] < C["min_forward_fraction"] * len(log["incoming"]):
        return "sparse_support"
    if log["width_matches"] < C["min_width_hits"]:
        return "width_unverified"
    span = max(log["spread"], log.get("short_probe_span", 0))
    if span < C["min_span"] or span * max(log["box"][2:]) < C["min_span_px"]:
        return "one_sided"
    return "accepted"


def audit(m, old, src, route, report):
    out = old.copy()
    ids = src.copy()
    t = route.copy()
    records = []
    for s, frag, log in fragments(m, old, route, report):
        log["decision"] = decide(log)
        if log["decision"] != "accepted":
            out[s][frag] = 127
            ids[s][frag] = 0
            t[s][frag] = 0
        records.append(log)
    if sum(g["pixels"] for g in records) != report["added143"]:
        raise ValueError("Local patch count mismatch")
    return out, ids, t, records
