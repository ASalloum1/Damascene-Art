"""Match a rectified repeating band and sample from the original masked input once."""

import cv2 as cv
import numpy as np
from .geometry import locate, bound
from .pipeline import require
from translation.align import normcorr
from translation.detect import cfg


def register(s, r):
    q, M, W, H, spill = locate(s, r)
    return dict(
        target=q.tolist(),
        transform=M.tolist(),
        width=W,
        height=H,
        area=bound(q, M, r),
        spill=int(spill.sum()),
    )


def period(s, r, M, W, H, dist):
    # Frame edges may repeat twice as often as the wood units. Compare
    # chroma as well as horizontal detail on the intact portion of the row.
    scale = min(1.0, 640 / W)
    w, h = round(W * scale), round(H * scale)
    require(h >= 20, "Shallow band")
    transform = np.diag([w / W, h / H, 1.0]) @ M
    strip = cv.warpPerspective(s, transform, (w, h))
    lab = cv.cvtColor(strip, cv.COLOR_BGR2LAB).astype("f")
    signal = lab[:, :, 0] - cv.GaussianBlur(lab[:, :, 0], (0, 1), max(2, h * 0.055))
    clean = cv.warpPerspective(dist, transform, (w, h)) > max(4, H * 0.06)
    loss = cv.warpPerspective(np.uint8(r), transform, (w, h))
    rows = np.where(loss)[0]
    require(rows.size > 0, "No rectified damage")
    clean[: max(0, int(np.median(rows) - 0.25 * h))] = False
    clean[int(np.median(rows) + 0.26 * h) + 1 :] = False
    options = []
    for i in range(max(14, round(0.33 * h)), w // 2):
        k = clean[:, i:] & clean[:, :-i]
        if (
            k.sum() < max(180, 0.18 * clean.sum())
            or np.count_nonzero(k.any(0)) < i * 0.7
        ):
            continue
        L, R = signal[:, i:][k], signal[:, :-i][k]
        if min(L.std(), R.std()) < 8:
            continue
        detail = normcorr(L, R)
        if detail < cfg["min_peak"]:
            continue
        color = []
        for c in [1, 2]:
            a, b = lab[:, i:, c][k], lab[:, :-i, c][k]
            if min(a.std(), b.std()) > 3:
                color.append(normcorr(a, b))
        score = 0.6 * detail + 0.4 * np.mean(color) if color else detail
        options.append((float(score), i, float(detail)))
    require(options, "No repeated band")
    score, i, detail = max(options)
    require(score >= cfg["min_primary"], "Weak band period")
    return i * W / w, dict(score=score, detail=detail)


def mapped(x, y, T):
    return cv.perspectiveTransform(np.float32([np.c_[x, y]]), T)[0]


def sample(im, pts, method=cv.INTER_LINEAR):
    # remap limits either dimension to less than SHRT_MAX.
    if len(pts) > 30000:
        return np.concatenate(
            [sample(im, pts[i : i + 30000], method) for i in range(0, len(pts), 30000)]
        )
    return cv.remap(im, np.ascontiguousarray(pts[:, None], dtype="f"), None, method)[
        :, 0
    ]


def repair(s, dist, M, W, H, step, lab, i, gray, stat):
    x, y, w, h, _ = stat
    pad = int(max(8, 0.33 * h))
    box = np.s_[max(0, y - pad) : y + h + pad, max(0, x - pad) : x + w + pad]
    ring = cv.distanceTransform(np.uint8(lab[box] != i), cv.DIST_L2, 5)
    yy, xx = np.where((ring <= pad) & (dist[box] > 1.6))
    xx += box[1].start
    yy += box[0].start
    uv = mapped(xx, yy, M)
    use = (uv[:, 0] > 1) & (uv[:, 0] < W - 1) & (uv[:, 1] > 1) & (uv[:, 1] < H - 1)
    yy, xx, uv = yy[use], xx[use], uv[use]
    hold = dist[yy, xx] < max(4.5, 0.12 * h)
    require(min(hold.sum(), (~hold).sum()) >= 36, "Insufficient rim")
    truth = gray[yy, xx]
    ry, rx = np.where(lab == i)
    pixels = mapped(rx, ry, M)
    inv = np.linalg.inv(M)
    require(len(pixels) > 0, "Empty target")
    candidates = []
    # Strictly separate source and target. Skip a repeat if it is masked.
    for n in range(1, min(int(W / step), cfg["max_steps"]) + 1):
        for direction in [-1, 1]:
            shift = direction * n * step
            if (pixels[:, 0] + shift).min() < 2 or (pixels[:, 0] + shift).max() > W - 2:
                continue
            base = np.float32([shift, 0])
            fit = uv[~hold] + base
            ref = truth[~hold]
            stride = max(1, int(np.ceil(len(fit) / 3000)))
            fit, ref = fit[::stride], ref[::stride]

            def trial(dx, dy):
                origin = cv.perspectiveTransform(np.float32([fit + (dx, dy)]), inv)[0]
                keep = sample(dist, origin) > 1.8
                if keep.mean() < 0.55:
                    return -1.0
                check = sample(gray, origin)
                return normcorr(ref[keep], check[keep]) - 0.025 * (1.0 - keep.mean())

            radius = min(7, max(2, round(step * 0.035)))
            rough = max(
                (trial(dx, dy), dx, dy)
                for dx in range(-radius, radius + 1)
                for dy in range(-2, 3)
            )
            if rough[0] < 0.35:
                continue
            quality, dx, dy = max(
                (trial(u, v), u, v)
                for u in rough[1] + np.arange(-0.75, 1, 0.25)
                for v in rough[2] + np.arange(-0.75, 1, 0.25)
            )
            delta = base + np.float32([dx, dy])
            # Remain on the same panel, including only a narrow strip under the silhouette.
            if (pixels[:, 0] + delta[0]).min() < 2 or (
                pixels[:, 0] + delta[0]
            ).max() > W - 2:
                continue
            source = cv.perspectiveTransform(np.float32([pixels + delta]), inv)[0]
            if (source < 2).any() or (source >= np.array(s.shape[1::-1]) - 2).any():
                continue
            if np.min(sample(dist, source)) < 3.6:
                continue
            candidates.append(
                (quality - 0.012 * n, quality, n * direction, delta, source)
            )
    require(candidates, "No unmasked repeat for component " + str(i))
    _, quality, n, delta, source = max(candidates, key=lambda v: v[0])
    context = cv.perspectiveTransform(np.float32([uv + delta]), inv)[0]
    ok = sample(dist, context) > 2
    valid = ok & hold
    require(
        valid.sum() >= 36 and valid.sum() > 0.48 * hold.sum(), "Insufficient validation"
    )
    valid_corr = normcorr(truth[valid], sample(gray, context[valid]))
    require(
        quality > 0.55 and valid_corr >= cfg["min_validation_corr"],
        f"Weak support {i}: {quality:.3f}, {valid_corr:.3f}",
    )
    donor = sample(s, source, cv.INTER_CUBIC).astype("f")
    diff = s[yy[ok], xx[ok]].astype("f") - sample(s, context[ok])
    correction = np.clip(np.median(diff, axis=0), -16, 16)
    val = np.clip(np.rint(donor + correction), 0, 255).astype("uint8")
    return (
        ry,
        rx,
        val,
        dict(
            repeat=n,
            offset=delta.tolist(),
            fit=quality,
            held=valid_corr,
            correction=correction.tolist(),
            samples=int(valid.sum()),
            pixels=len(ry),
        ),
    )


def render(s, r, registration):
    M = np.array(registration["transform"])
    W, H = registration["width"], registration["height"]
    dist = cv.distanceTransform(np.uint8(~r), cv.DIST_L2, 5)
    step, info = period(s, r, M, W, H, dist)
    info.update(period=step, units=[])
    gray = cv.cvtColor(s, cv.COLOR_BGR2GRAY)
    n, lab, stats, _ = cv.connectedComponentsWithStats(np.uint8(r))
    result = s.copy()
    spill = np.zeros_like(r)
    for i in range(1, n):
        y, x, values, meta = repair(s, dist, M, W, H, step, lab, i, gray, stats[i])
        result[y, x] = values
        spill[y, x] = mapped(x, y, M)[:, 1] > H
        info["units"].append(meta)
    return result, info, spill
