"""Fill the perimeter from visible corresponding pieces and horizontal grain."""

import cv2 as cv, numpy as np


def pull(im, x, y, mode=cv.INTER_LINEAR):
    return cv.remap(
        im, np.float32(x), np.float32(y), mode, borderMode=cv.BORDER_REFLECT_101
    )


def mirror(im, m, base, left, d, n, info):
    h, w = m.shape
    cx, cy, rx, ry, s = d
    y, x = np.indices(m.shape, dtype="f")
    u = (x - cx) / rx
    v = (y - cy - s * (x - cx)) / ry
    r = abs(u) + abs(v)
    valid = cv.erode(np.uint8(~m), np.ones((5, 5), "uint8")) > 0
    dst = base.copy()
    pending = left.copy()
    for i, j in [(-1, 1), (1, -1), (-1, -1)]:
        tx = cx + i * rx * u
        ty = cy + j * ry * v + i * s * rx * u
        k = pending & (r > 0.68) & (pull(np.float32(valid), tx, ty) > 0.999)
        dst[k] = pull(im, tx, ty)[k]
        pending[k] = False
    if n == 6:
        for i, j in [(1, 1), (-1, 1), (1, -1), (-1, -1)]:
            tx = cx + i * rx * v
            ty = cy + j * ry * u + i * s * rx * v
            k = pending & (r > 0.94) & (pull(np.float32(valid), tx, ty) > 0.999)
            dst[k] = pull(im, tx, ty)[k]
            pending[k] = False
    return dst, pending, valid, u, v, r


def wood(im, d, u, v, r, valid, info):
    # Map a full-height strip with minimal horizontal variation back along the grain.
    cx, cy, rx, ry, s = d
    gray = cv.cvtColor(im, cv.COLOR_BGR2GRAY)
    dx = cv.Sobel(gray, cv.CV_32F, 1, 0)
    scores = []
    for sign in (1, -1):
        for loc in np.arange(0.7, 1.31, 0.025):
            for span in (0.042, 0.057, 0.095, 0.145):
                z = (u * sign > loc) & (u * sign < loc + span) & (abs(v) < 1.48)
                if z.sum() < 100 or valid[z].mean() < 0.995:
                    continue
                t = z & (abs(v) < 1.2)
                score = float(
                    0.4
                    * np.percentile(
                        abs(gray[t].astype(float) - np.median(gray[t])), 99.6
                    )
                    + np.std(gray[t])
                    + 0.3 * np.mean(abs(dx[t]))
                    + 2 / span**0.5
                )
                scores.append((score, loc, span, sign))
    if not scores:
        return
    score, loc, span, sign = min(scores)
    info["grain_score"] = score
    info["strip"] = [loc, span, sign]
    if score > 34:
        return
    z = abs(((u * sign - loc + span) % (span * 2)) - span) + loc
    tx = cx + sign * rx * z
    ty = cy + ry * v + s * (tx - cx)
    return pull(im, tx, ty), pull(np.float32(valid), tx, ty) > 0.999


def fill(im, m, base, left, d, n, info):
    dst, pending, valid, u, v, r = mirror(im, m, base, left, d, n, info)
    cx, cy, rx, ry, s = d
    if n != 6:
        grain = wood(im, d, u, v, r, valid, info)
        if grain is not None:
            tex, ok = grain
            area = ok & m & (r > 0.97) & ((abs(u) < 0.847) | (abs(v) > 1.06) | pending)
            dst[area] = tex[area]
            pending[area] = False
        else:
            # Fold repeating carved fragments from the exposed flanks. The
            # centre and the border require different source strips.
            rim = abs(v) > 1.02
            mid = 0.82 if n == 8 else 0.80
            width = 0.102 if n == 8 else 0.275
            for a in (0.0, 0.27, -0.23):
                shifted = abs(
                    ((abs(u) - mid + width + a * width) % (2 * width)) - width
                )
                sample_x = np.where(
                    rim & (n == 8),
                    0.575 + 0.16 * shifted / width,
                    mid - width * 0.5 + shifted,
                )
                for sx, sy in [(1, 1), (-1, 1), (1, -1), (-1, -1)]:
                    tx = cx + rx * sample_x * sx
                    ty = cy + ry * v * sy + s * (tx - cx)
                    if n == 8:
                        ty = np.where(
                            rim,
                            ty,
                            cy
                            + ry * sy * np.sign(v) * (0.48 + 0.19 * np.cos(16 * v))
                            + s * (tx - cx),
                        )
                    allow = valid & (r > 1.03)
                    area = (
                        pending & (r > 0.98) & (pull(np.float32(allow), tx, ty) > 0.999)
                    )
                    dst[area] = pull(im, tx, ty)[area]
                    pending[area] = False
    if n == 8:
        # Reconstruct narrow horizontal runs on the projected rim from the
        # consensus of their exposed ends rather than the cut-off corners.
        idx = np.arange(1.015, 1.55, 0.0025)
        x0 = np.linspace(-0.735, 0.735, 440)
        for sy in [-1, 1]:
            v0 = sy * idx[:, None]
            tx = cx + rx * x0[None, :] + 0 * v0
            ty = cy + ry * v0 + s * (tx - cx)
            src = pull(im, tx, ty).astype("f")
            ok = pull(valid.astype("f"), tx, ty) > 0.999
            src[~ok] = np.nan
            import warnings

            with warnings.catch_warnings():
                warnings.simplefilter("ignore", RuntimeWarning)
                med = np.nanmedian(src, 1)
            good = np.isfinite(med[:, 0])
            if good.sum() > len(idx) * 0.36:
                color = np.stack(
                    [np.interp(idx, idx[good], row[good]) for row in med.T], 1
                )
                pos = np.clip(
                    np.rint((v * sy - idx[0]) / 0.0025).astype(int), 0, len(idx) - 1
                )
                zone = (v * sy > 1.015) & m
                dst[zone] = color[pos[zone]]
                pending[zone] = False
    gaps = pending & (r > 1.01)
    info["residual_px"] = int(gaps.sum())
    if gaps.any():
        dst[gaps] = cv.inpaint(dst, np.uint8(gaps), 4, cv.INPAINT_TELEA)[gaps]
    return dst, valid, u, v, r
