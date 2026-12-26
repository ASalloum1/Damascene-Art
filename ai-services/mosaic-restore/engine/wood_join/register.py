"""Refine a frozen projective half-turn using only visible, same-face evidence."""

from pathlib import Path
import cv2 as cv, numpy as np, json
from face_v3.field import invert
from face_v3.align import kernel
from scipy.spatial.distance import cdist

cfg = json.loads(Path(__file__).with_name("config.json").read_text())


def grid(shape):
    return np.dstack(np.indices(shape, dtype="f")[::-1])


def sample(im, xy, method=cv.INTER_LINEAR):
    return cv.remap(im, np.float32(xy), None, method)


def erode(m, r):
    return cv.erode(np.uint8(m), np.ones((2 * r + 1,) * 2, "uint8"), borderValue=0) > 0


def mapping(geo, roi, shape):
    # Reconstruct the reference coordinates well beyond the mask for seam validation.
    a = np.asarray(geo.get("controls", geo.get("control_points")))
    w = np.asarray(geo["weights"])
    scale = (
        geo["control_scale"]
        if "control_scale" in geo
        else geo["local_checks_800px"]["scale"]
    )
    model = (
        np.asarray(geo.get("midpoints", geo.get("midpoint_coefficients"))),
        0,
        np.asarray(geo.get("center", geo.get("center_seed"))),
        geo["span"],
    )
    y0, x0 = roi[0].start, roi[1].start
    h, b = shape
    yy, xx = np.mgrid[: h + 5 : 4, : b + 5 : 4]
    pts = np.c_[xx.ravel() + x0, yy.ravel() + y0]
    chunks = []
    for block in np.array_split(pts, 1 + len(pts) // 3500):
        delta = kernel(block * scale, a) @ w / scale
        xy, err = invert(block + delta, model)
        chunks.append(np.c_[xy, err, np.linalg.norm(delta, axis=1) * scale])
    dense = sample(np.float32(np.vstack(chunks).reshape(*xx.shape, 4)), grid(shape) / 4)
    return dense[:, :, :2].copy(), (dense[:, :, 2] < 0.0005) & (dense[:, :, 3] < 18)


def local_gray(a):
    g = cv.cvtColor(a, cv.COLOR_BGR2GRAY).astype("f")
    return cv.GaussianBlur(g, (0, 0), 1.0)


def controls(obs, donor, known, valid, dist, mag):
    # One-sided normalized patches. The nearest four pixels to the mask are reserved for verification.
    h, w = known.shape
    g, t = map(local_gray, (obs, donor))
    rad = round(19 * mag)
    sr = round(cfg["max_shift"] * mag)
    candidates = known & valid & (dist > 5) & (dist < 48 * mag)
    loc = cv.goodFeaturesToTrack(
        np.uint8(g), 420, 0.003, round(10 * mag), mask=np.uint8(candidates)
    )
    if loc is None:
        return [], []
    a = []
    b = []
    for x, y in np.int32(loc[:, 0]):
        r = rad + sr
        if min(x, y, w - 1 - x, h - 1 - y) <= r:
            continue
        p = np.s_[y - rad : y + rad + 1, x - rad : x + rad + 1]
        q = np.s_[y - r : y + r + 1, x - r : x + r + 1]
        ok = known[p] & (dist[p] > 5)
        if ok.mean() < 0.27 or g[p][ok].std() < 14:
            continue
        # Correlate only where both patches are visible; no use of masked values.
        u = np.float32(ok)
        v = np.float32(valid[q])
        l = g[p]
        z = t[q]

        def cc(A, B):
            return cv.matchTemplate(A, B, cv.TM_CCORR)

        count = cc(v, u)
        n = np.maximum(1, count)
        sl = cc(v, u * l)
        sr1 = cc(v * z, u)
        den = np.sqrt(
            np.maximum(0, (cc(v, u * l * l) - sl**2 / n))
            * np.maximum(0, (cc(v * z * z, u) - sr1**2 / n))
        )
        corr = (cc(v * z, u * l) - sl * sr1 / n) / np.maximum(den, 1e-4)
        corr[(count < 0.77 * ok.sum()) | (den < 100 * n)] = -2
        dy, dx = np.mgrid[-sr : sr + 1, -sr : sr + 1]
        score = corr - 0.00042 * (dx**2 + dy**2) / (mag**2)
        i, j = np.unravel_index(np.argmax(score), score.shape)
        if score[i, j] < cfg["min_fit"] or min(i, j, 2 * sr - i, 2 * sr - j) < 1:
            continue

        def peak(v1, c, v2):
            return np.clip(0.5 * (v2 - v1) / max(1e-5, 2 * c - v2 - v1), -0.5, 0.5)

        ux = peak(score[i, j - 1], score[i, j], score[i, j + 1])
        uy = peak(score[i - 1, j], score[i, j], score[i + 1, j])
        a.append([x, y])
        b.append([j - sr + ux, i - sr + uy, score[i, j]])
    return np.asarray(a), np.asarray(b)


def displacement(a, b, shape, mag):
    # Robust smooth extension into the hole, with displacements decaying away from evidence.
    k = cdist(a, a, "sqeuclidean")
    w = np.exp(-k / (2 * (40 * mag) ** 2)) * b[None, :, 2] ** 2
    v = b[:, :2]
    for _ in range(3):
        avg = (w @ v) / np.maximum(0.05, w.sum(1, keepdims=True))
        confidence = 1 / (1 + (np.linalg.norm(v - avg, axis=1) / (4 * mag)) ** 2)
        w = np.exp(-k / (2 * (32 * mag) ** 2)) * (b[:, 2] ** 2 * confidence)[None, :]
    weights = b[:, 2] ** 2 * confidence
    yy, xx = np.mgrid[: shape[0] + 7 : 6, : shape[1] + 7 : 6]
    loc = np.c_[xx.ravel(), yy.ravel()]
    field = []
    for group in np.array_split(loc, 1 + len(loc) // 2000):
        d = cdist(group, a, "sqeuclidean")
        z = (
            np.exp(-d / (2 * (21 * mag) ** 2))
            + 0.12 * np.exp(-d / (2 * (48 * mag) ** 2))
        ) * weights[None, :]
        field.append((z @ v) / (0.10 + z.sum(1, keepdims=True)))
    return sample(np.float32(np.vstack(field).reshape(*xx.shape, 2)), grid(shape) / 6)


def resample(obs, vis, map0, reliable, offset):
    pos = grid(offset.shape[:2]) + offset
    xy = sample(map0, pos)
    safe = (sample(np.float32(reliable), pos) > 0.99999) & (
        sample(np.float32(vis), xy) > 0.99999
    )
    img = sample(obs, xy, cv.INTER_CUBIC)
    # Interior cubic samples are allowed only where the full footprint is observed.
    strong = sample(np.float32(erode(vis, 2)), xy) > 0.99999
    img[~strong] = sample(obs, xy)[~strong]
    img[~safe] = 127
    return img, safe


def register(obs, mask, area, geo):
    mag = np.clip(max(mask.shape) / 2048, 0.55, 1.35)
    x, y, w, h = cv.boundingRect(np.uint8(area))
    pad = round(cfg["padding"] * mag)
    roi = np.s_[
        max(0, y - pad) : min(mask.shape[0], y + h + pad),
        max(0, x - pad) : min(mask.shape[1], x + w + pad),
    ]
    inside = (
        cv.fillConvexPoly(
            np.zeros_like(mask, "uint8"), np.rint(geo["corners"]).astype("int32"), 1
        )
        > 0
    )
    vis = inside & ~mask
    known = vis[roi]
    dist = cv.distanceTransform(np.uint8(~mask[roi]), cv.DIST_L2, 5)
    coord, reliable = mapping(geo, roi, known.shape)
    zero = np.zeros((*known.shape, 2), "f")
    raw, safe = resample(obs, vis, coord, reliable, zero)
    a, b = controls(obs[roi], raw, erode(known, 2), erode(safe, 2), dist, mag)
    info = dict(anchors=len(a), aligned=False)
    if len(a) < cfg["minimum_anchors"]:
        return None, info
    shift = displacement(a, b, known.shape, mag)
    new, valid = resample(obs, vis, coord, reliable, shift)
    check = known & erode(safe & valid, 2) & (dist >= 1) & (dist <= 4.5)

    def error(a):
        return float(np.mean(np.abs(a[check].astype("f") - obs[roi][check])))

    if check.sum() < cfg["minimum_checks"]:
        return None, info
    info.update(
        checks=int(check.sum()),
        before=error(raw),
        after=error(new),
        max_shift=float(np.linalg.norm(shift, axis=2).max()),
    )
    if info["after"] < info["before"] - 0.15:
        info["aligned"] = True
        raw, safe = new, valid
    return (roi, raw, safe, known, dist, mag), info
