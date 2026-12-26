"""Re-evaluate weak multi-stage results with visible evidence on the same lid."""

import cv2 as cv
import numpy as np
from scipy.signal import find_peaks
from engine140.geometry import Plane
from engine140.strip import reflect
from engine139.planes import split
from engine137.detail import gradients, measure
from auto_face import polygon


def ridge(gray, ok):
    # Find a line running parallel to the rim across most visible columns.
    zone = gray[:300, 235:560]
    valid = cv.erode(ok.astype("uint8"), np.ones((7, 7), "uint8"))[:300, 235:560] > 0
    use = valid[12:270].mean(0) > 0.98
    if use.sum() < 45:
        return
    g = zone[:, use]
    axis = np.nonzero(use)[0] + 235
    ref = np.median(g, axis=1)
    line = cv.GaussianBlur(ref[:, None], (1, 7), 1.3).ravel()
    peaks, info = find_peaks(line, distance=11, prominence=40)
    opts = []
    for y, prom in zip(peaks, info["prominences"]):
        if y < 75 or y > 230 or line[y] < 145:
            continue
        pos = np.argmax(g[y - 9 : y + 10], axis=0) + y - 9
        good = (abs(pos - y) < 7) & (g[pos, np.arange(len(pos))] > 145)
        if good.mean() < 0.7:
            continue
        x = axis[good]
        z = pos[good]
        slope, b = np.polyfit(x, z, 1)
        if abs(slope) > 0.045 or np.std(z - x * slope) > 2.7:
            continue
        opts.append((float(prom), float(b), float(slope), int(x.min()), int(x.max())))
    if opts:
        return max(opts)


def frame(p, target):
    x, y = p.coords(target)
    if max(x.max(), y.max()) > 390 or min(x.min(), y.min()) < 2:
        return
    ry = ridge(p.gray, p.ok)
    rx = ridge(p.gray.T, p.ok.T)
    if not rx or not ry:
        return
    _, a, sa, _, _ = rx
    _, b, sb, _, _ = ry
    U = (x - sa * y) / a
    V = (y - sb * x) / b
    if not (min(U) < 0.8 and min(V) < 0.8 and max(U) > 1.05 and max(V) > 1.05):
        return
    result = np.zeros((len(x), 3), "uint8")
    good = np.zeros(len(x), bool)
    # Reuse a low-variance real wood patch from the same corner neighbourhood.
    z = p.gray
    std = np.sqrt(np.maximum(0, cv.blur(z * z, (23, 17)) - cv.blur(z, (23, 17)) ** 2))
    valid = cv.erode(np.uint8(p.ok), np.ones((21, 27), "uint8"), borderValue=0) > 0
    yy, xx = np.indices(z.shape)
    valid &= (xx < 480) & (yy < 450) & (xx > 40) & (yy > 35) & (z > 55) & (z < 145)
    if not valid.any():
        return
    cost = np.where(valid, std + 0.02 * (abs(xx - a) + abs(yy - b)), 1e6)
    v, u = np.unravel_index(cost.argmin(), cost.shape)

    def fold(x, w):
        return abs(x % (4 * w) - 2 * w) - w

    along = np.maximum(U, V) * min(a, b)
    across = np.minimum(U, V) * min(a, b)
    base, good = p.sample(u + fold(along, 10), v + fold(across, 7))
    result[:] = np.uint8(np.clip(base * np.where((V < U)[:, None], 1.22, 0.92), 0, 255))
    for flip, (r, s, t, d, sel) in enumerate(
        [(ry, x, y, V, V <= U), (rx, y, x, U, U < V)]
    ):
        _, inter, slope, start, end = r
        band = sel & (d > 0.92) & (d < 1.38)
        if not band.any():
            continue
        width = min(80, end - start - 3)
        if width < 25:
            return
        su = start + 2 + width / 2 + fold(s[band], width / 2)
        sv = t[band] + slope * (su - s[band])
        val, ok = p.sample(sv, su) if flip else p.sample(su, sv)
        result[band] = val
        good[band] = ok
    outlines = join(p, x, y, rx, ry, result, good, U, V)
    if outlines is None:
        return
    unit = emblem(p, x, y, rx, outlines[0], result, good)
    return (
        result,
        good,
        dict(
            unit=unit,
            outlines=outlines,
            method="designed_frame",
            ridges=[rx, ry],
            wood=[int(u), int(v)],
            aesthetic=True,
        ),
    )


