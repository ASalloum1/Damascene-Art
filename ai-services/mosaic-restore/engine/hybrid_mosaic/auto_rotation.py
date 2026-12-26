"""Automatic one-view rotation. No calibration files, generated centers or recursive donors."""

import json
from pathlib import Path
import cv2 as cv
import numpy as np
from auto_face import polygon
from refine_rotation import CONFIG, align_donor, color_field, correlation, erode
from symmetry_output import export_symmetry

SETTINGS = Path(__file__).with_name("auto_rotation.json")


def xy(p, H):
    return cv.perspectiveTransform(np.float32(p).reshape(-1, 1, 2), H)[:, 0]


def rot(angle):
    t = np.deg2rad(angle)
    return np.array([[np.cos(t), -np.sin(t), 0], [np.sin(t), np.cos(t), 0], [0, 0, 1.0]])


def proposals(sym, face):
    P = np.array(sym["plane_px"])
    n = sym["order"]
    # The border and the central inlay may have different orders and centers.
    F = np.array(face["face_to_image"])
    w, h = np.float64(face["rectified_size"]) - 1
    k = face["side_count"]
    unit = 6 if k == 6 else 4
    Q = F @ np.array(
        [[w if k != 6 else 1.0, 0, w / 2], [0, h if k != 6 else 1.0, h / 2], [0, 0, 1]]
    )
    for i in range(1, n):
        angle = i * 360.0 / n
        yield "motif", angle, P @ rot(angle) @ np.linalg.inv(P)
        if i * unit % n == 0:
            yield "frame", angle, Q @ rot(angle) @ np.linalg.inv(Q)


def warp(x, H, shape):
    return cv.warpPerspective(x, H, shape[::-1], flags=cv.INTER_LINEAR)


def refine(gray, known, H, points, area, cfg, to_local):
    """Align a projected repeat with disjoint fitting and verification landmarks."""
    h, w = gray.shape
    valid = warp(np.float32(known), H, gray.shape) > 0.99999
    donor = warp(gray, H, gray.shape)
    r = max(4, round(max(w, h) * 0.009))
    search = max(6, round(max(w, h) * 0.028))
    reach = search + r
    mask = erode(valid, reach + 1)
    pairs = []
    for x, y in points:
        if not mask[y, x]:
            continue
        tile = gray[y - r : y + r + 1, x - r : x + r + 1]
        region = donor[y - reach : y + reach + 1, x - reach : x + reach + 1]
        if tile.std() < 12:
            continue
        corr = cv.matchTemplate(region, tile, cv.TM_CCOEFF_NORMED)
        _, score, _, (u, v) = cv.minMaxLoc(corr)
        if score < cfg["min_match"] or min(u, v, 2 * search - u, 2 * search - v) < 1:
            continue

        def peak(a, b, c):
            return np.clip(0.5 * (a - c) / min(-1.0e-6, float(a + c - 2 * b)), -0.5, 0.5)

        dx = u - search + peak(corr[v, u - 1], score, corr[v, u + 1])
        dy = v - search + peak(corr[v - 1, u], score, corr[v + 1, u])
        corr[v - 2 if v >= 2 else 0 : v + 3, max(0, u - 2) : u + 3] = -1
        if corr.max() > score - 0.035:
            continue
        pairs.append((x + dx, y + dy, x, y))
    info = dict(matches=len(pairs), fit="none")
    if len(pairs) < cfg["min_inliers"] + cfg["min_checks"]:
        return None, info
    data = np.float32(pairs)
    src, dst = data[:, :2], data[:, 2:]
    test = np.arange(len(src)) % 4 == 0
    # Match coordinates in the already rotated frame. Corrections must remain local.
    tolerance = max(2.2, max(w, h) * 0.005)
    best = None
    for model in ("affine", "projective"):
        if model == "affine":
            A, good = cv.estimateAffine2D(
                src[~test], dst[~test], method=cv.RANSAC, ransacReprojThreshold=tolerance
            )
            if A is not None:
                A = np.vstack([A, [0, 0, 1]])
        else:
            A, good = cv.findHomography(src[~test], dst[~test], cv.RANSAC, tolerance)
        if A is None or good is None or int(good.sum()) < cfg["min_inliers"]:
            continue
        control = dst[~test][good.ravel() > 0]
        spread = cv.contourArea(cv.convexHull(control)) / area
        if spread < cfg["min_spread"]:
            continue
        err = np.linalg.norm(xy(src[test], A) - dst[test], axis=1)
        agree = err < tolerance * 1.35
        count = int(agree.sum())
        if count < cfg["min_checks"] or agree.mean() < 0.42:
            continue
        if cv.contourArea(cv.convexHull(dst[test][agree])) / area < 0.018:
            continue
        anchors = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
        if np.max(np.linalg.norm(xy(anchors, A) - anchors, axis=1)) > 2.2 * search:
            continue
        quality = float(np.mean(np.exp(-0.5 * (err / tolerance) ** 2))) - 0.022 * (
            model == "projective"
        )
        if best is None or quality > best[0]:

            def supported_radius(pts):
                return np.percentile(np.linalg.norm(xy(pts, to_local), axis=1), 90)

            extent = min(supported_radius(control), supported_radius(dst[test][agree]))
            best = (
                quality,
                A @ H,
                dict(
                    info,
                    verified_radius=float(extent),
                    fit=model,
                    inliers=int(good.sum()),
                    spread=round(spread, 3),
                    checks=len(err),
                    checks_passed=count,
                    check_median_px=round(float(np.median(err)), 3),
                ),
            )
    if best is None:
        return None, info
    return best[1], best[2]


