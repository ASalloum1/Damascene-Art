"""Planar wooden inlay. Fit the motif separately from the outer rim."""

import json
from pathlib import Path
import cv2 as cv
import numpy as np
from auto_face import polygon
from face_v3.plane import project, propose
from face_v3.registration import coarse, refine
from face_v3.field import estimate
from face_v3.align import align, transfer
from face_v4.plane import unit

cfg = json.loads(Path(__file__).with_name("config.json").read_text())


def frames(photo, mask, prior):
    if (
        prior.get("face") in ("previous", "verified_for_transfer")
        and len(prior.get("corners", [])) == 4
    ):
        p = np.float32(prior["corners"])
        if cv.isContourConvex(p):
            yield p, cv.getPerspectiveTransform(p, unit), "prior_quad"
    seen = []
    for _, p, h, err, info in propose(photo, mask):
        if len(seen) >= cfg["maximum_frames"]:
            break
        if err > 0.05 or any(
            p.shape == v.shape
            and np.linalg.norm(p - v, axis=1).mean() < max(mask.shape) * 0.006
            for v in seen
        ):
            continue
        seen.append(p)
        yield p, h, "inlay_polygon"


def supported(h, p):
    z = p @ h[2, :2] + h[2, 2]
    return (
        np.isfinite(h).all()
        and z.min() * z.max() > 0
        and np.abs(z).max() < 4 * np.abs(z).min()
        and abs(np.linalg.det(h)) > 1.0e-14
    )


def recover(photo, mask, missing, prior):
    trials = []
    best = None
    for p, h, kind in frames(photo, mask, prior):
        domain = polygon(mask.shape, p)
        if domain[mask].mean() < cfg["minimum_mask_support"] or not supported(h, p):
            continue
        rough, Z = coarse(photo, mask, p, h)
        if Z is None or not np.isfinite(rough) or rough < cfg["min_coarse"]:
            continue
        result = refine(photo, mask, p, h, Z)
        if result is None:
            continue
        R, quality, _ = result
        if (
            not supported(R, p)
            or not np.isfinite(quality)
            or quality < cfg["min_refined"]
        ):
            continue
        center = project(np.float32([[0, 0]]), np.linalg.inv(R))[0]
        if cv.pointPolygonTest(p, tuple(map(float, center)), False) <= 0:
            continue
        # The inset only chooses controls. Never shrink or enlarge the actual delivery mask here.
        for inset in cfg["inner_scales"]:
            inner = np.float32(center + (p - center) * inset)
            trial = dict(
                frame=kind,
                sides=len(p),
                inset=inset,
                coarse=float(rough),
                refined=float(quality),
                accepted=False,
            )
            trials.append(trial)
            model = estimate(photo, mask, inner, center)
            if model is None or not np.isfinite(model[1]):
                continue
            trial["correlation"] = float(model[1])
            if model[1] < cfg["min_correlation"]:
                continue
            fit = align(photo, mask, p, model)
            if fit is None:
                continue
            warp, stats, support = fit
            trial["checks"] = stats
            if (
                stats["checks"] < cfg["min_checks"]
                or stats["rim_matches"] < cfg["min_rim_matches"]
                or stats["p90"] > cfg["max_p90"]
                or stats["bracketed"] < cfg["min_support"]
                or stats["inliers"] < cfg["min_inlier_fraction"] * stats["checks"]
            ):
                continue
            trial["accepted"] = True
            merit = (
                model[1]
                + 0.20 * stats["inliers"] / stats["checks"]
                - 0.025 * stats["p90"]
                - 0.08 * (1 - inset)
            )
            if best is None or merit > best[0]:
                best = (merit, p, R, center, model, warp, support, len(trials) - 1, h)
    if best is None:
        return None, trials
    _, p, R, center, model, warp, support, idx, frame = best
    patch, valid = transfer(photo, mask, p, model, warp, support)
    add = valid & missing
    if add.sum() < max(64, cfg["min_added"] * mask.sum()):
        add[:] = False
    # The outer frame describes the face. The motif may have a different projective center.
    u = project(p, frame)
    scale = 860 / max(np.ptp(u, axis=0))
    off = 20 - scale * u.min(0)
    H = np.array([[scale, 0, off[0]], [0, scale, off[1]], [0, 0, 1.0]]) @ frame
    size = np.ceil(np.ptp(u, axis=0) * scale + 41).astype(int).tolist()
    z, _, c, span = model
    diag = dict(
        selected=idx,
        corners=p.tolist(),
        center=center.tolist(),
        image_to_face=H.tolist(),
        image_to_motif=R.tolist(),
        motif_to_image=np.linalg.inv(R).tolist(),
        face_to_image=np.linalg.inv(H).tolist(),
        rectified_size=size,
        midpoints=z.tolist(),
        span=float(span),
        controls=warp[0].tolist(),
        weights=warp[1].tolist(),
        control_scale=float(warp[2]),
    )
    return (patch, add, diag), trials
