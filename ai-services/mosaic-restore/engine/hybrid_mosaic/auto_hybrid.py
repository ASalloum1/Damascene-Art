"""Automatic same-face detail transfer onto accepted APF pixels, in native coordinates."""

import json
from pathlib import Path
import cv2 as cv
import numpy as np
from auto_apf import export_apf
from auto_face import polygon
from refine_rotation import erode

CONFIG = Path(__file__).with_name("auto_hybrid.json")


def blur(a, sigma):
    return cv.GaussianBlur(a, (0, 0), sigma)


def gray(a):
    return cv.cvtColor(a, cv.COLOR_BGR2GRAY).astype(np.float32)


def dot(a, b):
    return (a * b).sum(axis=2)


def gradient(y):
    g = blur(y, 0.85)
    return np.dstack((cv.Sobel(g, -1, 1, 0, scale=0.25), cv.Sobel(g, -1, 0, 1, scale=0.25)))


def flow(a, b):
    # The homography has already passed global landmark and independent rim checks.
    # Optical flow is used only for the residual, never as independent geometric evidence.
    return cv.calcOpticalFlowFarneback(blur(a, 0.8), blur(b, 0.8), None, 0.5, 3, 15, 4, 5, 1.1, 0)


def detail_candidate(obs, safe_src, guide, H, coords, eligible, cfg):
    """Align in both directions. Only sample native source pixels with safe cubic footprints."""

    def sample(a, p, flag=cv.INTER_LINEAR):
        return cv.remap(a, p, None, flag, borderMode=cv.BORDER_CONSTANT)

    def back(p):
        return cv.perspectiveTransform(p, np.linalg.inv(H))

    s0 = back(coords)
    valid = sample(safe_src, s0) > 0.99999
    if (valid & eligible).sum() < cfg["min_component"]:
        return None
    y = gray(guide)
    z = gray(sample(obs, s0))
    z[~valid] = y[~valid]
    f = flow(y, z)
    reverse = flow(z, y)
    yy, xx = np.indices(y.shape, dtype=np.float32)
    pos = np.dstack((xx, yy)) + f
    rt = np.linalg.norm(f + sample(reverse, pos), axis=2)
    src = back(coords + f)
    clean = (sample(safe_src, src) > 0.99999) & valid
    # Guard the stencil used for local contrast and high-frequency transfer.
    stable = erode(clean, 5) & eligible
    if not stable.any():
        return None
    donor = sample(obs, src, cv.INTER_CUBIC)
    donor[~clean] = guide[~clean]
    v = gray(donor)
    dy, dv = gradient(y), gradient(v)
    energy = blur(dot(dy, dy), 3.0)
    rho = blur(dot(dy, dv), 3.0) / np.sqrt((energy + 4) * (blur(dot(dv, dv), 3.0) + 4))
    delta = np.float32(donor) - np.float32(guide)
    mae = blur(np.abs(delta).mean(2), 2.6)
    chroma = blur(np.abs(delta - (v - y)[:, :, None]).mean(2), 2.6)
    motion = np.linalg.norm(f, axis=2)
    # Reject folds, divergent vectors, double contours and opposite-signed edge pairs.
    gx, gy = np.gradient(f, axis=(1, 0))
    jac = (1 + gx[:, :, 0]) * (1 + gy[:, :, 1]) - gx[:, :, 1] * gy[:, :, 0]
    agree = (
        (rt <= cfg["max_round_trip"])
        & (motion <= cfg["max_displacement"])
        & (jac > 0.62)
        & (jac < 1.55)
    )
    local = (
        stable
        & agree
        & (rho >= cfg["min_gradient_match"])
        & (mae < cfg["max_local_mae"])
        & (chroma < 22)
    )
    if local.sum() < cfg["min_component"]:
        return None
    # Keep one coherent donor in each neighbourhood rather than averaging fine grain.
    rank = blur(rho - 0.005 * mae - 0.008 * chroma - 0.045 * motion - 0.12 * np.minimum(rt, 3.0), 4)
    conf = (
        np.clip((rho - 0.42) / 0.38, 0, 1)
        * np.clip((48 - mae) / 20, 0, 1)
        * np.clip((1.3 - rt) / 0.65, 0, 1)
    )
    # Transfer the native detail difference, retaining the APF low-frequency palette.
    low = blur(delta, 1.45)
    high = delta - low

    # A bright, weakly saturated inlay can carry broader highlights. Do not globally whiten it.
    def bright(im):
        return np.clip((gray(im) - 139.0) / 56, 0, 1) * np.clip(
            (94.0 - np.ptp(im.astype(np.float32), axis=2)) / 48, 0, 1
        )

    glint = blur(np.minimum(bright(guide), bright(donor)), 1.0)
    shade = cfg["shading_gain"] + (cfg["bright_gain"] - cfg["shading_gain"]) * glint
    residual = cfg["detail_gain"] * high + shade[:, :, None] * np.clip(low, -34, 34)
    # Positive and negative residuals are both bounded. Avoid new clipping fringes.
    residual = np.clip(residual, -cfg["max_detail"], cfg["max_detail"])
    return local, rank, conf, residual, src, rt