def gradients(img):
    g = cv.GaussianBlur(np.float32(img), (0, 0), 1.25)
    return np.dstack([cv.Sobel(g, -1, 1, 0), cv.Sobel(g, -1, 0, 1)]).clip(-180, 180)


def similarity(a, b, region):
    u, v = a[region], b[region]
    return float((u * v).sum() / max(1.0, np.sqrt((u * u).sum() * (v * v).sum())))


def rank(photo, mask, face, sym, geometry, cfg):
    x, y, w, h = cv.boundingRect(np.uint8(face))
    scale = min(2.5, np.clip(max(w, h), 600, cfg["working_side"]) / max(w, h))
    shape = round(h * scale), round(w * scale)
    T = np.float64([[scale, 0, -x * scale], [0, scale, -y * scale], [0, 0, 1.0]])
    known = warp(np.float32(face & ~mask), T, shape) > 0.99999
    obs = warp(photo, T, shape)
    gray = cv.cvtColor(obs, cv.COLOR_BGR2GRAY)
    grad = gradients(gray)
    side = max(shape)
    confidence = erode(known, max(6, round(side * 0.009) + 1))
    landmarks = cv.goodFeaturesToTrack(
        gray, 650, 0.012, max(7, round(side * 0.017)), mask=np.uint8(confidence), blockSize=5
    )
    if landmarks is None:
        return [], [], []
    points = np.rint(landmarks[:, 0]).astype(int)
    area = warp(np.float32(face), T, shape).sum()
    n, labels, stats, _ = cv.connectedComponentsWithStats(np.uint8(mask & face))
    xy0 = np.rint(sym["center_xy"]).astype(int)
    components = []
    for i in range(1, n):
        if stats[i, cv.CC_STAT_AREA] < 8:
            continue
        target = labels == i
        # A detached hole surrounding the rotation center cannot provide its own missing core.
        if target[xy0[1], xy0[0]]:
            dist = cv.distanceTransform(np.uint8(target), cv.DIST_L2, 5)[xy0[1], xy0[0]]
            if np.pi * dist**2 > 0.47 * target.sum():
                continue
        small = warp(np.float32(target), T, shape) > 0.45
        if not small.any():
            continue
        d = cv.distanceTransform(np.uint8(~small), cv.DIST_L2, 5)
        rim = erode(known, 4) & (d >= 5) & (d <= max(12, side * 0.035))
        components.append((i, small, rim))
    choices = []
    logs = []
    to_local = np.linalg.inv(T @ np.array(sym["plane_px"]))
    for origin, angle, H0 in proposals(sym, geometry):
        H = T @ H0 @ np.linalg.inv(T)
        fit, info = refine(gray, known, H, points, area, cfg, to_local)
        record = dict(origin=origin, angle=angle, **info, regions=[])
        logs.append(record)
        if fit is None:
            continue
        K = np.linalg.inv(T) @ fit @ T
        record["donor_to_image"] = (K / K[2, 2]).tolist()
        # Only a turn consistent with the detected polygon can support frame transfers.
        corners = np.float32(geometry["corners"])
        projection = xy(corners, K)
        residual = min(
            np.max(np.linalg.norm(projection - np.roll(corners, k, axis=0), axis=1))
            for k in range(len(corners))
        )
        record["outline_residual_px"] = round(float(residual), 3)
        record["domain"] = "face" if residual <= cfg["max_outline_error"] * max(w, h) else "motif"
        visible = warp(np.float32(known), fit, shape) > 0.99999
        if record["domain"] == "motif":
            yy, xx = np.indices(shape, dtype=np.float32)
            local = cv.perspectiveTransform(
                np.dstack([xx, yy]), np.linalg.inv(T @ np.array(sym["plane_px"]))
            )
            record["limit"] = max(
                sym["radial_support"][1],
                min(1.25 * sym["radial_support"][1], info["verified_radius"]),
            )
            visible &= np.linalg.norm(local, axis=2) <= record["limit"]
        checkable = erode(visible, 4)
        donor = warp(obs, fit, shape)
        field = gradients(cv.cvtColor(donor, cv.COLOR_BGR2GRAY))
        for i, small, rim in components:
            check = checkable & rim
            cover = float(visible[small].mean())
            if check.sum() < cfg["min_ring_pixels"] or cover < 0.005:
                continue
            match = similarity(grad, field, check)
            mae = float(np.abs(obs[check].astype(float) - donor[check]).mean())
            quality = match * np.sqrt(cover) - 0.004 * mae + 0.42 * cover
            ok = match >= cfg["min_ring_correlation"] and mae <= cfg["max_ring_mae"]
            record["regions"].append(
                dict(
                    component=i,
                    coverage=round(cover, 4),
                    ring_px=int(check.sum()),
                    gradient=round(match, 4),
                    mae=round(mae, 2),
                    quality=round(quality, 4),
                    passed=bool(ok),
                )
            )
            # Weak initial alignment can be reconsidered only on a distributed full-face
            # fit and must then pass a stricter, native-resolution rim check.
            rescue = (
                record["domain"] == "face"
                and cover > 0.48
                and match > 0.05
                and mae < cfg["max_ring_mae"]
                and info["checks_passed"] >= 8
            )
            if ok or rescue:
                choices.append((quality, i, len(logs) - 1, K))
    return sorted(choices, reverse=True, key=lambda v: v[0]), logs, labels