def adjacent(p, t):
    proposal = reflect(p, t)
    if proposal is None:
        return
    pixels, valid, log = proposal
    if log["validation"] < 0.5 or log["support"] < 0.90:
        return
    initially = int(valid.sum())
    fill_crossing(p, t, pixels, valid)
    log.update(
        estimated_join_pixels=int(valid.sum()) - initially,
        aesthetic=int(valid.sum()) != initially,
    )
    log.update(method="adjacent_reflection")
    return pixels, valid, log


def outer_line(z, ok, b):
    # Outer outline in front of the stronger internal rail
    z = z[: int(0.67 * b), 40:390]
    ok = ok[: len(z), 40:390]
    score = np.sum((z > 140) & ok, 1) / np.maximum(50, ok.sum(1))
    peaks = find_peaks(score, height=0.50, distance=11, prominence=0.30)[0]
    peaks = peaks[(peaks > 0.22 * b) & (peaks < 0.57 * b)]
    if not len(peaks):
        return
    y = peaks[-1]
    cols = np.flatnonzero(ok[y] & (z[y] > 130))
    off = np.argmax(z[y - 5 : y + 6, cols], 0) + y - 5
    sel = abs(off - y) < 4
    if sel.sum() < 32:
        return
    slope, origin = np.polyfit(cols[sel] + 40, off[sel], 1)
    if abs(slope) < 0.04:
        return float(origin), float(slope)


def join(p, x, y, rx, ry, pixels, good, U, V):
    ox = outer_line(p.gray.T, p.ok.T, rx[1])
    oy = outer_line(p.gray, p.ok, ry[1])
    if not ox or not oy:
        return
    X = x - ox[0] - ox[1] * y
    Y = y - oy[0] - oy[1] * x
    t = np.minimum(X, Y)
    for side in [0, 1]:
        sel = (X < Y) == bool(side)
        u, v = (y, x) if side else (x, y)
        d, s = ox if side else oy
        # Match tones from the visible wood just inside each corner edge.
        im = p.im.transpose(1, 0, 2) if side else p.im
        ok = p.ok.T if side else p.ok
        xx = np.arange(1000)
        yy = np.arange(300)[:, None] - d - s * xx
        region = ok[:300] & (xx > 45) & (xx < 220) & (yy > 6) & (yy < 38)
        ref = im[:300][region]
        if len(ref) < 35:
            return
        tone = np.median(ref, axis=0)
        area = ((V <= U) if not side else (V > U)) & (np.minimum(U, V) < 0.92)
        if area.any():
            pix = pixels[area].astype("f")
            pixels[area] = np.uint8(
                np.clip(pix - np.median(pix, axis=0) + tone, 0, 255)
            )
        outer = sel & (t < 6)
        if outer.any():
            # Extend a narrow outline using intact pixels on this edge.
            su = np.maximum(d + 5, 70) + np.abs(u[outer] % 30 - 15)
            if side:
                su = su + 235
            sv = v[outer] + s * (su - u[outer])
            val, q = p.sample(sv, su) if side else p.sample(su, sv)
            idx = np.flatnonzero(outer)[q]
            pixels[idx] = val[q]
            # Continue the measured pale outline with its original width.
            line = sel & (abs(t) < 3.3)
            if line.any():
                known = ok[:300] & (xx > 60) & (xx < 385) & (abs(yy) < 1.5)
                if known.sum() > 25:
                    tint = np.percentile(im[:300][known], 70, axis=0)
                    alpha = np.clip((3.3 - abs(t[line])) / 1.6, 0, 1)[:, None]
                    pixels[line] = np.uint8((1 - alpha) * pixels[line] + alpha * tint)
    return ox, oy


