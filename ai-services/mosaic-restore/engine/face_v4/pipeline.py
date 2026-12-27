"""Non-destructive, masked recovery for rectangular inlay planes."""

from pathlib import Path
import json
import cv2 as cv, numpy as np
from .registration import estimate
from .match import paired
from .reflect import mirrors
from .plane import project, valid, rectify, polygon
from refine_rotation import CONFIG, erode, correlation
from auto_rotation import native
from material.pipeline import correct
from preference.choose import choose

cfg = json.loads(Path(__file__).with_name("config.json").read_text())


def attempt(photo, mask, old, src, prior):
    diagnostics = []
    if not (mask & (src == 0)).any() or min(mask.shape) < 96:
        return None, None, diagnostics
    choices = estimate(photo, mask)
    if not choices:
        return None, None, diagnostics
    # A verified previous plane bounds any extension of a partial solution.
    bound = np.ones_like(mask)
    if prior.get("status") == "detected" and "corners" in prior:
        bound = polygon(mask.shape, prior["corners"])
    seed = None
    best = None
    for q, p, f, R, c, merit, b, v in choices[:2]:
        # Prefer measured lines. Intersect with the opposite footprint at sampling.
        domain = polygon(mask.shape, p) & bound
        if (mask & domain).sum() < mask.sum() * 0.15:
            continue
        if seed is None and q >= cfg["min_grid_score"]:
            seed = p
        models = []
        hit = paired(photo, mask, p, True)
        if hit is None:
            hit = paired(photo, mask, p, False)
        if hit is not None:
            models.append(("paired", *hit))
        if q >= cfg["min_grid_score"]:
            models.append(("dense", R, dict(heldout=q)))
        models.extend(mirrors(photo, mask, p))
        for name, M, evidence in models:
            A = (
                M
                if name.startswith("mirror")
                else np.linalg.inv(M) @ np.diag([-1.0, -1.0, 1.0]) @ M
            )
            reflected = project(p, A)
            if not np.isfinite(reflected).all() or not cv.isContourConvex(reflected):
                continue
            common = polygon(mask.shape, reflected) & domain
            agreement = float(common.sum() / domain.sum())
            if agreement < cfg["min_agreement"]:
                continue
            # Only use a connected overlap of the two measured frame footprints.
            face = erode(common, 2)
            goal = face & mask
            if goal.sum() < cfg["min_target_fraction"] * mask.sum():
                continue
            view = photo.copy()
            view[~face] = 127
            roi, take, patch, info = native(
                view, mask, face, goal, A, json.loads(CONFIG.read_text())
            )
            quality = info["correlation"][int(info["alignment_used"])]
            err = info["color_mae"][int(info["color_used"])]
            new = take & (src[roi] == 0)
            stats = dict(
                method=name,
                evidence=evidence,
                agreement=agreement,
                check=info,
                proposed=int(new.sum()),
                accepted=False,
            )
            diagnostics.append(stats)
            if (
                quality is None
                or quality < cfg["min_verified_rim"]
                or (name == "dense" and quality < 0.22 and q < 0.32)
                or err is None
                or err > cfg["max_rim_mae"]
                or info["check_pixels"] < cfg["min_rim_pixels"]
                or new.sum() < cfg["min_target_fraction"] * mask.sum()
            ):
                continue
            if src.any():
                overlap = erode(take & (src[roi] > 0), 5)
                score = (
                    correlation(old[roi], patch, overlap)
                    if overlap.sum() > max(500, 0.1 * new.sum())
                    else None
                )
                stats["overlap_correlation"] = score
                if score is None or score < cfg["min_overlap_correlation"]:
                    continue
            candidate = old.copy()
            add = np.zeros_like(mask)
            add[roi] = new
            candidate[roi][new] = patch[new]
            rank = quality + 0.18 * new.sum() / mask.sum() - 0.002 * err
            stats["accepted"] = True
            if best is None or rank > best[0]:
                best = (rank, candidate, add, p, face, A, len(diagnostics) - 1)
    return best, seed, diagnostics