def native(obs, mask, face, target, H, config):
    """Sample the original once, accepting subpixel and colour corrections on a visible rim."""
    scale = float(np.clip(max(cv.boundingRect(np.uint8(face))[2:]) / 1200, 0.32, 1.5))
    x, y, w, h = cv.boundingRect(np.uint8(target))
    margin = max(80, round(138 * scale))
    x0 = max(0, x - margin)
    y0 = max(0, y - margin)
    roi = np.s_[y0 : y + h + margin, x0 : x + w + margin]
    obs_roi = obs[roi]
    hole = mask[roi]
    known = face & ~mask
    local = np.array([[1, 0, -x0], [0, 1, -y0], [0, 0, 1.0]]) @ H
    donor = warp(obs, local, hole.shape)
    valid = warp(np.float32(known), local, hole.shape) > 0.99999
    dist = cv.distanceTransform(np.uint8(~hole), cv.DIST_L2, 5)
    component_dist = cv.distanceTransform(np.uint8(~target[roi]), cv.DIST_L2, 5)
    outer = max(7, round(13 * scale))
    check = erode(valid & known[roi], 4) & (dist >= 5) & (component_dist <= outer)
    aligned, matches, flow = align_donor(
        obs_roi, donor, known[roi], valid, dist, scale, config, return_map=True
    )
    before = (
        correlation(obs_roi, donor, check)
        if check.sum() >= config["minimum_check_pixels"]
        else None
    )
    after = correlation(obs_roi, aligned, check) if matches and before is not None else None
    adjust = after is not None and after - before >= config["minimum_correlation_gain"]
    yy, xx = np.indices(hole.shape, dtype=np.float32)
    uv = np.dstack([xx, yy])
    inv = np.linalg.inv(local)
    src = cv.perspectiveTransform(flow if adjust else uv, inv)

    def remap(a, flags=cv.INTER_LINEAR):
        return cv.remap(a, src, None, flags)

    safe = remap(np.float32(known)) > 0.99999
    if adjust:
        original = cv.perspectiveTransform(uv, inv)
        src[~safe] = original[~safe]
        safe = remap(np.float32(known)) > 0.99999
    # Cubic interpolation requires its entire footprint to be visible.
    sharp = remap(np.float32(erode(known, 2))) > 0.99999
    raw = remap(obs)
    cubic = remap(obs, cv.INTER_CUBIC)
    raw[sharp] = cubic[sharp]
    raw[~safe] = 127
    check &= erode(safe, 4)
    anchors = erode(known[roi] & safe, 5) & (dist > outer + 6)
    corrected = color_field(obs_roi, raw, face[roi] & safe, anchors, config)

    def err(a):
        return (
            float(np.abs(obs_roi[check].astype(float) - a[check]).mean())
            if check.sum() >= config["minimum_check_pixels"]
            else None
        )

    old, new = err(raw), err(corrected)
    color = old is not None and old - new >= config["minimum_color_gain"]
    take = target[roi] & safe & valid
    diag = dict(
        matches=matches,
        check_pixels=int(check.sum()),
        alignment_used=bool(adjust),
        color_used=bool(color),
        correlation=[before, after],
        color_mae=[old, new],
        cubic_pixels=int((take & sharp).sum()),
    )
    return roi, take, corrected if color else raw, diag


