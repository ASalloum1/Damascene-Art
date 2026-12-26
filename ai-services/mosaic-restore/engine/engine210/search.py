"""Generate pose hypotheses from masked pixels only, retaining the original pose."""

from pathlib import Path
import json
import cv2 as cv
import numpy as np
from engine137 import planes
from auto_face import polygon
import auto_symmetry as sym
import auto_rotation as rotation
from engine142.score import Score

CFG = json.loads(Path(__file__).with_name("policy.json").read_text())


def load_core(baseline, hashes):
    for p in baseline.rglob("baseline_1_6/rotation.json"):
        record = json.loads(p.with_name("report.json").read_text())
        if all(record.get(k) == h for k, h in hashes.items()):
            return json.loads(p.read_text())
    return {}


def bounds(mask, face):
    # Conservative synthetic diagnostic for this projection only. Never substitutes for preflight.
    domain = polygon(mask.shape, face["corners"])
    if (mask & ~domain).any():
        return None
    H = np.array(face["image_to_face"])
    w, h = face["rectified_size"]

    def mass(a):
        return cv.warpPerspective(np.float32(a), H, (w, h)).sum(dtype=np.float64)

    return float(
        mass(domain & (cv.dilate(np.uint8(mask), np.ones((3, 3), "uint8")) > 0))
        / max(1, mass(domain))
    )


def alternatives(obs, mask, first, synthetic):
    g = cv.GaussianBlur(cv.cvtColor(obs, cv.COLOR_BGR2GRAY), (5, 5), 1.2)
    initial = polygon(mask.shape, first["corners"]) if first else None
    pool = []
    for p, H, size, err, e, visible, kind in planes.candidates(obs, mask):
        c, tiles = planes.symmetry(g, mask, p, H, size)
        if tiles < CFG["min_face_blocks"] or c < CFG["min_face_half_turn"]:
            continue
        domain = polygon(mask.shape, p)
        if initial is not None:
            a, b = sorted([domain.sum(), initial.sum()])
            if (
                a < CFG["min_size_ratio"] * b
                or (domain & initial).sum() < CFG["min_common_fraction"] * a
            ):
                continue
        f = dict(
            status="detected",
            method=kind,
            corners=p.tolist(),
            side_count=len(p),
            rectified_size=list(size),
            image_to_face=H.tolist(),
            face_to_image=np.linalg.inv(H).tolist(),
            half_turn=c,
            matched_blocks=tiles,
            edge_support=e.tolist(),
        )
        frac = bounds(mask, f)
        if frac is None or synthetic and frac > 0.40:
            continue
        f["projected_fraction_with_margin"] = frac
        pool.append((cv.contourArea(p), c + 0.14 * float(e.mean()) - err, f))
    if not pool:
        return
    # The outer outline and a strongly symmetric internal frame may be different planes of support.
    outer = max(pool, key=lambda z: z[0])
    picked = []
    for area, score, f in [outer] + sorted(pool, key=lambda z: z[1], reverse=True):
        if any(min(u, area) / max(u, area) > 0.91 for u in picked):
            continue
        picked.append(area)
        yield f
        if len(picked) >= CFG["max_alternate_faces"]:
            break


def order_variant(obs, mask, f, s):
    # Rebuild an independently supported alternative order in its own local basis.
    if s.get("status") != "detected":
        return None
    choices = [
        d
        for d in s.get("candidates", [])
        if d["order"] != s["order"]
        and d["supported"]
        and d["check"] >= CFG["min_order_check"]
    ]
    if not choices:
        return None
    d = max(choices, key=lambda a: a["check"] + a["fit"])
    _, _, T = sym.prepare(obs, mask, f)
    mid = rotation.xy([s["center_xy"]], T)[0]
    uv = np.eye(3)
    uv[:2, :2] = d["basis"]
    uv[:2, 2] = mid
    P = np.linalg.inv(T) @ uv
    P /= P[2, 2]
    return dict(
        s,
        order=d["order"],
        angle_deg=360 / d["order"],
        plane_px=P.tolist(),
        radial_support=d["radii"],
        scope="alternative_verified_order",
    )