def finish(photo, mask, base, dest, write):
    if mask.dtype != np.bool_ or photo.shape[:2] != mask.shape or not mask.any():
        raise ValueError("bad mask")
    load = lambda p: json.loads(p.read_text())
    r = load(base / "report.json")
    old = cv.imread(str(base / "restored.png"))
    src = cv.imread(str(base / "restored_source.png"), -1)
    unresolved = cv.imread(str(base / "unresolved_final.png"), 0) > 0
    if (
        r["version"] != "1.16"
        or not np.array_equal(old[~mask], photo[~mask])
        or src[~mask].any()
        or not np.array_equal(unresolved, mask & (src == 0))
    ):
        raise ValueError("invalid baseline")
    planeFile = base
    for n in range(15, 8, -1):
        planeFile = planeFile / f"baseline_1_{n}"
    prior = load(planeFile / "face.json")
    clean = photo.copy()
    clean[mask] = 127
    best, p, stats = attempt(clean, mask, old, src, prior)
    out = old.copy()
    labels = src.copy()
    add = np.zeros_like(mask)
    report = dict(
        version=cfg["version"],
        baseline_sha256=r["restored_sha256"],
        previous_coverage=r["coverage"],
        previous_face=prior["status"],
        mode="preserved",
        trials=stats,
        whole_box_eligibility="unknown",
        source_legend={
            **r["source_legend"],
            "21": "Inlay symmetry with boundary check",
        },
    )
    if best is not None:
        _, candidate, add, p, face, A, idx = best
        meta = dict(status="detected", corners=p.tolist())
        tuned, hint, light = correct(clean, mask, candidate, np.uint8(add), {}, meta)
        new, wt, decision = choose(candidate, tuned, mask, add, hint, {})
        out[add] = new[add]
        labels[add] = 21
        report.update(
            mode=(
                "verified_reflection"
                if stats[idx]["method"].startswith("mirror")
                else "verified_half_turn"
            ),
            selected=idx,
            donor_transform=A.tolist(),
            color=decision,
            photometry=light,
        )
    else:
        if prior.get("status") == "detected":
            p = np.float32(prior["corners"])
        face = polygon(mask.shape, p) if p is not None else np.zeros_like(mask)
    if p is not None:
        H, size, _ = rectify(p)
        report.update(
            corners=p.tolist(),
            image_to_face=H.tolist(),
            face_to_image=np.linalg.inv(H).tolist(),
            rectified_size=list(size),
        )
    report["face"] = (
        "verified_for_transfer"
        if best is not None
        else (
            "previous"
            if prior["status"] == "detected"
            else ("candidate_only" if p is not None else "unresolved")
        )
    )
    left = mask & (labels == 0)
    if (
        (add & ~(mask & face)).any()
        or not np.array_equal(out[~add], old[~add])
        or (add & (src > 0)).any()
        or not np.array_equal(out[~mask], photo[~mask])
        or not np.all(out[left] == 127)
    ):
        raise RuntimeError("invalid composite")
    overlay = clean.copy()
    if p is not None:
        cv.polylines(
            overlay,
            [np.rint(p).astype(np.int32)],
            True,
            (65, 235, 110),
            max(2, round(max(mask.shape) / 350)),
            cv.LINE_AA,
        )
    if best is not None:
        overlay = clean.copy()
        contours, _ = cv.findContours(
            np.uint8(face), cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE
        )
        cv.drawContours(
            overlay,
            contours,
            -1,
            (65, 235, 110),
            max(2, round(max(mask.shape) / 350)),
            cv.LINE_AA,
        )
    excluded = mask & ~face
    overlay[excluded] = np.uint8([65, 80, 209])
    overlay[face & mask] = np.uint8([220, 159, 74])
    report.update(
        coverage=float((labels > 0).sum() / mask.sum()),
        added_pixels=int(add.sum()),
        unresolved_pixels=int(left.sum()),
        outside_changed=0,
        previous_changed=0,
        excluded_pixels=int(excluded.sum()),
        status=(
            "complete"
            if not left.any()
            else ("partial" if labels.any() else "needs_review")
        ),
    )
    dest.mkdir(parents=True, exist_ok=True)
    for name, im in [
        ("restored", out),
        ("restored_source", labels),
        ("unresolved_final", np.uint8(left) * 255),
        ("added", np.uint8(add) * 255),
        ("support", np.uint8(face) * 255),
        ("excluded", np.uint8(excluded) * 255),
        ("face_overlay", overlay),
    ]:
        write(dest / (name + ".png"), im)
    return report