def fill_crossing(p, t, pix, ok):
    x, y = p.coords(t)
    miss = ~ok
    if not miss.any():
        return
    u, v = x[miss], y[miss]
    if np.max(abs(u - v)) > 74 or np.ptp(u) > 105 or np.ptp(v) > 105:
        return
    # In a diagonal self-overlap extend the two closest visible stripe profiles.
    # Work in the better-supported triangle, then mirror at its mitre.
    lo, hi = np.minimum(u, v), np.maximum(u, v)
    mid = np.median((lo + hi) * 0.5)
    src = mid + 65 + np.abs((hi % 36) - 18)
    colors, q = p.sample(lo, src)
    if q.mean() < 0.94:
        return
    # Stay inside plain wood on the outer side of the border. Search a
    # low-texture patch close to that corner rather than repeating an inlay.
    yy, xx = np.indices((300, 300))
    z = p.gray[:300, :300]
    std = np.sqrt(np.maximum(0, cv.blur(z * z, (17, 17)) - cv.blur(z, (17, 17)) ** 2))
    ref = (
        (xx > mid * 0.42)
        & (yy > mid * 0.56)
        & (yy < mid * 0.98)
        & (xx < mid * 0.85)
        & (z > 32)
        & (z < 150)
        & (cv.erode(p.ok[:300, :300].astype("uint8"), np.ones((21, 21), "uint8")) > 0)
    )
    if not ref.any() or mid > 260 or mid < 90:
        return
    py, px = np.unravel_index(np.argmin(np.where(ref, std, 1e6)), ref.shape)
    wood, vw = p.sample(px + abs(u % 28 - 14) - 7, py + abs(v % 28 - 14) - 7)
    outside = (lo < mid - 8) & vw
    colors[outside] = wood[outside]
    vals = pix[miss]
    vals[q] = colors[q]
    pix[miss] = vals
    ok[miss] = q
    # Match the two triangular sectors separately where a reflection reverses
    # light and dark grain. Restrict changes to brown, low-contrast wood.
    zone = (
        (np.minimum(xx, yy) > mid * 0.36)
        & (np.maximum(xx, yy) < mid - 0.045 * mid)
        & p.ok[:300, :300]
        & (std < 24)
    )
    selector = (np.minimum(x, y) > mid * 0.36) & (np.maximum(x, y) < mid * 1.04) & ok
    for side in [False, True]:
        ref = zone & ((xx > yy) == side)
        dst = selector & ((x > y) == side)
        if ref.sum() < 120 or dst.sum() < 30:
            continue
        color = np.median(p.im[:300, :300][ref], axis=0)
        sample = pix[dst].astype("f")
        grain = (sample[:, 2] - sample[:, 0] > 24) & (sample.mean(1) < 170)
        if grain.sum() < 25:
            continue
        delta = np.clip(color - np.median(sample[grain], axis=0), -96, 96)
        sample[grain] += delta
        pix[dst] = np.uint8(np.clip(sample, 0, 255))


