"""Estimate local bilateral symmetry from visible ornament, excluding the gap and its rim."""

import numpy as np, cv2 as cv
from scipy.fft import rfft, irfft, next_fast_len
from scipy.ndimage import gaussian_filter1d
from .weave import filtered, metric


def model(g, seen, hole):
    h, w = g.shape
    safe = (cv.distanceTransform(np.uint8(~hole), cv.DIST_L2, 5) > 14) & seen
    f = filtered(g)
    f = np.clip(f, -65, 65) * safe
    f = cv.GaussianBlur(f, (0, 0), 2)
    n = next_fast_len(w * 2)
    F = lambda x: rfft(np.float32(x), n=n, axis=1)
    dot = lambda a, b: irfft(a * b, n=n, axis=1)
    # Convolution of each row with itself scores x and A(y)-x for every possible A.
    lo, hi = int(0.77 * w), int(1.23 * w)
    r = F(f)
    num = dot(r, r)[:, lo:hi]
    den = dot(F(f * f), F(safe))[:, lo:hi]
    sigma = max(5, h * 0.019)
    blur = lambda x: gaussian_filter1d(x, sigma, axis=0)
    weight = blur(den)
    corr = blur(num) / np.maximum(weight, w * 45)
    # Fit a low-curvature axis over contiguous track segments, ignoring outlier bands.
    sample = np.arange(0, h, round(sigma))
    grid = np.arange(lo, hi, 2)
    score = corr[sample, ::2].clip(-0.2, 0.9)
    distance = abs(grid[:, None] - grid[None, :]) / sigma
    transition = 0.30 * distance**2 + 0.10 * distance
    path = []
    value = score[0].copy()
    for evidence in score[1:]:
        prev = value[:, None] - transition
        path.append(prev.argmax(0))
        value = evidence + prev.max(0)
    ids = [int(value.argmax())]
    for back in path[::-1]:
        ids.append(int(back[ids[-1]]))
    ids = np.array(ids[::-1])
    shift = gaussian_filter1d(np.interp(np.arange(h), sample, grid[ids]), sigma * 0.65)
    quality = score[np.arange(len(ids)), ids]
    return shift, np.interp(np.arange(h), sample, quality), float(quality.mean())


def mirrored(photo, mask, field, A, g, v, hole, start, end):
    from .weave import local_map

    shape = g.shape
    h, w = shape
    T = np.linalg.inv(A)
    seen = cv.warpPerspective(np.float32(field), A, shape[::-1]) > 0.9999
    yy, xx = np.indices(shape, dtype="f")
    inside = seen & (yy >= start) & (yy < end)
    oy, ox = np.where(inside & hole)
    if len(oy) < 1000:
        return
    valid = v & inside
    shift, q, confidence = model(g, seen & v, hole)
    if confidence < 0.32:
        return
    if np.ptp(shift[oy]) > 0.095 * w:
        return
    safe = cv.erode(np.uint8(field & ~mask), np.ones((7, 7), np.uint8), borderValue=0)
    gray = cv.cvtColor(photo, cv.COLOR_BGR2GRAY)
    gray[mask] = 127
    hold = cv.distanceTransform(np.uint8(~hole), cv.DIST_L2, 5)
    info = []
    best = None
    for smooth in (0.0, 0.11):
        line = gaussian_filter1d(shift, h * smooth) if smooth else shift
        if np.max(abs(np.gradient(line))) > 0.54:
            continue
        uv = np.dstack([line[:, None] - xx, yy]).astype("f")
        donor = cv.perspectiveTransform(uv, T)
        known = cv.remap(np.float32(safe), donor, None, cv.INTER_LINEAR) > 0.99999
        d = cv.remap(gray, donor, None, cv.INTER_CUBIC)
        fit = local_map(g, d, valid, known, hole)
        if fit is None:
            continue
        flow, n = fit
        moved = flow + np.dstack([xx, yy])
        moved[:, :, 0] = np.interp(moved[:, :, 1], np.arange(h), line) - moved[:, :, 0]
        src = cv.perspectiveTransform(moved, T)
        donor_ok = cv.remap(np.float32(safe), src, None, cv.INTER_LINEAR) > 0.99999
        d2 = cv.remap(gray, src, None, cv.INTER_CUBIC)
        rim = (hold >= 5) & (hold <= 9) & valid & donor_ok & known
        if rim.sum() < 200:
            continue
        score = metric(g, d2, rim)
        initial = metric(g, d, rim)
        sites = hole & inside & donor_ok
        coverage = sites.sum() / len(oy)
        use = score >= initial + 0.012
        if not use:
            score = initial
            sites = hole & inside & known
        diag = dict(
            visible_axis=confidence,
            anchors=n,
            prior_ncc=initial,
            refined_ncc=score,
            corrected=bool(use),
            smoothing=smooth,
            holdout=int(rim.sum()),
            coverage=float(coverage),
        )
        info.append(diag)
        if coverage < 0.48 or score < 0.35:
            continue
        if best is None or score > best[0]:
            best = score, line, flow if use else np.zeros_like(flow), diag
    if not best:
        return None, info
    score, line, flow, diag = best
    y, x = np.where(mask & field)
    uv = cv.perspectiveTransform(np.float32(np.c_[x, y])[:, None], A)[:, 0]

    def gather(a, xy, flag=cv.INTER_LINEAR):
        return np.concatenate(
            [
                cv.remap(a, t[:, None], None, flag)[:, 0]
                for t in np.array_split(np.float32(xy), len(xy) // 16000 + 1)
            ]
        )

    q = uv + gather(flow, uv)
    q[:, 0] = np.interp(q[:, 1], np.arange(h), line) - q[:, 0]
    src = cv.perspectiveTransform(q[:, None], T)[:, 0]
    ok = (
        (gather(np.float32(safe), src) > 0.99999)
        & (gather(np.float32(inside), uv) > 0.999)
        & (gather(np.float32(inside), q) > 0.999)
    )
    src = src[ok]
    pos = y[ok], x[ok]
    if not len(src):
        return None, info
    data = gather(photo, src, cv.INTER_CUBIC)
    return (pos, data, src, diag), info
