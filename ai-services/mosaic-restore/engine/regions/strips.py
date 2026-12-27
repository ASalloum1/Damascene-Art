"""Measure repeated inlay strips and the rails that bracket them in rectified coordinates."""

from .geometry import *
from scipy.ndimage import gaussian_filter1d
from scipy.fft import rfft, irfft, next_fast_len


def track(g, v, y):
    # Subpixel peak of a signed horizontal edge across overlapping vertical profiles.
    w = g.shape[1]
    r = max(4, round(w * 0.005))
    d = cv.Sobel(cv.GaussianBlur(np.float32(g), (0, 0), 1.2), -1, 0, 1, scale=0.125)
    if y < r or y + r >= len(g):
        return
    sg = np.sign(d[y, v[y]].mean()) if v[y].any() else 0
    sl = slice(y - r, y + r + 1)
    prof = cv.blur(d[sl] * np.float32(v[sl]) * sg, (max(9, round(w * 0.019)), 1))
    u = np.arange(w)
    id = np.argmax(prof - abs(np.arange(-r, r + 1))[:, None] * 1.3, axis=0)
    z = prof[id, u]
    ok = (z > 13) & (id > 0) & (id < 2 * r) & v[y]
    if ok.sum() < w * 0.30:
        return
    t = id.clip(1, 2 * r - 1)
    a, b, c = [prof[t + i, u] for i in (-1, 0, 1)]
    offset = np.clip(0.5 * (a - c) / np.minimum(-0.001, a + c - 2 * b), -0.5, 0.5)
    dy = id + offset - r
    for _ in range(3):
        if ok.sum() < w * 0.25:
            return
        f = np.polyfit(u[ok] / w, dy[ok], 2)
        pred = np.polyval(f, u / w)
        ok &= abs(dy - pred) < 2.5
    if np.ptp(pred) > r * 2 or ok.sum() < 0.27 * w:
        return
    # Local deviations at observed columns are real (lens and hand inlay).
    # Smooth the residual along the line and bridge the missing columns.
    anchors = np.flatnonzero(ok)
    resid = gaussian_filter1d(np.interp(u, anchors, dy[ok] - pred[ok]), 5)
    return (pred + resid).astype("f"), ok


def pitch(g, seen):
    h, w = g.shape
    # Row-centred autocorrelation excludes the long lines and every masked sample.
    x = cv.GaussianBlur(np.float32(g), (0, 0), max(0.8, h * 0.036))
    x -= cv.GaussianBlur(x, (0, 0), max(4, h * 0.19))
    x *= seen
    N = next_fast_len(w * 2)
    F = lambda a: rfft(np.float32(a), n=N, axis=1)

    def corr(a, b):
        return irfft((a.conj() * b).sum(0), n=N)[:w]

    z = F(x)
    s = F(seen)
    e = F(x * x)
    n = corr(s, s)
    den = np.sqrt(np.maximum(1, corr(e, s) * corr(s, e)))
    coef = corr(z, z) / den
    coef[n < 0.24 * seen.size] = 0
    lo = max(13, round(h * 0.45))
    hi = min(w // 5, round(h * 6.2))
    choices = find_peaks(coef[:hi], height=0.29, prominence=0.15, distance=7)[0]
    choices = choices[choices >= lo]
    if len(choices) == 0 or x[seen].std() < 14:
        return
    i = max(choices, key=lambda j: coef[j] + 0.40 * coef[2 * j] - 0.00016 * j)
    radius = max(3, round(i * 0.11))
    j = 2 * i - radius + int(np.argmax(coef[2 * i - radius : 2 * i + radius + 1]))
    if coef[i] < 0.33 or coef[j] < 0.15:
        return

    def sub(i):
        return i + np.clip(
            0.5
            * (coef[i - 1] - coef[i + 1])
            / min(-0.00001, coef[i - 1] + coef[i + 1] - 2 * coef[i]),
            -0.5,
            0.5,
        )

    return float((sub(i) + sub(j) * 0.5) * 0.5), float(coef[i]), float(coef[j])


def scan(g, v, h, p, z, c):
    strong = p[(c[p] > 0.47) & (z[p] > 9)]
    w = g.shape[1]
    marks = {}
    for i in strong:
        if h[max(0, i - 24) : i + 25].any():
            a = track(g, v, i)
            if a is not None:
                marks[int(i)] = a
    rows = list(marks)
    for i, j in zip(rows, rows[1:]):
        if (
            not max(13, 0.012 * w) < j - i < min(0.215 * len(g), 0.115 * w)
            or not h[i:j].any()
        ):
            continue
        xx = np.nonzero(h[i:j])[1]
        left = xx.min()
        right = xx.max()
        if left < w * 0.055 or right > w * 0.945:
            continue
        if not all(
            ok[:left].sum() > w * 0.038 and ok[right:].sum() > w * 0.038
            for _, ok in [marks[i], marks[j]]
        ):
            continue
        yy, xx = np.mgrid[i:j, :w].astype("f")
        alpha = (yy - i) / (j - i)
        Y = yy + (1 - alpha) * marks[i][0] + alpha * marks[j][0]
        warp = lambda a: cv.remap(a, xx, Y, cv.INTER_LINEAR)
        a = warp(g)
        known = warp(np.float32(v)) > 0.9999
        # Ignore the edges of the stripe itself when measuring pitch.
        cut = max(2, round((j - i) * 0.08))
        known[:cut] = False
        known[-cut:] = False
        known[:, : round(0.05 * w)] = False
        known[:, round(0.95 * w) :] = False
        res = pitch(a, known)
        if res is None:
            continue
        yield i, j, res, marks, (int(left), int(right))
