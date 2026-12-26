"""Only extend unresolved, opposed areas. Guide placement with the previous join, never sample it."""

from wood_join.pipeline import read, geometry
from wood_join.register import mapping, sample
from wood_join.tone import adjust
from .orbit import cfg, detect
from .refine import candidate
from adaptive.seam import repair
import cv2 as cv, numpy as np


def patches(left, geo, mag):
    n, cc, stats, _ = cv.connectedComponentsWithStats(np.uint8(left))
    ids = [i for i in range(1, n) if stats[i, 4] >= cfg["min_area"] * mag**2]
    if len(ids) < 2:
        return []
    result = []
    for i in ids:
        x, y, w, h, _ = stats[i]
        roi = np.s_[y : y + h, x : x + w]
        points, rel = mapping(geo, roi, (h, w))
        partner = sample(np.float32(cc), points, cv.INTER_NEAREST)[cc[roi] == i]
        overlap, j = max((float((partner == j).mean()), j) for j in ids if j != i)
        if overlap < cfg["pair_overlap"] or rel[cc[roi] == i].mean() < 0.95:
            continue
        pad = round(135 * mag)
        roi = np.s_[
            max(0, y - pad) : min(y + h + pad, left.shape[0]),
            max(0, x - pad) : min(x + w + pad, left.shape[1]),
        ]
        result.append((i, j, overlap, roi, cc[roi] == i))
    return [r for r in result if any(a == r[1] and b == r[0] for a, b, *_ in result)]


def finish(photo, mask, base, dest, write, legacy=None):
    if mask.dtype != np.bool_ or photo.shape[:2] != mask.shape or not mask.any():
        raise ValueError("invalid mask")
    prev = read(base / "report.json")
    old = cv.imread(str(base / "restored.png"))
    labels = cv.imread(str(base / "restored_source.png"), -1)
    left = cv.imread(str(base / "unresolved_final.png"), 0) > 0
    if (
        prev["version"] != "1.23"
        or labels.shape != mask.shape
        or not np.array_equal(old[~mask], photo[~mask])
        or labels[~mask].any()
        or not np.array_equal(left, mask & (labels == 0))
    ):
        raise ValueError("baseline mismatch")
    obs = photo.copy()
    obs[mask] = 127
    report = dict(
        version=cfg["version"],
        status=prev["status"],
        mode="preserved",
        previous_coverage=prev["coverage"],
        baseline_sha256=prev["restored_sha256"],
        whole_box_eligibility="unknown",
        source_legend={
            **prev["source_legend"],
            "31": "Same-lid quarter turn, checked on visible wood. Inferred pattern.",
        },
        decision="no_supported_opposed_pair",
        trials=[],
        patches=[],
    )
    mag = float(np.clip(max(mask.shape) / 2048, 0.55, 1.35))
    out = old.copy()
    src = labels.copy()
    angles = np.zeros_like(labels)
    geo = None
    if left.sum() >= 2 * cfg["min_area"] * mag**2 and prev["source_code"] in (20, 29):
        prior, b = legacy if legacy is not None else (base / "baseline_1_22", None)
        meta = read(prior / "report.json")
        if (
            any(meta[q] != prev[q] for q in ["image_sha256", "mask_sha256"])
            or meta["restored_sha256"] != prev["baseline_sha256"]
        ):
            raise ValueError("different view")
        geo, _ = geometry(
            prior, meta, cv.imread(str(prior / "restored_source.png"), -1), b
        )
    parts = patches(left, geo, mag) if geo else []
    if parts:
        orbits, vis = detect(obs, mask, geo)
        report.update(
            decision="insufficient_evidence", trials=[i for _, _, i in orbits]
        )
        for i, j, overlap, roi, part in parts:
            log = dict(
                component=i,
                partner=j,
                overlap=overlap,
                pixels=int(part.sum()),
                candidates=[],
            )
            report["patches"].append(log)
            if not cv.fillConvexPoly(
                np.zeros_like(mask, "uint8"), np.int32(np.rint(geo["corners"])), 1
            )[roi][part].all():
                continue
            best = None
            for H, support, info in orbits:
                if not info["accepted"]:
                    continue
                item = candidate(obs, vis, old, left, roi, part, H, support, info, mag)
                if item is None:
                    continue
                donor, safe, stats = item
                log["candidates"].append(stats)
                if not stats["accepted"]:
                    continue
                quality = (
                    0.55 * stats["join_corr"]
                    + 0.45 * stats["visible_corr"]
                    - 0.12 * stats["strain"]
                )
                if best is None or quality > best[0]:
                    best = (quality, donor, safe, stats["angle"])
            if best is None:
                continue
            quality, donor, safe, angle = best
            area = part & safe
            dist = cv.distanceTransform(np.uint8(~part), cv.DIST_L2, 5)
            tone, details = adjust(obs[roi], donor, vis[roi], safe, dist, mag, area)
            draft = old[roi].copy()
            draft[area] = tone[area]
            depth = cv.distanceTransform(np.uint8(part), cv.DIST_L2, 5)
            merged = repair(draft, left[roi], area, depth, 22 * mag)
            out[roi][area] = merged[area]
            src[roi][area] = 31
            angles[roi][area] = 1 if angle > 0 else 2
            log.update(
                selected=angle, quality=quality, filled=int(area.sum()), tone=details
            )
            report.update(decision="verified_quarter_turn", mode="opposed")
    filled = src == 31
    remain = left & ~filled
    if (
        (filled & ~left).any()
        or not np.array_equal(out[~filled], old[~filled])
        or not np.array_equal(out[~mask], photo[~mask])
    ):
        raise RuntimeError("invalid composition")
    if filled.any() and prev["status"] != "needs_review":
        report["status"] = "partial" if remain.any() else "complete"
    report.update(
        coverage=float((src > 0).sum() / mask.sum()),
        changed_pixels=int(np.any(out != old, 2).sum()),
        filled_pixels=int(filled.sum()),
        unresolved_pixels=int(remain.sum()),
        outside_changed=0,
        previous_changed=0,
    )
    dest.mkdir(parents=True, exist_ok=False)
    for n, p in [
        ("restored", out),
        ("restored_source", src),
        ("unresolved_final", np.uint8(remain) * 255),
        ("revised", np.uint8(filled) * 255),
        ("direction", angles),
    ]:
        write(dest / (n + ".png"), p)
    return report
