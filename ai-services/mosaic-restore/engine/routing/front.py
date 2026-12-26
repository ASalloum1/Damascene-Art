"""Secondary front proposal, constrained by a separately accepted wooden lid."""

import cv2 as cv
import numpy as np
from auto_face import polygon, rectify
from dual_face.geometry import checks
from dual_face.reflection import mirrors


def wood_outlines(obs, mask, cfg):
    scale = min(1.0, 1280 / max(mask.shape))
    w, h = np.rint(np.array(mask.shape[::-1]) * scale).astype(int)
    a = cv.resize(obs, (w, h), interpolation=cv.INTER_AREA)
    m = cv.resize(np.float32(mask), (w, h), interpolation=cv.INTER_AREA) > 0
    chroma = a[:, :, 2].astype(float) - a[:, :, 0]
    n = 2 * max(2, round(0.005 * max(h, w))) + 1
    kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, (n, n))
    for threshold in cfg["wood_chroma"]:
        bw = cv.morphologyEx(
            np.uint8((chroma > threshold) & ~m), cv.MORPH_CLOSE, kernel
        )
        contours = cv.findContours(bw, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE)[0]
        if not contours:
            continue
        hull = cv.convexHull(max(contours, key=cv.contourArea))
        if cv.contourArea(hull) < 0.1 * w * h:
            continue
        for eps in (0.003, 0.005, 0.008, 0.012, 0.016, 0.02, 0.025, 0.03):
            q = cv.approxPolyDP(hull, cv.arcLength(hull, True) * eps, True)[:, 0]
            if len(q) != 6:
                continue
            j = np.argmax(abs(q[:3, 0] - q[3:, 0]) - 0.75 * abs(q[:3, 1] - q[3:, 1]))
            p = np.roll(q, -j, axis=0)
            if p[0, 0] > p[3, 0]:
                p = np.roll(p, 3, axis=0)
            p = np.float32((p + 0.5) * (np.array(mask.shape[::-1]) / [w, h]) - 0.5)
            yield threshold, p[[1, 2, 3, 0]], p[[0, 3, 4, 5]]
            break


def safe_front(q, shape):
    # Stay inside the innermost supported lower rail, allowing for localization error.
    start, end = q[3], q[2]
    dx, dy = end - start
    y, x = np.ogrid[: shape[0], : shape[1]]
    margin = max(2.0, 0.003 * np.linalg.norm(end - start))
    return polygon(shape, q) & (
        (start[1] - y) * dx + (x - start[0]) * dy >= margin * np.hypot(dx, dy)
    )


def recover(obs, mask, legacy, prior, cfg):
    if (
        prior.get("face") not in ("previous", "verified_for_transfer")
        or len(prior.get("corners", [])) != 4
    ):
        return None, {"reason": "no_separate_lid"}
    lid = polygon(mask.shape, prior["corners"])
    if not (lid & legacy).any() or not (mask & ~lid & ~legacy).any():
        return None, {"reason": "no_separate_gap"}
    g = cv.cvtColor(obs, cv.COLOR_BGR2GRAY)
    valid = cv.dilate(np.uint8(mask), np.ones((9, 9), "uint8")) == 0
    edges = cv.Canny(cv.GaussianBlur(g, (5, 5), 1), 22, 55)
    edges[~valid] = 0
    dist = cv.distanceTransform(np.uint8(edges == 0), cv.DIST_L2, 5)
    options = []
    for threshold, L, F in wood_outlines(obs, mask, cfg):
        t = F[1] - F[0]
        width = np.linalg.norm(t)
        if t[0] < 0.8 * width or width < 0.32 * mask.shape[1]:
            continue
        depth = (F[2:] - F[0]) @ np.array([-t[1], t[0]]) / width
        if (
            min(depth) < 0.045 * width
            or max(depth) > 0.55 * width
            or min(depth) < 0.45 * max(depth)
        ):
            continue
        if any(not cv.isContourConvex(p) or rectify(p) is None for p in (L, F)):
            continue
        domain = polygon(mask.shape, L)
        overlap = float((lid & domain).sum() / (lid | domain).sum())
        if overlap < cfg["min_lid_iou"]:
            continue
        support = [checks(p, dist, valid) for p in (L, F)]
        if any(
            min(hit) < cfg["min_face_support"] or min(vis) < cfg["min_visible"]
            for hit, vis in support
        ):
            continue
        options.append((threshold, F, overlap))
    trials = []
    best = None
    score = -1.0
    for t, q, iou in options:
        agree = [
            p
            for _, p, _ in options
            if np.max(np.linalg.norm(q - p, axis=1))
            < 0.022 * np.linalg.norm(q[1] - q[0])
        ]
        if len(agree) < cfg["min_outline_votes"]:
            continue
        target = mask & ~legacy & ~lid
        for p in agree:
            target &= safe_front(p, mask.shape)
        if not target.any():
            continue
        candidate, attempts = mirrors(obs, mask, q, target, True)
        item = dict(
            chroma=t,
            corners=q.tolist(),
            lid_iou=iou,
            votes=len(agree),
            attempts=attempts,
        )
        trials.append(item)
        if candidate is None:
            continue
        im, use, name = candidate
        details = next(
            entry["validation"] for entry in attempts if entry["name"] == name
        )
        corr = details["correlation"][int(details["alignment_used"])]
        if (
            corr < cfg["min_front_correlation"]
            or details["matches"] < cfg["min_front_matches"]
            or details["check_pixels"] < cfg["min_front_checks"]
            or use.sum() < cfg["min_front_fraction"] * target.sum()
        ):
            continue
        if corr > score:
            score = corr
            best = (im, use, target, t)
    return best, dict(
        trials=trials,
        selected=best[3] if best else None,
        correlation=score if best else None,
    )
