"""Non-destructive fallback for unsupported six- and eight-sided lid frames."""

import json
import cv2 as cv
import numpy as np
from face_v2.pipeline import record
from .plane import propose, project
from .registration import coarse, refine
from .field import estimate
from .align import align, transfer


def recover(photo, mask):
    options = propose(photo, mask)
    seeds = []
    for i, (_, p, H, err, info) in enumerate(options[:16]):
        if any(
            cv.intersectConvexConvex(p, z[1])[0]
            / max(cv.contourArea(p), cv.contourArea(z[1]))
            > 0.935
            for z in options[:i]
        ):
            continue
        score, Z = coarse(photo, mask, p, H)
        if not np.isfinite(score) or score < 0.265:
            continue
        res = refine(photo, mask, p, H, Z)
        if res is None:
            continue
        R, quality, z = res
        c = project(np.float32([[0, 0]]), np.linalg.inv(R))[0]
        if (
            not np.isfinite(c).all()
            or cv.pointPolygonTest(p, tuple(map(float, c)), False) <= 0
        ):
            continue
        seeds.append((float(score), p, c, info, H))
    if len(seeds) < 2:
        return
    best = max(seeds, key=lambda s: s[0])
    center = best[2]
    peers = [
        s
        for s in seeds
        if len(s[1]) == len(best[1])
        and np.linalg.norm(s[2] - center) < 0.018 * max(mask.shape)
    ]
    if len(peers) < 2:
        return
    candidates = []
    for score, p, c, info, H in peers:
        model = estimate(photo, mask, p, center)
        if model is None or not np.isfinite(model[1]) or model[1] < 0.45:
            continue
        al = align(photo, mask, p, model)
        if al is None:
            continue
        warp, stats, support = al
        if stats["rim_matches"] < 12 or stats["p90"] > 8:
            continue
        rank = model[1] - 0.01 * stats["p90"] + 0.3 * stats["bracketed"]
        candidates.append((rank, p, model, warp, stats, support, info, H))
    if not candidates:
        return
    _, p, model, warp, stats, support, info, H = max(candidates, key=lambda s: s[0])
    image, add = transfer(photo, mask, p, model, warp, support)
    if not add.any():
        return
    z, q, c, span = model
    A, W, scale = warp
    geometry = dict(
        status="detected",
        kind="inlay_frame",
        sides=len(p),
        corners=p.tolist(),
        support=info,
        frame_normalization=H.tolist(),
        frame_inverse=np.linalg.inv(H).tolist(),
        agreeing_frames=len(peers),
        center_seed=c.tolist(),
        estimated_center=(c + span * z[0]).tolist(),
        half_turn_degrees=180,
        midpoint_coefficients=z.tolist(),
        span=float(span),
        visible_correlation=q,
        local_checks_800px=stats,
        control_points=A.tolist(),
        weights=W.tolist(),
    )
    return image, add, geometry


def finish_plane(photo, mask, base, first, dest, write):
    if mask.dtype != np.bool_ or photo.shape[:2] != mask.shape or not mask.any():
        raise ValueError("Invalid binary mask")
    prior = json.loads((base / "report.json").read_text())
    old = cv.imread(str(base / "restored.png"))
    src = cv.imread(str(base / "restored_source.png"), -1)
    if (
        old is None
        or old.shape != photo.shape
        or src is None
        or src.shape != mask.shape
        or src[~mask].any()
        or not np.array_equal(old[~mask], photo[~mask])
    ):
        raise ValueError("Invalid baseline")
    dest.mkdir(exist_ok=True, parents=True)
    image = old.copy()
    labels = src.copy()
    add = np.zeros_like(mask)
    face = (
        json.loads((first / "face.json").read_text())
        if (first / "face.json").is_file()
        else {}
    )
    info = dict(status="preserved", reason="previous_solution_or_no_rejected_face")
    if (
        not src.any()
        and prior["status"] == "needs_review"
        and face.get("status") == "needs_review"
    ):
        clean = photo.copy()
        clean[mask] = 127
        info = dict(status="needs_review", reason="insufficient_geometry_or_matching")
        try:
            proposal = recover(clean, mask)
        except (
            ValueError,
            cv.error,
            np.linalg.LinAlgError,
            ZeroDivisionError,
            FloatingPointError,
        ) as err:
            proposal = None
            info.update(reason="geometry_rejected", detail=str(err))
        if proposal is not None:
            result, add, info = proposal
            image[add] = result[add]
            labels[add] = 20
            overlay = clean.copy()
            cv.polylines(
                overlay,
                [np.rint(info["corners"]).astype(np.int32)],
                True,
                (65, 235, 110),
                6,
                cv.LINE_AA,
            )
            cv.drawMarker(
                overlay,
                tuple(np.rint(info["estimated_center"]).astype(int)),
                (0, 200, 255),
                cv.MARKER_CROSS,
                42,
                6,
            )
            write(dest / "frame.png", overlay)
    if (
        (add & ~mask).any()
        or not np.array_equal(image[~add], old[~add])
        or not np.array_equal(labels[~add], src[~add])
    ):
        raise RuntimeError("Protected pixels changed")
    left = mask & (labels == 0)
    for name, pixels in [
        ("restored", image),
        ("restored_source", labels),
        ("unresolved_final", np.uint8(left) * 255),
        ("added", np.uint8(add) * 255),
    ]:
        write(dest / (name + ".png"), pixels)
    record(dest, "frame.json", info)
    return dict(
        version="1.13",
        mode="aligned_half_turn_proposal" if add.any() else "preserved_1.12",
        status=(
            ("partial" if left.any() else "complete") if add.any() else prior["status"]
        ),
        previous_coverage=prior["coverage"],
        coverage=float(1 - left.sum() / mask.sum()),
        added_pixels=int(add.sum()),
        unresolved_pixels=int(left.sum()),
        outside_changed=0,
        protected_changed=0,
        whole_box_eligibility="unknown",
        source_legend={
            **prior["source_legend"],
            "20": "Same-lid half-turn with local registration",
        },
        geometry={
            k: v for k, v in info.items() if k not in ("control_points", "weights")
        },
    )