def generate(obs, mask, core, synthetic):
    first = core.get("face", {})
    if first.get("status") != "detected" or bounds(mask, first) is None:
        first = None
    prior = core.get("symmetry", {})
    if prior.get("status") != "detected":
        prior = None
    poses = []
    faces = []
    seen = set()

    def offer(f, s, why):
        if not s or s.get("status") != "detected":
            return
        P = np.array(s["plane_px"])
        c = np.rint(s["center_xy"]).astype(int)
        if (
            not np.isfinite(P).all()
            or not polygon(mask.shape, f["corners"])[c[1], c[0]]
        ):
            return
        key = (
            tuple(np.rint(np.array(f["corners"]).ravel() / 2)),
            s["order"],
            tuple(np.round(P.ravel(), 4)),
        )
        if key in seen:
            return
        seen.add(key)
        poses.append((why, f, s))

    if first:
        faces.append(first)
        offer(
            first,
            order_variant(obs, mask, first, prior or {}),
            "existing_frame_other_order",
        )
    for f in alternatives(obs, mask, first, synthetic):
        faces.append(f)
        s = sym.analyze(obs, mask, f)
        offer(f, prior, "different_frame_original_motif")
        offer(f, s, "refit_motif")
        offer(f, order_variant(obs, mask, f, s), "refit_other_order")
    return faces, poses[: CFG["max_rotation_trials"]]


def quality(probe, photo, done):
    row = probe.evaluate(photo, done)
    row["line_samples"] = probe.n
    row["width_samples"] = probe.pairs
    return row


def accept(old, new):
    if new["coverage"] < old["coverage"]:
        return False, "coverage_regression"
    if new["line_samples"] < CFG["min_lines"]:
        return False, "few_line_samples"
    if new["detail"] < CFG["min_detail"]:
        return False, "low_detail"
    if new["seam"] < old["seam"] * CFG["min_seam_ratio"]:
        return False, "seam_regression"
    gain = new["coverage"] - old["coverage"]
    for name in ("connection", "direction", "width"):
        if new[name] + CFG["max_geometry_loss"] < old[name]:
            return False, name + "_regression"
    if new["score"] < old["score"] + CFG["min_gain"]:
        return False, "insufficient_gain"
    if gain < CFG["min_completion_gain"] and new["connection"] <= old["connection"]:
        return False, "no_connection_gain"
    return True, "verified_improvement"


def shortlist(obs, mask, core, synthetic):
    faces, poses = generate(obs, mask, core, synthetic)
    probe = Score(obs, ~mask, mask)
    trials = []
    best = None
    for why, f, s in poses:
        cv.setRNGSeed(0)
        a, ids, r = rotation.restore(obs, mask, f, s)
        score = quality(probe, a, ids > 0)
        # A fully hidden central rosette has no rotational donor. Prefer tested high order
        # over a half-turn, and re-estimate the support of the central motif.
        check = max(
            [d["check"] for d in s.get("candidates", []) if d["order"] == s["order"]]
            + [0]
        )
        central = s["center_occluded"] and s["order"] >= 6
        merit = (
            score["score"] + 0.22 * score["coverage"]
            if ids.any()
            else (-1 + 0.1 * check + 0.01 * s["order"] if central else -2)
        )
        trials.append(
            dict(
                kind=why,
                face=faces.index(f),
                angle_order=s["order"],
                center=s["center_xy"],
                plane=s["plane_px"],
                band=s["radial_support"],
                rotation=score,
                angles=[x["angle"] for x in r.get("selected", [])],
                merit=merit,
            )
        )
        if (ids.any() or central) and (best is None or merit > best[0]):
            best = (merit, len(trials) - 1, f, s)
    return (
        probe,
        dict(faces=faces, trials=trials, shortlisted=best[1] if best else None),
        best,
    )
