"""Find repeated inlay in a rectified panel and validate it on a withheld rim."""

import cv2 as cv
import numpy as np
from engine2140.band import mapped, sample
from translation.align import normcorr
from engine2150.pipeline import require


def rectify(s, r, face):
    require(
        face.get("side_count") == 4 and face.get("mask_outside_face") == 0,
        "Unverified quadrilateral",
    )
    w, h = face["rectified_size"]
    M = np.array(face["image_to_face"], dtype=float)
    if w < h:
        M = np.array([[0, -1, h - 1], [1, 0, 0], [0, 0, 1.0]]) @ M
        w, h = h, w
    require(
        2.0 <= w / h <= 12 and h >= 72 and w <= 4096, "Not a supported elongated face"
    )
    g = cv.warpPerspective(cv.cvtColor(s, cv.COLOR_BGR2GRAY), M, (w, h)).astype("f")
    loss = cv.warpPerspective(np.float32(r), M, (w, h)) > 0
    x, y, a, b = cv.boundingRect(np.uint8(loss))
    diameter = max(a, b)
    require(
        min(a, b) >= 20
        and diameter <= 0.86 * h
        and min(x, y, w - x - a, h - y - b) >= 5,
        "Gap too close to panel edge",
    )
    center = np.array([x + (a - 1) / 2, y + (b - 1) / 2], dtype="f")
    dist = cv.distanceTransform(np.uint8(~loss), cv.DIST_L2, 5)
    hold = (dist >= 3) & (dist < max(7, 0.09 * diameter))
    fit = (dist >= max(9, 0.09 * diameter + 2)) & (dist <= 0.32 * diameter)
    fit[:5] = fit[-5:] = False
    fit[:, :5] = fit[:, -5:] = False
    require(fit.sum() >= 220 and hold.sum() >= 90, "Insufficient surrounding pattern")
    return M, g, loss, center, diameter, fit, hold


def seeds(g, loss, c, d, fit):
    # Coarse scale and reflection search restricted to the length of the panel.
    h, w = g.shape
    scale = min(1.0, 72 / d)
    W, H = round(w * scale), round(h * scale)
    small = cv.resize(g, (W, H), interpolation=cv.INTER_AREA)
    mask = cv.resize(np.uint8(fit), (W, H), interpolation=cv.INTER_NEAREST) > 0
    # Keep training and validation separated after downsampling.
    mask = cv.erode(np.uint8(mask), np.ones((3, 3), "uint8")) > 0
    center = (c + 0.5) * [W / w, H / h] - 0.5
    ds = d * scale
    x, y, tw, th = cv.boundingRect(np.uint8(mask))
    # Restrict height to leave room for scale changes.
    y = max(y, round(center[1] - 0.36 * H))
    end = min(H, round(center[1] + 0.36 * H))
    tile = small[y:end, x : x + tw]
    valid = np.uint8(mask[y:end, x : x + tw])
    require(valid.sum() > 100 and np.std(tile[valid > 0]) >= 12, "Low texture")

    proposals = []
    for sx in (0.76, 0.91, 1.06, 1.21, 1.36):
        for sy in (0.82, 0.96, 1.10, 1.24):
            u, v = round(tw * sx), round(len(tile) * sy)
            if u >= W or v >= H:
                continue
            t = cv.resize(tile, (u, v))
            k = cv.resize(valid, (u, v), interpolation=cv.INTER_NEAREST)
            rel = (center - [x, y] + 0.5) * [u / tw, v / len(tile)] - 0.5
            for ax, ay in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
                target = t[::ay, ::ax].copy()
                support = k[::ay, ::ax].copy()
                scores = cv.matchTemplate(
                    small, target, cv.TM_CCOEFF_NORMED, mask=support
                )
                dx, dy = np.where(np.array([ax, ay]) > 0, rel, [u - 1, v - 1] - rel)
                yy, xx = np.ogrid[: scores.shape[0], : scores.shape[1]]
                good = (
                    abs(xx + dx - center[0]) > max(ds * 1.35, 0.67 * u + ds * 0.55)
                ) & (abs(yy + dy - center[1]) < 0.27 * H)
                scores[~good | ~np.isfinite(scores)] = -2
                _, score, _, (i, j) = cv.minMaxLoc(scores)
                if score < 0.32:
                    continue
                q = (np.array([i + dx, j + dy]) + 0.5) * [w / W, h / H] - 0.5
                proposals.append(
                    (score, ax, ay, np.diag([ax * u / tw, ay * v / len(tile)]), q)
                )
    seen = {}
    for score, ax, ay, A, q in sorted(proposals, key=lambda item: -item[0]):
        key = (ax, ay)
        if seen.get(key, 0) >= 2:
            continue
        seen[key] = seen.get(key, 0) + 1
        yield score, A, q


