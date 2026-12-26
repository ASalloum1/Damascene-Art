"""Planar strip continuation from a nearby, visible run on the same side."""

from .geometry import Plane
import numpy as np, cv2 as cv


def side_patch(p, target):
    missing = p.warp(np.float32(target)) > 0.05
    x, y, w, h = cv.boundingRect(np.uint8(missing))
    if w < 15 or w > 310 or h > 210 or y > 30:
        return
    top = p.gray
    grad = cv.Sobel(cv.GaussianBlur(top, (0, 0), 1), cv.CV_32F, 0, 1) / 8
    ok = cv.erode(np.uint8(p.ok), np.ones((7, 7), np.uint8), borderValue=0) > 0
    # Seek repeated rails in the undamaged portion immediately next to the gap.
    span = min(h + 26, p.h - 4)
    gap = cv.distanceTransform(np.uint8(~missing), cv.DIST_L2, 5)
    yy, xx = np.indices(gap.shape)
    band = ok & (yy < span) & (gap > 5) & (gap < 100) & (yy > 4)
    if band.sum() < 300:
        return
    candidates = []
    # Reflect the closest same-height interval rather than stretch a distant wall.
    for sign in [1, -1]:
        pivot = x + w + 4 if sign == 1 else x - 4
        if not (0 < pivot < 1000 and 1 < pivot + sign * w < 999):
            continue
        region = band & ((xx - pivot) * sign >= 0) & ((xx - pivot) * sign < 75)
        if region.sum() < 200:
            continue
        ya, xa = np.where(region)
        # Repeated horizontal boundaries must be supported along their length.
        edge = np.bincount(
            ya, weights=np.abs(grad[region]), minlength=p.h
        ) / np.maximum(1, np.bincount(ya, minlength=p.h))
        if edge.max() < 5:
            continue
        u, v = p.coords(target)
        mirror = 2 * pivot - u
        # The projection of a rim can be off by a few pixels. Estimate the
        # slope of the stripe along the known part and check distant samples.
        off = (xx - pivot) * sign
        near = ok & (off >= 0) & (off < 30)
        far = ok & (off >= 55) & (off < 85)

        def profile(reg):
            return ((grad * reg).sum(1) / np.maximum(1, reg.sum(1)))[4:span]

        a, b = profile(near), profile(far)
        if len(a) < 20:
            continue
        vals = []
        for delta in range(-5, 6):
            aa = a[5:-5]
            bb = b[5 + delta : len(b) - 5 + delta]
            vals.append(
                (
                    float(aa @ bb / max(1, np.linalg.norm(aa) * np.linalg.norm(bb))),
                    delta,
                )
            )
        corr, dz = max(vals)
        if corr < 0.53:
            continue
        dv = (mirror - u) * sign * dz / 55
        pix, valid = p.sample(mirror, np.maximum(2, v + dv))
        if valid.mean() < 0.90:
            continue
        candidates.append(
            (
                corr - 0.06 * abs(dz),
                pix,
                valid,
                dict(
                    method="rail_fold",
                    pivot=pivot,
                    direction=sign,
                    profile_corr=corr,
                    drift=dz,
                ),
            )
        )
    if not candidates:
        return
    return max(candidates, key=lambda v: v[0])[1:]


def weave(p, target):
    # At a gap with intact ends, sample the nearest section from each end.
    # Measure the horizontal alignment on the observed edges of each arm.
    loss = p.warp(np.float32(target)) > 0.05
    X, Y, W, H = cv.boundingRect(np.uint8(loss))
    if Y > 8 or H > 190 or W > 310 or W < 20:
        return
    proposal = side_patch(p, target)
    if proposal is None:
        return
    pix, ok, log = proposal
    u, v = p.coords(target)
    if X > 65 and X + W < 920:
        pivot = X - 4
        # The local sample is sharper than the far end of an oblique wall.
        extra, good = p.sample(np.maximum(4, 2 * pivot - u), np.maximum(2, v))
        select = target.copy()
        select[target] = good
        buf = np.zeros_like(p.a, dtype="f")
        buf[select] = extra[good]
        smooth = cv.GaussianBlur(buf, (0, 0), 1.6)[target] / np.maximum(
            0.001, cv.GaussianBlur(np.float32(select), (0, 0), 1.6)[target, None]
        )
        end = pivot + min(0.52 * W, pivot - 5)
        alpha = np.clip((end - u) / max(10, 0.16 * W), 0, 1) * good
        pix = np.uint8(
            np.clip(pix * (1 - alpha[:, None]) + smooth * alpha[:, None], 0, 255)
        )
        log["second_end"] = int((alpha > 0).sum())
    if not ok.all():
        return pix, ok, log
    # Compensate low-frequency colour near seams using only visible wood.
    a = p.a.astype("f")
    col = np.zeros_like(a)
    col[target] = pix
    dst = cv.GaussianBlur(col, (0, 0), 14)
    mass = cv.GaussianBlur(np.float32(target), (0, 0), 14)
    valid = cv.GaussianBlur(np.float32(p.safe), (0, 0), 14)
    src = cv.GaussianBlur(a * np.float32(p.safe)[:, :, None], (0, 0), 14)
    delta = src[target] / np.maximum(0.01, valid[target, None]) - dst[
        target
    ] / np.maximum(0.01, mass[target, None])
    pix = np.clip(
        pix.astype("f")
        + np.clip(delta, -24, 24) * np.clip(valid[target, None] * 3, 0, 0.75),
        0,
        255,
    )
    col[target] = pix
    smooth = cv.GaussianBlur(col, (0, 0), 1.75)[target] / np.maximum(
        0.01, cv.GaussianBlur(np.float32(target), (0, 0), 1.75)[target, None]
    )
    return (
        np.uint8(np.clip(pix + np.clip((pix - smooth) * 0.55, -28, 28), 0, 255)),
        ok,
        log,
    )
