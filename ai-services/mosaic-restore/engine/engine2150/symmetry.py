"""Fit an artwork coordinate frame from multiple self-correspondences on a masked plane."""

import numpy as np
import cv2 as cv
from scipy.optimize import least_squares
from .corner import require
from translation.align import normcorr


def xy(M, pts):
    return cv.perspectiveTransform(np.float32(pts).reshape(1, -1, 2), M)[0]


def atlas(s, r, q, lid):
    w = 1000
    h = (
        w
        if lid
        else round(
            w
            * np.clip(
                np.linalg.norm(q[0] - q[3]) / np.linalg.norm(q[0] - q[1]), 0.18, 0.7
            )
        )
    )
    M = cv.getPerspectiveTransform(
        q, np.float32([[0, 0], [w - 1, 0], [w - 1, h - 1], [0, h - 1]])
    )
    img = cv.warpPerspective(s, M, (w, h))
    valid = cv.warpPerspective(np.float32(~r), M, (w, h)) > 0.9999
    valid = (
        cv.erode(
            np.uint8(valid),
            np.ones((11, 11), "uint8"),
            borderType=cv.BORDER_CONSTANT,
            borderValue=0,
        )
        > 0
    )
    return M, img, valid


def group(shape, lid):
    h, w = shape
    flip = np.array([[-1.0, 0, w - 1], [0, 1, 0], [0, 0, 1]])
    rot = np.array([[0.0, -1, w - 1], [1, 0, 0], [0, 0, 1]])
    if not lid:
        return {"flip": flip}
    turns = {str(90 * i): np.linalg.matrix_power(rot, i) for i in [1, 2, 3]}
    return dict(turns, flip=flip, **{"flip" + k: v @ flip for k, v in turns.items()})


def correspondences(g, valid, ops):
    h, w = g.shape
    sift = cv.SIFT_create(nfeatures=3200, contrastThreshold=0.018)
    matcher = cv.BFMatcher()

    def features(img, mask):
        kp, d = sift.detectAndCompute(img, np.uint8(mask) * 255)
        require(len(kp) > 18, "Insufficient visible features")
        return np.float32([k.pt for k in kp]), d

    p, d = features(g, valid)
    f, df = features(cv.flip(g, 1), cv.flip(valid.astype("uint8"), 1))
    f[:, 0] = w - 1 - f[:, 0]
    out = []
    for name, G in ops.items():
        dest, desc = (f, df) if name.startswith("flip") else (p, d)
        expected = xy(G, p)
        # Match only near the geometric hypothesis; exclude fixed points.
        mask = np.uint8(
            (
                np.abs(expected[:, None, 0] - dest[:, 0])
                < (0.24 if h == w else 0.075) * w
            )
            & (np.abs(expected[:, None, 1] - dest[:, 1]) < 0.24 * h)
            & (
                np.abs(p[:, None, 0] - dest[:, 0]) + np.abs(p[:, None, 1] - dest[:, 1])
                > 0.07 * w
            )
        )
        pairs = [
            (i.queryIdx, i.trainIdx)
            for row in matcher.knnMatch(d, desc, k=2, mask=mask)
            if len(row) == 2
            for i, j in [row]
            if i.distance < 0.86 * j.distance and i.distance < 285
        ]
        if len(pairs) < 8:
            continue
        i, j = np.array(pairs).T
        a, b = p[i], dest[j]
        aff, keep = cv.estimateAffine2D(
            xy(G, a), b, ransacReprojThreshold=13, maxIters=3000
        )
        if aff is None:
            continue
        if np.linalg.norm(aff[:, :2] - np.eye(2)) > 0.29:
            continue
        k = keep.ravel() > 0
        if k.sum() >= 8:
            out.append((name, G, a[k], b[k]))
    return out


def solve(data, w, h, lid, init=None):
    # Jointly optimize one near-identity change of coordinates, not seven unrelated maps.
    def make(v):
        return np.array(
            [
                [1 + v[0], v[1], v[2] * w],
                [v[3], 1 + v[4], v[5] * w],
                [v[6] / w, v[7] / w, 1],
            ]
        )

    scale = (
        np.array([0.055, 0.035, 0.125, 0.035, 0.055, 0.125, 0.08, 0.08])
        if lid
        else np.array([0.008, 0.05, 0.05, 0.012, 0.008, 0.01, 0.045, 0.02])
    )

    def error(v):
        M = make(v)
        parts = [v / scale * 6]
        if lid and init is None:
            parts.append(50 * v[[1, 3, 6, 7]] / 0.01)
        for name, G, p, q in data:
            T = np.linalg.inv(M) @ G @ M
            uv = p @ T[:2, :2].T + T[:2, 2]
            parts.append(((uv / (p @ T[2, :2] + T[2, 2])[:, None] - q)).ravel())
        return np.concatenate(parts)

    fit = least_squares(
        error,
        np.zeros(8) if init is None else init,
        loss="soft_l1",
        f_scale=3,
        max_nfev=45,
    )
    return make(fit.x), fit.x


def align(g, valid, lid):
    ops = group(g.shape, lid)
    h, w = g.shape
    data = correspondences(g, valid, ops)
    require(len(data) >= (2 if lid else 1), "No stable symmetry")
    if lid:
        strong = []
        for key, G, p, q in data:
            residual = q - xy(G, p)
            t = np.median(residual, axis=0)
            use = np.linalg.norm(residual - t, axis=1) < 17
            if (
                use.sum() >= 9
                and use.mean() > 0.64
                and min(np.ptp(p[use], axis=0)) > 0.25 * w
            ):
                strong.append((key, G, p[use], q[use]))
        require(len(strong) >= 2, "Missing repeat evidence")
        data = strong
    M, v = solve(data, w, h, lid)
    log = {"seeds": {k: len(p) for k, G, p, q in data}}
    # Refine visible corners optically in the predicted orientation.
    for size in (45, 31, 21, 15):
        refined = []
        large = cv.erode(np.uint8(valid), np.ones((size + 5, size + 5), "uint8")) > 0
        pts = cv.goodFeaturesToTrack(g, 1100, 0.008, 9, mask=np.uint8(large))
        require(pts is not None, "No corners")
        for key, G in ops.items():
            T = np.linalg.inv(M) @ G @ M
            mask = cv.warpPerspective(
                np.uint8(large), T, (w, h), flags=cv.WARP_INVERSE_MAP | cv.INTER_NEAREST
            )
            p = pts[:, 0]
            p = p[mask[np.rint(p[:, 1]).astype(int), np.rint(p[:, 0]).astype(int)] > 0]
            if len(p) < 10:
                continue
            warp = cv.warpPerspective(
                g, T, (w, h), flags=cv.WARP_INVERSE_MAP | cv.INTER_LINEAR
            )
            q, st, err = cv.calcOpticalFlowPyrLK(
                g, warp, p, None, winSize=(size, size), maxLevel=1
            )
            use = (
                (st[:, 0] > 0)
                & (np.linalg.norm(p - q, axis=1) < size * 0.42)
                & (err[:, 0] < 24)
            )
            if use.sum() >= 10:
                refined.append((key, G, p[use], xy(T, q[use])))
        if len(refined) < (2 if lid else 1):
            break
        M, v = solve(refined, w, h, lid, v)
        log["pairs"] = {k: len(p) for k, G, p, q in refined}
    log["frame"] = M.tolist()
    require(np.max(np.abs(v)) < 0.25, "Unstable artwork calibration")
    return {k: np.linalg.inv(M) @ G @ M for k, G in ops.items()}, log
