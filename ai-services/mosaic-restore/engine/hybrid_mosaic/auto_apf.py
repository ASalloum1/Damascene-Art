"""Image-specific APF on the automatically detected motif. No reference or preset tips."""

import json
from pathlib import Path
from time import monotonic
import cv2 as cv
import numpy as np
from auto_face import polygon
from auto_rotation import export_rotation, missing_core, warp, rot, gradients, similarity

HERE = Path(__file__).parent
SETTINGS = HERE / "auto_apf.json"


def period(sym):
    # A geometric turn can swap materials. Only use a subgroup supported by appearance.
    n = sym["order"]
    turns = {round(row["angle_deg"], 4): row for row in sym["visible_color_comparisons"]}
    for folds in range(n, 2, -1):
        if n % folds:
            continue
        tests = [turns.get(round(360 * k / folds, 4)) for k in range(1, folds // 2 + 1)]
        if all(t and t["distinct"] for t in tests):
            return folds
    return None


def grid(sym, cfg):
    lo, hi = sym["radial_support"]
    r = cfg["radius_px"]
    mid = r + 20
    # Native to rectified coordinates; the network sees 1.20 units at the last verified ring.
    G = np.array([[r / hi, 0, mid], [0, r / hi, mid], [0, 0, 1.0]])
    P = G @ np.linalg.inv(sym["plane_px"])
    yy, xx = np.indices((2 * mid + 1, 2 * mid + 1), dtype=np.float32)
    rad = np.hypot(xx - mid, yy - mid) / r
    plane = np.array([[r / 1.2, 0, mid], [0, r / 1.2, mid], [0, 0, 1.0]])
    return P, plane, rad, (rad >= lo / hi) & (rad <= 1.0)


def holdouts(visible, band, cfg):
    # Entire blocks, including the guard margin, are excluded from optimization.
    y, x = np.indices(band.shape, dtype=np.int32)
    a = cfg["probe_side"]
    pattern = (x // a + 5 * (y // a)) % 17 == 3
    hold = visible & band & pattern
    return hold, cv.erode(np.uint8(hold), np.ones((7, 7), np.uint8)) > 0


def train(photo, mask, report, work, write):
    cfg = json.loads(SETTINGS.read_text())
    sym = report["symmetry"]
    skipped = lambda reason: dict(status="skipped", reason=reason)
    if sym["status"] != "detected":
        return skipped("no_symmetry")
    folds = period(sym)
    if folds is None:
        return skipped("no_verified_appearance_period")
    face = polygon(mask.shape, report["face"]["corners"])
    known = face & ~mask
    obs = photo.copy()
    obs[~known] = 127
    P, plane, rad, band = grid(sym, cfg)
    inv = np.linalg.inv(P)
    visible = warp(np.float32(known), P, band.shape) > 0.99999
    damaged = warp(obs, P, band.shape)
    damaged[~visible] = 127
    hold, test = holdouts(visible, band, cfg)
    if test.sum() < cfg["min_probes"]:
        return skipped("few_validation_pixels")
    support = np.zeros_like(band, np.uint8)
    for k in range(1, folds):
        H = plane @ rot(k * 360 / folds) @ np.linalg.inv(plane)
        support += warp(np.float32(visible & ~hold), H, band.shape) > 0.99999
    min_support = min(folds - 1, cfg["min_support"])
    usable = band & (support >= min_support)
    target = (
        mask
        & face
        & ~missing_core(mask, sym)
        & (warp(np.float32(usable), inv, mask.shape) > 0.99999)
    )
    if target.sum() < cfg["min_component"]:
        return skipped("no_repeated_target")
    # Never present the probe RGB values to the learner. Nothing is fitted on rotation output.
    from field import learn
    import torch

    torch.set_num_threads(cfg["threads"])
    config = json.loads((HERE / "field_adaptive.json").read_text())
    config.update(folds=folds)
    canvas = damaged.copy()
    canvas[hold | ~band] = 127
    t = monotonic()
    pred, model, losses = learn(canvas, ~visible | ~band, hold, config, plane)
    elapsed = monotonic() - t
    torch.save(model.state_dict(), work / "weights.pt")
    del model
    # Validation and inference are kept on different coordinates.
    write(work / "probes.png", np.uint8(test) * 255)
    write(work / "probe_prediction.png", pred)
    write(work / "apf_support.png", np.uint8(target) * 255)
    proposal = photo.copy()
    proposal[mask] = 127
    proposal[target] = warp(pred, inv, mask.shape)[target]
    write(work / "apf.png", proposal)
    return dict(
        status="trained",
        seconds=round(elapsed, 2),
        config=config,
        torch=str(torch.__version__),
        losses_every_100=losses,
        held_out=int(hold.sum()),
        check_pixels=int(test.sum()),
        training_pixels=int((visible & band & ~hold).sum()),
        supported=int(target.sum()),
        native_to_grid=P.tolist(),
        network_plane=plane.tolist(),
        settings=cfg,
    )


def quality(ref, pred, check):
    """Check intensity, direction and gradient strength on untrained blocks."""

    def edges(im):
        gray = cv.cvtColor(im, cv.COLOR_BGR2GRAY)
        return gradients(gray)

    a, b = edges(ref), edges(pred)
    corr = similarity(a, b, check)
    mae = float(np.abs(ref[check].astype(np.float32) - pred[check]).mean())
    strength = float(np.linalg.norm(b[check]) / max(np.linalg.norm(a[check]), 1.0))
    return dict(
        pixels=int(check.sum()),
        gradient=corr,
        mae=mae,
        contrast=strength,
        score=corr - 0.004 * mae - 0.25 * abs(1 - strength),
    )


def acceptable(q, cfg):
    return (
        q["pixels"] >= cfg["min_probes"]
        and q["gradient"] >= cfg["min_gradient"]
        and q["mae"] <= cfg["max_mae"]
        and cfg["min_contrast"] <= q["contrast"] <= 1.45
    )


def decide(photo, mask, rotation, ids, report, training, work):
    src = np.zeros_like(mask, np.uint8)
    src[ids > 0] = 1
    result = rotation.copy()
    decisions = []
    if training["status"] != "trained":
        return result, src, decisions
    cfg = training["settings"]

    def read(name, mode=1):
        a = cv.imread(str(work / (name + ".png")), mode)
        if a is None:
            raise ValueError("Missing APF diagnostics: " + name)
        return a

    support = read("apf_support", 0) > 0
    candidate = read("apf")
    test = read("probes", 0) > 0
    pred = read("probe_prediction")
    face = polygon(mask.shape, report["face"]["corners"])
    known = face & ~mask
    obs = photo.copy()
    obs[~known] = 127
    P = np.array(training["native_to_grid"])
    ref = warp(obs, P, test.shape)
    # Evaluate against the selected donor's projected pixels, with no hidden source.
    # This is a conservative proxy for rotation, not a second fit of the full pipeline.
    q = quality(ref, pred, test)
    decisions.append(dict(action="validate", apf=q, passed=acceptable(q, cfg)))
    if not acceptable(q, cfg):
        return result, src, decisions
    take = (ids == 0) & support

    # Keep very small, disconnected specks unresolved.
    def substantial(zone):
        n, labels, stats, _ = cv.connectedComponentsWithStats(np.uint8(zone))
        ok = stats[:, cv.CC_STAT_AREA] >= cfg["min_component"]
        ok[0] = False
        return ok[labels]

    take = substantial(take)
    decisions.append(dict(action="extend", pixels=int(take.sum())))
    for code in np.unique(ids[support & (ids > 0)]):
        area = support & (ids == code)
        if area.sum() < cfg["min_component"]:
            continue
        row = report["proposals"][int(code) - 1]
        T = P @ np.array(row["donor_to_image"])
        valid = warp(np.float32(known), T, test.shape) > 0.99999
        region = warp(np.float32(area), P, test.shape) > 0.5
        distance = cv.distanceTransform(np.uint8(~region), cv.DIST_L2, 5)
        check = (
            test & (cv.erode(np.uint8(valid), np.ones((11, 11), np.uint8)) > 0) & (distance < 125)
        )
        record = dict(donor=int(code), action="retain", checks=int(check.sum()))
        decisions.append(record)
        if check.sum() < cfg["min_probes"]:
            continue
        apf = quality(ref, pred, check)
        donor = quality(ref, warp(obs, T, test.shape), check)
        record.update(apf=apf, donor_proxy=donor)
        # Do not let a smooth colour match erase sharp inlay or split a sound donor seam.
        extent = area.sum() / (ids == code).sum()
        if (
            extent >= 0.95
            and acceptable(apf, cfg)
            and apf["contrast"] >= 0.83 * donor["contrast"]
            and apf["score"] > donor["score"] + cfg["min_quality_gain"]
            and apf["mae"] <= donor["mae"]
        ):
            use = substantial(area)
            take |= use
            record.update(action="replace", pixels=int(use.sum()))
    if (take & (~mask | ~face)).any():
        raise ValueError("Invalid APF target")
    result[take] = candidate[take]
    src[take] = 2
    return result, src, decisions


def finish(photo, mask, r, t, work, write):
    rotation = cv.imread(str(work / "rotation.png"))
    ids = cv.imread(str(work / "donor_id.png"), -1)
    result, src, decisions = decide(photo, mask, rotation, ids, r, t, work)
    pending = mask & (src == 0)
    if not np.array_equal(result[~mask], photo[~mask]) or src[~mask].any():
        raise ValueError("Changed pixels outside damage")
    if np.any((ids > 0) & pending) or not np.all(result[pending] == 127):
        raise ValueError("Lost an accepted rotation or exposed hidden content")
    # A separate conservative ablation preserves every accepted native donor.
    extension = rotation.copy()
    new_pixels = (src == 2) & (ids == 0)
    extension[new_pixels] = result[new_pixels]
    write(work / "extend_only.png", extension)
    write(work / "combined.png", result)
    write(work / "source.png", src)
    write(work / "remaining.png", np.uint8(pending) * 255)
    return dict(
        status=("partial" if pending.any() else "complete") if src.any() else "needs_review",
        whole_box_eligibility="unknown",
        rotation=r["status"],
        rotation_coverage=r["coverage"],
        training=t,
        decisions=decisions,
        source_legend={0: "untouched or unresolved", 1: "rotation", 2: "APF"},
        extended=int(((src == 2) & (ids == 0)).sum()),
        replaced=int(((src == 2) & (ids > 0)).sum()),
        unresolved_pixels=int(pending.sum()),
        coverage=float((src > 0).sum() / mask.sum()),
        outside_changed=0,
    )


def export_apf(photo, mask, work, write):
    r = export_rotation(photo, mask, work, write)
    (work / "rotation.json").write_text(json.dumps(r, indent=2))
    t = train(photo, mask, r, work, write)
    (work / "training.json").write_text(json.dumps(t, indent=2))
    return finish(photo, mask, r, t, work, write)
