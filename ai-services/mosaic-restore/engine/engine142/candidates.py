"""Generate alternatives from intact pixels and previous, verified stages."""

import json
import cv2 as cv, numpy as np
from engine139.transfer import hypotheses
from engine139.register import alignments
from auto_rotation import native
from refine_rotation import CONFIG
from .score import C


def archive(path, r):
    seen = {r["restored_sha256"]}
    for f in sorted((path / "before_detail").rglob("report.json")):
        b = json.loads(f.read_text())
        q = b.get("restored_sha256")
        if not q or q in seen or b.get("coverage", 0) == 0:
            continue
        seen.add(q)
        d = f.parent
        if not (d / "restored_source.png").exists():
            continue
        from engine136.core import sha

        if sha(d / "restored.png") != q:
            raise ValueError("Stage hash mismatch")
        yield "stage_" + str(b.get("version", d.name)), cv.imread(
            str(d / "restored.png")
        ), cv.imread(str(d / "restored_source.png"), -1) > 0


def proposals(a, m, field, t, face, side):
    H = np.diag([1 / (n - 1) for n in face["rectified_size"]] + [1]) @ np.float64(
        face["image_to_face"]
    )
    img = a.copy()
    img[m | ~field] = 127
    cfg = json.loads(CONFIG.read_text())
    cfg["maximum_color_grid_side"] = 190

    def options(b):
        yield from hypotheses(b)
        if not b:
            yield from axial(face, H)

    choices = list(alignments(img, m, field, t, H, side, options))
    pool = [(name, np.linalg.inv(H) @ L @ H, float(c)) for name, L, c in choices]
    pool.extend(
        (name + "_raw", np.linalg.inv(H) @ L @ H, 0.0) for name, L in options(side)
    )
    if not side and face.get("side_count", len(face["corners"])) >= 6:
        pool.extend(projective(img, m, field, t))
    # Screen inexpensive coarse matches before running native refinement.
    coarse = []
    x, y, w, h = cv.boundingRect(t.astype("uint8"))
    x0 = max(0, x - 94)
    y0 = max(0, y - 94)
    roi = np.s_[y0 : y + h + 94, x0 : x + w + 94]
    tr = np.float64([[1, 0, -x0], [0, 1, -y0], [0, 0, 1]])
    dim = img[roi].shape[:2][::-1]
    g = cv.cvtColor(img, cv.COLOR_BGR2GRAY).astype("f")
    g = cv.GaussianBlur(g, (0, 0), 1.2) - cv.GaussianBlur(g, (0, 0), 4)
    good = cv.erode(np.uint8(field & ~m), np.ones((13, 13), "uint8"))
    dist = cv.distanceTransform(np.uint8(~t[roi]), cv.DIST_L2, 5)
    ring = (dist < 32) & (dist > 10) & (good[roi] > 0)
    for name, K, confidence in pool:
        valid = cv.warpPerspective(good, tr @ K, dim) > 0
        test = ring & valid
        if test.sum() < 100 or (valid & t[roi]).sum() < 0.16 * t.sum():
            continue
        vals = cv.warpPerspective(g, tr @ K, dim)[test]
        z = g[roi][test]
        c = float(z @ vals / max(1, np.linalg.norm(z) * np.linalg.norm(vals)))
        if c < 0.07 and confidence < 0.2:
            continue
        coarse.append((c + confidence * 0.12, name, K))
    top = sorted(coarse, key=lambda q: -q[0])[:5]
    for train, name, K in top[:3]:
        if train < 0.18:
            continue
        L = refine(g, good, roi, dist, K, tr, dim)
        if L is not None:
            top.append((train, name + "_affine", L))
    for train, name, K in top:
        s, take, patch, info = native(img, m, field, t, K, cfg)
        corr = info["correlation"][int(info["alignment_used"])] or 0
        if info["check_pixels"] < C["min_check_pixels"] or corr < C["min_correlation"]:
            continue
        if info["matches"] < 6 and corr < 0.55:
            continue
        yield name, s, take, patch, dict(
            correlation=corr,
            matches=info["matches"],
            checks=info["check_pixels"],
            matrix=K.tolist(),
        )


