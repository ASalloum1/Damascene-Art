"""Audit source joins and replace isolated inconsistent transfers only on measured evidence."""

from pathlib import Path
import cv2 as cv
import numpy as np
import json
from .align import fit
from .cut import distance, cut, jumps

CFG = json.loads(Path(__file__).with_name("settings.json").read_text())


def joins(labels, ids):
    donor = np.where(labels == 1, ids.astype("i") + 1000, labels)
    seam = np.zeros_like(labels, bool)
    for a in (0, 1):
        other = np.roll(donor, 1, a)
        line = (other != donor) & (other > 0) & (donor > 0)
        if a == 0:
            line[0] = False
        else:
            line[:, 0] = False
        seam |= line | np.roll(line, -1, a)
    return seam


def attempt(photo, mask, old, labels, ids, face, record):
    seam = joins(labels, ids)
    log = dict(seam_pixels=int(seam.sum()), fits=[])

    def skip(why):
        return old, np.zeros_like(labels), dict(log, status="preserved", reason=why)

    if not seam.any():
        return skip("single_source")
    if (mask & ~face).any():
        return skip("mask_crosses_face")
    sym = record["symmetry"]
    used = (labels == 1) & (ids > 0)
    if sym.get("status") != "detected" or not used.any():
        return skip("no_verified_turns")
    angles = {
        row["donor_id"]: row["angle"]
        for row in record["selected"]
        if (used & (ids == row["donor_id"])).any()
    }
    # A rejected rotation must be replaceable by two mutually inverse observed turns.
    turns = sorted(set(angles.values()))
    pairs = [(t, 360 - t) for t in turns if t < 180 and 360 - t in turns]
    if len(turns) < 3 or not pairs:
        return skip("no_competing_turns")
    H = np.array(sym["plane_px"])
    xy = np.float32(np.column_stack(np.where(used)[::-1]))
    uv = cv.perspectiveTransform(xy[:, None], np.linalg.inv(H))[:, 0]
    R = float(np.percentile(np.linalg.norm(uv, axis=1), 32))
    if not 14 < R < 600:
        return skip("insufficient_resolution")
    known = face & ~mask
    raw = photo.copy()
    raw[~known] = 127
    fits = {}
    for t in turns:
        f = fit(raw, known, H, R, t)
        if f is None:
            continue
        T, rec = f
        log["fits"].append(rec)
        if (
            rec["spread"] < 0.18
            or rec["inner"] is None
            or rec["pairs"] < CFG["min_pairs"]
            or max(map(abs, rec["adjust"])) > CFG["max_adjustment"]
        ):
            continue
        fits[t] = T, rec

    def quality(t):
        return fits[t][1]["inner"]

    verified = [
        pair
        for pair in pairs
        if all(
            t in fits
            and quality(t) > CFG["min_local_correlation"]
            and fits[t][1]["check"] > CFG["min_overall_correlation"]
            for t in pair
        )
    ]
    if not verified:
        return skip("no_verified_inverse_pair")
    pair = max(verified, key=lambda p: min(map(quality, p)))
    losers = [
        j
        for j, t in angles.items()
        if t not in pair
        and t in fits
        and quality(t) + CFG["min_correlation_gain"] < min(map(quality, pair))
    ]
    weak = used & np.isin(ids, losers)
    if not weak.any() or weak.sum() > 0.24 * used.sum():
        return skip("no_isolated_mismatch")
    # Never extrapolate this correction to the outer frame or to another component.
    area = np.zeros_like(used)
    area[used] = np.linalg.norm(uv, axis=1) < 1.76 * R
    if (weak & ~area).any():
        return skip("outside_verified_radius")
    radius = float(np.sqrt(abs(np.linalg.det(H / H[2, 2]))) * R)
    log.update(turns=pair, rejected=losers, radius_px=radius)
    x, y, w, h = cv.boundingRect(np.uint8(weak))
    margin = round(0.7 * radius) + 8
    x = max(0, x - margin)
    y = max(0, y - margin)
    roi = np.s_[y : y + h + 2 * margin, x : x + w + 2 * margin]
    seed = weak[roi]
    if not (seed & seam[roi]).any():
        return skip("no_contact")
    before = old[roi]
    local = area[roi] & used[roi]
    candidates = []
    for t in pair:
        M = fits[t][0] @ np.array([[1.0, 0, x], [0, 1.0, y], [0, 0, 1.0]])

        def at(a, mode=cv.INTER_LINEAR):
            return cv.warpPerspective(a, M, seed.shape[::-1], flags=cv.WARP_INVERSE_MAP | mode)

        hull = np.zeros(seed.shape, np.uint8)
        cv.fillConvexPoly(hull, np.int32(np.rint(np.array(fits[t][1]["hull"]) - [x, y])), 1)
        good = (at(np.float32(known)) > 0.99999) & (hull > 0)
        if not hull[seed].all():
            continue
        support = float(good[seed].mean())
        if support < CFG["min_replacement_support"]:
            continue
        sharp = at(np.float32(cv.erode(known.astype("uint8"), np.ones((5, 5), np.uint8)))) > 0.99999
        donor = at(raw)
        donor[sharp] = at(raw, cv.INTER_CUBIC)[sharp]
        take = cut(before, donor, seed, local & good, 0.44 * radius)
        thin = seed & ~good
        if distance(thin).max() > CFG["max_unsupported_width_ratio"] * radius:
            continue
        a = before.copy()
        a[take] = donor[take]
        if thin.any():
            # Only the small corner between valid donors may need a transition.
            a[thin] = cv.inpaint(a, np.uint8(thin) * 255, 3, cv.INPAINT_NS)[thin]
        cost = jumps(a, seed)
        candidates.append((cost, t, a, take, thin, support, M))
    if not candidates:
        return skip("insufficient_donor_coverage")
    cost, t, candidate, take, thin, support, M = min(candidates, key=lambda v: v[0])
    before_cost = jumps(before, seed)
    log.update(
        old_jump=before_cost,
        new_jump=cost,
        angle=t,
        support=support,
        donor_px=int(take.sum()),
        transition_px=int(thin.sum()),
        source_transform=(fits[t][0]).tolist(),
    )
    if before_cost < 6 or cost > (1 - CFG["min_boundary_gain"]) * before_cost:
        return skip("weak_interface_gain")
    if (take | thin).sum() > CFG["max_repair_fraction"] * mask.sum():
        return skip("excessive_change")
    yy, xx = np.where(take)
    points = np.float32(np.column_stack([xx + x, yy + y]))[:, None]
    loop = fits[360 - t][0] @ fits[t][0]
    errors = np.linalg.norm(cv.perspectiveTransform(points, loop) - points, axis=2)
    log["cycle_p95_px"] = float(np.percentile(errors, 95))
    if log["cycle_p95_px"] > max(3.0, 0.08 * radius):
        return skip("inconsistent_inverse")
    out = old.copy()
    out[roi] = candidate
    provenance = np.zeros_like(labels)
    provenance[roi][take] = 13
    provenance[roi][thin] = 14
    return out, provenance, dict(log, status="repaired")