def refine(g, fit, c, d, A, q):
    # Robust Gauss-Newton registration on the outer context only.
    yy, xx = np.where(fit)
    step = max(1, len(xx) // 5000)
    x, y = xx[::step], yy[::step]
    X = np.float32(np.c_[(np.c_[x, y] - c) / d, np.ones(len(x))])
    U = np.float32(np.vstack((A.T * d, q)))
    for sigma in (max(1.7, d * 0.018), 1.2):
        smooth = cv.GaussianBlur(g, (0, 0), sigma)
        grad = np.dstack(
            (
                cv.Sobel(smooth, cv.CV_32F, 1, 0, scale=0.125),
                cv.Sobel(smooth, cv.CV_32F, 0, 1, scale=0.125),
            )
        )
        for _ in range(18):
            pos = X @ U
            k = ((pos >= 2) & (pos < np.array(g.shape[::-1]) - 2)).all(1)
            require(k.mean() > 0.72, "Poor registration overlap")
            a = smooth[y[k], x[k]]
            b = sample(smooth, pos[k])
            residual = a - b
            residual -= np.median(residual)
            J = (X[k, :, None] * sample(grad, pos[k])[:, None, :]).reshape(-1, 6)
            weight = np.minimum(1, 28 / np.maximum(abs(residual), 1))
            delta = np.linalg.lstsq(J * weight[:, None], residual * weight, rcond=None)[
                0
            ].reshape(3, 2)
            U += delta
            if np.linalg.norm(delta) < 0.035:
                break
    B = U[:2].T / d
    require(
        np.max(np.abs(B - A)) < 0.23
        and np.linalg.norm(U[2] - q) < 0.13 * d
        and 0.64 < abs(np.linalg.det(B)) < 1.88,
        "Unstable scale",
    )
    return B, U[2]


def predict(s, r, face):
    M, g, loss, c, d, fit, hold = rectify(s, r, face)
    inv = np.linalg.inv(M)
    y, x = np.where(r)
    poly = (
        cv.fillConvexPoly(
            np.zeros(r.shape, "uint8"), np.int32(np.rint(face["corners"])), 1
        )
        > 0
    )
    safe = cv.distanceTransform(np.uint8(poly & ~r), 2, 5)
    trials = []
    for score, A, q in seeds(g, loss, c, d, fit):
        try:
            B, t = refine(g, fit, c, d, A, q)
        except (ValueError, np.linalg.LinAlgError):
            continue
        T = np.eye(3)
        T[:2, :2] = B
        T[:2, 2] = t - B @ c
        donor = mapped(x, y, inv @ T @ M)
        if (sample(safe, donor) < 4).any():
            continue

        def measure(region):
            yy, xx = np.where(region)
            pts = mapped(xx, yy, T)
            ok = ((pts >= 3) & (pts < np.array(g.shape[::-1]) - 3)).all(1)
            ok &= sample(np.uint8(loss) * 255, pts) == 0
            if ok.mean() < 0.78:
                return -1
            return normcorr(g[yy[ok], xx[ok]], sample(g, pts[ok]))

        trials.append((measure(fit), T, score))
    require(trials, "No supported repeat")
    train, T, seed = max(trials, key=lambda item: item[0])
    # Never use the withheld ring to choose among candidates.
    transform = inv @ T @ M
    yy, xx = np.where(hold)
    from .join import adjust, tone

    warp = adjust(g, loss, T, d) if d >= 80 else None

    def donor_points(xx, yy):
        if warp is None:
            return mapped(xx, yy, transform)
        uv = mapped(xx, yy, M)
        return mapped(*warp(uv).T, inv)

    pts = mapped(xx, yy, T)
    ok = ((pts >= 3) & (pts < np.array(g.shape[::-1]) - 3)).all(1)
    ok &= sample(np.uint8(loss) * 255, pts) == 0
    require(ok.mean() >= 0.93, "Unverified boundary")
    held = normcorr(g[yy[ok], xx[ok]], sample(g, pts[ok]))
    yy, xx = np.where(
        (cv.dilate(np.uint8(r), np.ones((17, 17), "uint8")) > 0) & (safe > 2)
    )
    dest = donor_points(xx, yy)
    require((sample(safe, dest) > 3.6).all(), "Unsafe rim source")
    observed = s[yy, xx].astype("f")
    pred = sample(s, dest).astype("f")
    correction = np.clip(np.median(observed - pred, axis=0), -22, 22)
    mae = float(np.abs(observed - pred - correction).mean())
    rim = normcorr(observed.mean(1), pred.mean(1))
    require(
        train > 0.60 and held > 0.57 and rim > 0.54 and mae < 32,
        f"Poor match {train:.3f} {held:.3f} {rim:.3f} {mae:.1f}",
    )
    donor = donor_points(x, y)
    require((sample(safe, donor) > 3.6).all(), "Unsafe adjusted source")
    out = s.copy()
    out[r] = tone(s, donor, np.c_[x, y], np.c_[xx, yy], observed, pred, correction)
    return (
        out,
        donor,
        dict(
            local_correction=warp is not None,
            fit=train,
            held=held,
            rim=rim,
            rim_mae=mae,
            correction=correction.tolist(),
            candidates=len(trials),
            transform=transform.tolist(),
            panel_transform=T.tolist(),
            source_clearance=float(sample(safe, donor).min()),
        ),
    )