def fuse(photo, mask, guide, origin, report, cfg):
    if (
        not mask.any()
        or mask.dtype != bool
        or photo.shape[:2] != mask.shape
        or guide.shape != photo.shape
        or origin.shape != mask.shape
        or not np.isin(origin, [0, 1, 2]).all()
        or origin[~mask].any()
        or not np.array_equal(photo[~mask], guide[~mask])
    ):
        raise ValueError("Invalid hybrid input or mask")
    result = guide.copy()
    ids = np.zeros_like(mask, np.uint16)
    alpha = np.zeros_like(mask, np.uint8)
    traces = []
    log = []
    affected = (origin == 2) & mask
    if affected.sum() < cfg["min_target"]:
        return result, ids, alpha, traces, log
    face = polygon(mask.shape, report["face"]["corners"])
    known = face & ~mask
    obs = photo.copy()
    obs[~known] = 127
    safe_src = np.float32(erode(known, 2))
    sym = report["symmetry"]
    if sym["status"] != "detected":
        return result, ids, alpha, traces, log
    inv = np.linalg.inv(sym["plane_px"])
    _, labels = cv.connectedComponents(np.uint8(mask & face))
    # Work locally at the input resolution. Disjoint output tiles share guard margins.
    for i in np.unique(labels[affected & face]):
        zone = (labels == i) & affected
        x, y, w, h = cv.boundingRect(np.uint8(zone))
        step = cfg["max_side"]
        for top in range(y, y + h, step):
            for left in range(x, x + w, step):
                x0, y0 = max(0, left - 40), max(0, top - 40)
                roi = np.s_[
                    y0 : top + step + 40 if top + step < y + h else y + h + 40,
                    x0 : left + step + 40 if left + step < x + w else x + w + 40,
                ]
                a = guide[roi]
                yy, xx = np.indices(a.shape[:2], dtype=np.float32)
                xx += x0
                yy += y0
                coords = np.dstack([xx, yy])
                target = (
                    zone[roi] & (xx >= left) & (xx < left + step) & (yy >= top) & (yy < top + step)
                )
                if not target.any():
                    continue
                rad = np.linalg.norm(cv.perspectiveTransform(coords, inv), axis=2)
                lo, hi = sym["radial_support"]
                target &= (rad >= lo) & (rad <= hi)
                rank = np.full(a.shape[:2], -np.inf, np.float32)
                chosen = np.zeros_like(a, dtype=np.float32)
                weight = np.zeros_like(rank)
                uv = np.zeros_like(coords)
                roundtrip = np.zeros_like(rank)
                winner = np.zeros_like(rank, dtype=np.uint16)
                for j, p in enumerate(report.get("proposals", []), 1):
                    ring = next(
                        (v for v in p["regions"] if v["component"] == i and v["passed"]), None
                    )
                    if (
                        not ring
                        or ring["gradient"] < cfg["min_ring_gradient"]
                        or p.get("checks_passed", 0) < 4
                        or p.get("inliers", 0) < 10
                    ):
                        continue
                    eligible = target & (rad <= p.get("limit", hi))
                    candidate = detail_candidate(
                        obs, safe_src, a, np.array(p["donor_to_image"]), coords, eligible, cfg
                    )
                    if candidate is None:
                        continue
                    local, quality, conf, delta, src, rt = candidate
                    quality += 0.12 * ring["gradient"]
                    use = local & (quality > rank)
                    rank[use] = quality[use]
                    winner[use] = j
                    chosen[use] = delta[use]
                    weight[use] = conf[use]
                    uv[use] = src[use]
                    roundtrip[use] = rt[use]
                valid = winner > 0
                if not valid.any():
                    continue
                _, cc, stats, _ = cv.connectedComponentsWithStats(np.uint8(valid))
                valid &= stats[cc, cv.CC_STAT_AREA] >= cfg["min_component"]
                # Fade at unsupported boundaries and lock the first pixel at the original seam.
                dist = cv.distanceTransform(np.uint8(valid), cv.DIST_L2, 5)
                rim = cv.distanceTransform(np.uint8(mask[roi]), cv.DIST_L2, 5)
                weight *= np.clip(dist / 2.0, 0, 1) * np.clip((rim - 1.0) / 2.0, 0, 1)
                pix = (
                    np.rint(np.float32(a) + chosen * weight[:, :, None])
                    .clip(0, 255)
                    .astype(np.uint8)
                )
                take = valid & np.any(pix != a, axis=2)
                if not take.any():
                    continue
                result[roi][take] = pix[take]
                ids[roi][take] = winner[take]
                alpha[roi][take] = np.maximum(1, np.rint(weight[take] * 255)).astype(np.uint8)
                traces.append(np.column_stack((coords[take], uv[take], roundtrip[take])))
                log.append(
                    dict(
                        component=int(i),
                        pixels=int(take.sum()),
                        donors={
                            int(v): int((winner[take] == v).sum()) for v in np.unique(winner[take])
                        },
                    )
                )
    return result, ids, alpha, traces, log