def projective(img, m, field, t):
    # Fit an involution using reciprocal distant keypoints, reserve a collar for validation.
    g = cv.cvtColor(img, cv.COLOR_BGR2GRAY)
    valid = cv.erode(np.uint8(field & ~m), np.ones((33, 33), "uint8"))
    keys, d = cv.SIFT_create(nfeatures=3200, contrastThreshold=0.024).detectAndCompute(
        g, valid
    )
    if d is None or len(d) < 40:
        return
    xy = np.float32([q.pt for q in keys])
    angles = np.float32([q.angle for q in keys])
    delta = max(cv.boundingRect(field.astype("uint8"))[2:]) * 0.18
    pairs = []
    for group in cv.BFMatcher().knnMatch(d, d, k=5):
        i = group[0].queryIdx
        for match in group[1:]:
            j = match.trainIdx
            if (
                abs(abs(angles[i] - angles[j]) - 180) < 36
                and np.linalg.norm(xy[i] - xy[j]) > delta
                and match.distance < 275
            ):
                pairs.append((i, j))
                break
    if len(pairs) < 20:
        return
    u, v = np.int32(pairs).T
    P = xy[np.r_[u, v]]
    Q = xy[np.r_[v, u]]
    K, mask = cv.findHomography(P, Q, cv.RANSAC, 4.0, maxIters=4000)
    if K is None:
        return
    pts = Q[mask.ravel() > 0]
    if len(np.unique(pts, axis=0)) < 16:
        return
    h = cv.fillConvexPoly(np.zeros_like(valid), cv.convexHull(np.int32(pts)), 1)
    if h[t].mean() < 0.70:
        return
    corners = np.float32(cv.convexHull(np.int32(pts)))
    dest = cv.perspectiveTransform(corners, K)
    if (
        not cv.isContourConvex(dest)
        or not 0.65 < cv.contourArea(dest) / cv.contourArea(corners) < 1.55
    ):
        return
    twice = cv.perspectiveTransform(dest, K)
    if np.max(np.linalg.norm(twice - corners, axis=-1)) > 6:
        return
    yield "registered_half", K, 1.0


def axial(face, H):
    # A stretched octagon can retain only two mirror axes. Recover its oblique
    # basis from opposing pairs of edges rather than assuming a regular octagon.
    q = cv.perspectiveTransform(np.float32(face["corners"])[:, None], H)[:, 0]
    if len(q) != 8:
        return
    q = (q + np.roll(q, -1, axis=0)) * 0.5
    axes = q[:4] - q[4:]
    for i in range(2):
        B = np.eye(3)
        B[:2, :2] = axes[[i, i + 2]].T
        B[:2, 2] = q.mean(0)
        if np.linalg.cond(B) > 6:
            continue
        for j in [0, 1]:
            M = np.eye(3)
            M[j, j] = -1
            yield "axis_" + str(i + 2 * j), B @ M @ np.linalg.inv(B)


def refine(g, valid, roi, dist, K, tr, dim):
    # Fit a small affine correction on intact texture beyond the check collar.
    src = cv.warpPerspective(g, tr @ K, dim)
    ok = cv.warpPerspective(valid, tr @ K, dim) > 0
    use = (dist > 22) & (dist < 90) & ok & (valid[roi] > 0)
    if use.sum() < 1200:
        return
    warp = np.eye(2, 3, dtype="f")
    try:
        for sigma in [9, 5]:
            c, warp = cv.findTransformECC(
                g[roi],
                src,
                warp,
                cv.MOTION_AFFINE,
                (cv.TERM_CRITERIA_COUNT | cv.TERM_CRITERIA_EPS, 25, 0.0001),
                np.uint8(use),
                sigma,
            )
    except cv.error:
        return
    p = np.float32([[0, 0], [dim[0], 0], [0, dim[1]], dim])
    error = np.linalg.norm(p @ warp[:, :2].T + warp[:, 2] - p, axis=1)
    if (
        not np.isfinite(c)
        or c < 0.35
        or np.max(error) > 18
        or np.linalg.norm(warp[:, :2] - np.eye(2)) > 0.11
    ):
        return
    return np.linalg.inv(tr) @ np.linalg.inv(np.vstack([warp, [0, 0, 1]])) @ tr @ K