def emblem(p, x, y, rx, ox, result, good):
    # Recover a divided square using local reflection about an intact strip.
    left = int(ox[0])
    right = int(rx[1] * 0.92)
    span = int((right - left) * 0.32)
    scores = []
    for mid in range(max(span + 1, right), min(380, int(y.max()) + span // 2)):
        a = np.s_[mid - span : mid - 3, left:right]
        b = np.s_[mid + 4 : mid + span + 1, left:right]
        ok = p.ok[a] & p.ok[b][::-1]
        if ok.sum() < 0.25 * ok.size:
            continue
        one = p.gray[a][ok]
        two = p.gray[b][::-1][ok]
        if min(one.std(), two.std()) < 25:
            continue
        corr = float(np.corrcoef(one, two)[0, 1])
        scores.append((corr, mid))
    if not scores:
        return
    q, mid = max(scores)
    if q < 0.52:
        return
    v = mid + abs(y - mid)
    area = (x > left - 4) & (x < right + 4) & (abs(y - mid) < span + 6)
    if not area.any():
        return
    px, ok = p.sample(x[area] + rx[2] * (v[area] - y[area]), v[area])
    dst = np.flatnonzero(area)[ok]
    result[dst] = px[ok]
    good[dst] = True
    return dict(axis=mid, score=q, pixels=int(len(dst)))


def wide(p, target):
    # For long losses, require both visible ends to show the same horizontal profiles.
    loss = p.warp(np.float32(target)) > 0.05
    x, y, w, h = cv.boundingRect(np.uint8(loss))
    if w < 310 or w > 550 or x < 70 or x + w > 930 or y > 15 or h > 165:
        return
    g = cv.Sobel(cv.GaussianBlur(p.gray, (0, 0), 1), cv.CV_32F, 0, 1) / 8

    def profile(start, end):
        et = p.ok[:h, start:end]
        return (et * g[:h, start:end]).sum(1) / np.maximum(1, et.sum(1))

    a = profile(x - 65, x - 7)
    b = profile(x + w + 7, x + w + 65)
    corr = float(a @ b / max(1, np.linalg.norm(a) * np.linalg.norm(b)))
    if corr < 0.62 or min(abs(a).max(), abs(b).max()) < 8:
        return
    u, v = p.coords(target)
    # Mirror the bottom portion. Extend the top rails by folding at a full period.
    z = p.gray[: int(0.67 * h), x + w + 8 : 965]
    if z.shape[1] < 160:
        return
    z = z - cv.GaussianBlur(z, (0, 0), 9)

    def score(step):
        l = z[:, :-step]
        r = z[:, step:]
        return float((l * r).sum() / max(1, np.linalg.norm(l) * np.linalg.norm(r)))

    quality, step = max(
        (score(step), step) for step in range(35, min(125, z.shape[1] // 2))
    )
    if quality < 0.28:
        return
    shift = u + step * np.ceil((x + w + 9 - u) / step)
    su = np.where(v < h * 0.68, shift, 999 - u)
    pix, ok = p.sample(su, np.maximum(v, 2))
    if ok.mean() < 0.9:
        return
    return (
        pix,
        ok,
        dict(
            method="two_end_rail",
            corr=corr,
            period=step,
            repeat=quality,
            aesthetic=True,
        ),
    )


def review(a, m, r, out, src, route):
    """Audit each component, irrespective of how a pixel came to be filled."""
    face = r.get("lid137", {})
    if face.get("status") != "detected":
        return []
    region = polygon(m.shape, face["corners"])
    known = ~m & region
    outside = cv.distanceTransform(np.uint8(~m), cv.DIST_L2, 5)
    n, cc = cv.connectedComponents(m.astype("uint8"))
    grad = gradients(out)
    g = None
    log = []
    for j in range(1, n):
        t = cc == j
        inside = cv.distanceTransform(np.uint8(t & (src > 0)), cv.DIST_L2, 5) > 8
        collar = (
            known
            & (outside > 8)
            & (cv.distanceTransform(np.uint8(~t), cv.DIST_L2, 5) < 65)
        )
        if inside.sum() < 200 or collar.sum() < 600:
            continue
        sharp, ratio = measure(grad, inside)
        support, base = measure(grad, collar)
        strength = sharp / max(1, support)
        row = dict(
            component=j,
            contrast_ratio=strength,
            frequency_ratio=ratio / max(1, base),
            decision="retain",
        )
        log.append(row)
        if support < 90 or base < 1.6 or strength >= 0.58:
            continue
        row.update(decision="review_weak_detail")
        if len(face["corners"]) != 4 or not region[t].all():
            continue
        if g is None:
            g = split(a, m)
        if (
            not g
            or g[2]["upper"] > 0.4
            or np.any(g[0][m] != 1)
            or len(g[1][0]["corners"]) != 4
        ):
            continue
        p = Plane(a, m, g[1][0], flipy=True)
        if (p.field & region).sum() < 0.78 * (p.field | region).sum():
            continue
        prop = adjacent(p, t) or frame(p, t)
        if not prop:
            continue
        val, ok, meta = prop
        if not ok.all():
            continue
        test = out.copy()
        test[t] = val
        c, b = measure(gradients(test), inside)
        if c < max(1.3 * sharp, 0.55 * support) or b < 1.4:
            continue
        out[t] = val
        src[t] = 49 if meta["method"] == "designed_frame" else 48
        route[t] = 141
        row.update(
            decision="replaced",
            new_contrast_ratio=c / support,
            method=meta,
            auxiliary_lid=g[1][0]["corners"],
        )
    return log