def finish_hybrid(photo, mask, previous, dest, write):
    cfg = json.loads(CONFIG.read_text())
    baseline = cv.imread(str(previous / "combined.png"))
    labels = cv.imread(str(previous / "source.png"), -1)
    report = json.loads((previous / "rotation.json").read_text())
    result, ids, alpha, trace, log = fuse(photo, mask, baseline, labels, report, cfg)
    changed = np.any(result != baseline, axis=2)
    if not np.array_equal(changed, ids > 0) or (changed & ((labels != 2) | ~mask)).any():
        raise ValueError("Invalid detail provenance")
    write(dest / "hybrid.png", result)
    write(dest / "detail_donor.png", ids)
    write(dest / "detail_weight.png", alpha)
    origin = labels.copy()
    origin[changed] = 3
    write(dest / "hybrid_source.png", origin)
    points = np.vstack(trace) if trace else np.empty((0, 5), np.float32)
    np.savez_compressed(dest / "detail_coordinates.npz", xy_sourcexy_error=points)
    pending = mask & (labels == 0)
    return dict(
        status=("partial" if pending.any() else "complete") if labels.any() else "needs_review",
        whole_box_eligibility="unknown",
        coverage=float((mask & ~pending).sum() / mask.sum()),
        unresolved_pixels=int(pending.sum()),
        outside_changed=0,
        apf_pixels=int((labels == 2).sum()),
        detail_pixels=int(changed.sum()),
        sources=log,
        settings=cfg,
        source_legend={
            0: "untouched or unresolved",
            1: "rotation",
            2: "APF",
            3: "APF + aligned native detail",
        },
    )


def export_hybrid(photo, mask, work, write):
    prior = export_apf(photo, mask, work, write)
    (work / "apf_report.json").write_text(json.dumps(prior, indent=2))
    return finish_hybrid(photo, mask, work, work, write)