def missing_core(mask, sym):
    """Exclude any radial interval with no observed material, also for connected damage."""
    center = np.rint(sym["center_xy"]).astype(int)
    if not mask[center[1], center[0]]:
        return np.zeros_like(mask)
    outline = (cv.dilate(np.uint8(mask), np.ones((3, 3), np.uint8)) > 0) & ~mask
    if not outline.any():
        return mask.copy()
    inv = np.linalg.inv(sym["plane_px"])

    def radius(indices):
        return np.linalg.norm(xy(np.column_stack(indices[::-1]), inv), axis=1)

    r = radius(np.where(outline)).min()
    core = np.zeros_like(mask)
    pts = np.where(mask)
    core[pts] = radius(pts) < r
    return core


def restore(photo, mask, face_info, sym):
    cfg = json.loads(SETTINGS.read_text())
    neutral = cfg["neutral"]
    obs = photo.copy()
    obs[mask] = neutral
    ids = np.zeros(mask.shape, np.uint16)
    result = obs.copy()
    report = dict(
        status="needs_review",
        mask_pixels=int(mask.sum()),
        whole_box_eligibility="unknown",
        face=face_info,
        symmetry=sym,
        neutral=neutral,
    )
    if sym["status"] != "detected":
        return result, ids, dict(report, reason=sym["reason"])
    face = polygon(mask.shape, face_info["corners"])
    obs[~face] = neutral
    choices, logs, labels = rank(obs, mask, face, sym, face_info, cfg)
    report.update(proposals=logs, selected=[])
    if not choices:
        return result, ids, dict(report, reason="no_verified_donor")
    refine_cfg = json.loads(CONFIG.read_text())
    core = missing_core(mask, sym)
    report["core_excluded_pixels"] = int(core.sum())
    radial = np.full(mask.shape, np.inf, np.float32)
    pts = np.where(mask & face)
    rad = np.linalg.norm(xy(np.column_stack(pts[::-1]), np.linalg.inv(sym["plane_px"])), axis=1)
    radial[pts] = rad
    # Final ranking uses the native resolution after refinement, not the coarse score alone.
    for i in sorted(set(entry[1] for entry in choices)):
        pending = (labels == i) & ~core
        candidates = [q for q in choices if q[1] == i]

        # Reserve native checks for distinct rotations with broad support so that
        # several nearly identical fits cannot crowd out a cleaner donor.
        def priority(item):
            rec = logs[item[2]]
            overlap = next(a["coverage"] for a in rec["regions"] if a["component"] == i)
            return item[0] + 0.65 * overlap

        ranked = sorted(candidates, key=priority, reverse=True)
        unique = []
        seen = set()
        for item in ranked:
            angle = logs[item[2]]["angle"]
            if angle not in seen:
                unique.append(item)
                seen.add(angle)
            if len(unique) >= 3:
                break
        first = {item[2] for item in unique}
        candidates = unique + [q for q in ranked if q[2] not in first]
        rendered = []
        for quality, _, j, H in candidates:
            if not pending.any():
                break
            record = logs[j]
            safe = warp(np.float32(face & ~mask), H, mask.shape) > 0.99999
            if record["domain"] == "motif":
                safe &= radial <= record["limit"]
            if not (pending & safe).any():
                continue
            roi, sel, donor, details = native(obs, mask, face, labels == i, H, refine_cfg)
            sel &= pending[roi] & safe[roi]
            if not sel.any():
                continue
            corr = details["correlation"][int(details["alignment_used"])]
            error = details["color_mae"][int(details["color_used"])]
            if (
                corr is None
                or corr < cfg["min_native_correlation"]
                or error is None
                or error > cfg["max_ring_mae"]
            ):
                continue
            coarse = next(row for row in record["regions"] if row["component"] == i)
            if not coarse["passed"] and corr < 0.27:
                continue
            # A broad cast in the donor can come from reflected light. Compare opponent
            # channels with the visible neighborhood rather than enforcing a fixed palette.
            known = face[roi] & ~mask[roi]
            near = (cv.dilate(np.uint8(pending[roi]), np.ones((61, 61), np.uint8)) > 0) & known

            def tint(values):
                colors = values.astype(np.float32)
                return np.median(colors[:, [0, 1]] - colors[:, 2:3], axis=0)

            cast = (
                float(np.linalg.norm(tint(donor[sel]) - tint(obs[roi][near])))
                if near.any()
                else 0.0
            )
            details["tint_difference"] = round(cast, 2)
            coverage = sel.sum() / pending.sum()
            final = (
                0.75 * (corr * np.sqrt(coverage) - 0.004 * error)
                + 0.25 * quality
                + 0.37 * coverage
                + 0.065 * (coverage >= 0.995)
                - 0.011 * max(0.0, cast - 15.0)
            )
            rendered.append((final, j, roi, sel, donor, details))
            if len(rendered) >= cfg["max_donors"]:
                break
        for score, j, roi, sel, donor, details in sorted(rendered, key=lambda a: -a[0]):
            sel &= ids[roi] == 0
            if not sel.any():
                continue
            result[roi][sel] = donor[sel]
            ids[roi][sel] = j + 1
            report["selected"].append(
                dict(
                    component=i,
                    donor_id=j + 1,
                    angle=logs[j]["angle"],
                    pixels=int(sel.sum()),
                    quality=round(float(score), 4),
                    refinement=details,
                )
            )
    if not ids.any():
        report["reason"] = "no_verified_donor"
    return result, ids, report


def export_rotation(photo, mask, work, write):
    diagnostic = export_symmetry(photo, mask, work, write)
    geometry = diagnostic.pop("face")
    result, ids, report = restore(photo, mask, geometry, diagnostic)
    if not np.array_equal(result[~mask], photo[~mask]) or np.any((ids > 0) & ~mask):
        raise ValueError("Changes outside damage")
    unresolved = mask & (ids == 0)
    report.update(
        outside_changed=0,
        unresolved_pixels=int(unresolved.sum()),
        rotated_pixels=int((ids > 0).sum()),
        coverage=float((ids > 0).sum() / mask.sum()),
    )
    if ids.any():
        report["status"] = "partial" if unresolved.any() else "rotated"
    write(work / "rotation.png", result)
    write(work / "donor_id.png", ids)
    write(work / "unresolved.png", np.uint8(unresolved) * 255)
    return report
