"""Re-register a repeated wall panel in the plane of the front face."""

import cv2 as cv
import numpy as np
from .geometry import xy

W, H = 432, 272
RECT = np.float32([[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]])


def corr(a, b, mask):
    if mask.sum() < 100 or min(a[mask].std(), b[mask].std()) < 3:
        return -1.0
    return float(np.corrcoef(a[mask], b[mask])[0, 1])


def registered(o, m, quads):
    def warp(image, T, flags=1):
        return cv.warpPerspective(image, T, (W, H), flags=flags)

    def plane(q):
        return cv.getPerspectiveTransform(np.float32(q), RECT)

    L = plane(quads[1])
    target = warp(o, L)
    ref = cv.cvtColor(target, 6)
    hole = warp(np.float32(m), L) > 0
    known = cv.dilate(np.uint8(hole), np.ones((13, 13), np.uint8)) == 0
    y, x = np.indices((H, W))
    valid = known & (x > 14) & (x < W - 15) & (y > 9) & (y < H - 10)
    # Reserve complete blocks of the visible wood, in addition to the gap.
    val = (x // 31 + 2 * (y // 23)) % 5 == 1
    ring = valid & (cv.distanceTransform(np.uint8(~hole), 2, 3) < 36)
    training = valid & ~val
    test = valid & val
    out = []
    for i in [0, 2]:
        side = quads[i]
        if not cv.isContourConvex(side):
            continue
        S = plane(side)
        src = warp(o, S)
        gray = cv.cvtColor(src, 6)
        blocked = warp(np.float32(m), S) > 0
        if blocked.any():
            continue

        # Match the lower panel by the long double rails and vertical inlay.
        def frame(g, known):
            dx = np.abs(cv.Sobel(g, 5, 1, 0)) * known
            dy = np.abs(cv.Sobel(g, 5, 0, 1)) * known

            def band(weights, start, end, radius=10):
                values = np.float32(weights)
                smoothed = cv.GaussianBlur(
                    values[:, None], (1, 2 * radius + 1), radius * 0.55
                ).ravel()
                pos = start + int(smoothed[start:end].argmax())
                idx = np.arange(len(values))
                weights = values * (np.abs(idx - pos) < radius * 1.35)
                if weights.sum() < 100:
                    return None
                return float(np.average(idx, weights=weights))

            top = band(dy[:, 24:-24].mean(1), int(0.36 * H), int(0.73 * H))
            if top is None:
                return
            bottom = band(dy[:, 24:-24].mean(1), int(top + 0.22 * H), H - 4)
            if bottom is None:
                return
            vertical = dx[int(top + 9) : int(bottom - 9)].mean(0)
            left = band(vertical, 60, 182, 14)
            right = band(vertical, 255, 398, 14)
            if left is None or right is None:
                return
            return np.float32([[left, top], [right, top], [left, bottom]])

        box = frame(ref, known)
        other = frame(gray, ~blocked)
        if box is None or other is None:
            continue
        origin = np.vstack([cv.getAffineTransform(other, box), [0, 0, 1]]).astype("f")
        if not 0.65 < np.linalg.det(origin) < 1.6:
            continue
        panel = y > box[0, 1] - 26
        train_mask = np.uint8(training & panel) * 255

        def normalize(g):
            g = g.astype("f")
            return g - cv.GaussianBlur(g, (0, 0), 6)

        norm_ref = normalize(ref)
        # Match local contrast separately so differences in stain and light
        # on adjacent walls do not move the rails.
        for source, dest in [(normalize(gray), norm_ref), (gray, ref)]:
            for motion in [cv.MOTION_AFFINE, cv.MOTION_HOMOGRAPHY]:
                mat = origin.copy()
                for smooth in (11, 5, 3):
                    try:
                        _, fit = cv.findTransformECC(
                            source,
                            dest,
                            (
                                mat[:2].copy()
                                if motion == cv.MOTION_AFFINE
                                else mat.copy()
                            ),
                            motion,
                            (3, 70, 0.00001),
                            train_mask,
                            smooth,
                        )
                    except cv.error:
                        break
                    updated = mat.copy()
                    updated[: len(fit)] = fit
                    q = xy(RECT, updated)
                    if (
                        not np.isfinite(q).all()
                        or not cv.isContourConvex(q.astype("f"))
                        or np.max(np.linalg.norm(q - RECT, axis=1)) > 0.40 * W
                    ):
                        break
                    mat = updated
                mat = np.linalg.inv(mat)
                registered_gray = warp(gray, np.linalg.inv(mat))
                good = warp(np.full_like(gray, 255), np.linalg.inv(mat)) == 255
                if (hole & ~good).any():
                    continue
                checks = corr(norm_ref, normalize(registered_gray), test & good & panel)
                local = corr(norm_ref, normalize(registered_gray), ring & good & panel)
                if checks < 0.55 or local < 0.40:
                    continue
                score = 0.6 * checks + 0.4 * local
                T = np.linalg.inv(S) @ mat @ L
                out.append(
                    (
                        score,
                        T,
                        dict(
                            donor=i,
                            held_out=checks,
                            ring=local,
                            model=int(motion),
                            rail=float(box[0, 1]),
                            plane=L,
                        ),
                    )
                )
    return max(out, key=lambda item: item[0], default=None)


def panel_transfer(o, m, owner, geo, out, labels):
    loss = m & (owner == 2)
    if not loss.any():
        return {}
    quads = np.float32(
        [geo["sides"][0], geo["faces"][1]["face"]["corners"], geo["sides"][1]]
    )
    result = registered(o, m, quads)
    if result is None:
        return dict(status="no_supported_panel")
    score, T, log = result
    donor = np.zeros(m.shape, np.uint8)
    cv.fillConvexPoly(donor, np.rint(quads[log["donor"]]).astype("int32"), 1)
    donor[m] = 0
    donor = cv.erode(donor, np.ones((9, 9), np.uint8))
    x, y, w, h = cv.boundingRect(np.uint8(loss))
    pad = max(12, round(0.25 * w))
    x0 = max(x - pad, 0)
    y0 = max(y - pad, 0)
    sl = np.s_[y0 : y + h + pad, x0 : x + w + pad]
    zone = loss[sl]
    safe = donor
    A = T @ np.array([[1, 0, x0], [0, 1, y0], [0, 0, 1]])

    def crop(im, interp):
        return cv.warpPerspective(
            im, A, zone.shape[::-1], flags=cv.WARP_INVERSE_MAP | interp
        )

    valid = crop(safe, 0) > 0
    if not valid[zone].all():
        return dict(status="donor_out_of_bounds")
    patch = crop(o, cv.INTER_CUBIC).astype("f")
    target = o[sl].astype("f")
    # Match illumination with valid, corresponding pixels around the missing region.
    ring = valid & ~m[sl] & (owner[sl] == 2)
    if ring.sum() < 200:
        return dict(status="insufficient_colour_support")
    lo, hi = np.percentile(patch[ring], (8, 92), axis=0)
    a, b = np.percentile(target[ring], (8, 92), axis=0)
    gain = np.clip((b - a) / np.maximum(hi - lo, 1), 0.72, 1.42)
    diff = target - patch * gain
    bias = np.median(diff[ring], axis=0)
    residual = np.clip(diff - bias, -22, 22)

    def blur(a):
        return cv.GaussianBlur(a, (0, 0), max(3, 0.16 * w))

    weights = ring.astype("f")
    local = blur(residual * weights[:, :, None]) / np.maximum(
        blur(weights)[:, :, None], 0.02
    )
    colors = np.clip(np.rint(patch * gain + bias + local), 0, 255).astype("uint8")
    # Carry continuous strips along the same rectified row. Use only visible
    # samples from the front itself, before the framed motif starts.
    plane = log["plane"]
    field = cv.warpPerspective(o, plane, (W, H))
    known = cv.warpPerspective(np.float32((owner == 2) & ~m), plane, (W, H)) > 0.999
    known = cv.erode(np.uint8(known), np.ones((5, 5), np.uint8)) > 0
    yy, xx = np.where(zone)
    coords = xy(np.c_[xx + x0, yy + y0], plane)
    u, v = coords.T
    stripe = log["rail"]
    mixed = np.zeros(len(v), bool)
    # The rail must be visible to the left AND right. If it is not, retain
    # only the registered side candidate.
    for j in np.unique(np.rint(v[v <= stripe + 7]).astype(int)):
        if j < 0 or j >= H:
            continue
        row = np.flatnonzero(np.rint(v) == j)
        if not len(row):
            continue
        pos = np.flatnonzero(known[j])
        left = pos[pos < u[row].min()]
        right = pos[pos > u[row].max()]
        if min(len(left), len(right)) < 15:
            continue
        l, r = left[-1], right[0]
        a = field[j, left[-14:]].astype("f")
        b = field[j, right[:14]].astype("f")
        if np.max(np.std(np.vstack([a, b]), axis=0)) > 34:
            continue
        weights = np.clip((u[row] - l) / (r - l), 0, 1)[:, None]
        interp = (1 - weights) * a.mean(0) + weights * b.mean(0)
        # Reuse actual grain after removing any slow change in illumination.
        sample = left[np.mod(np.rint(l - u[row]).astype(int), len(left))]
        details = field[j, sample].astype("f") - np.median(field[j, left], axis=0)
        alpha = np.clip((stripe + 7 - j) / 3, 0, 1)
        idx = (yy[row], xx[row])
        colors[idx] = np.clip(
            (1 - alpha) * colors[idx]
            + alpha * (interp + 0.90 * np.clip(details, -12, 12)),
            0,
            255,
        )
        mixed[row] = True
    out[sl][zone] = colors[zone]
    labels[sl][zone] = 600 + log["donor"] // 2
    labels[sl][yy[mixed], xx[mixed]] = 602
    return dict(
        log,
        front_row_pixels=int(mixed.sum()),
        status="registered",
        aesthetic_only=True,
        donor_transform=T,
        score=score,
        colour_gain=gain,
    )
