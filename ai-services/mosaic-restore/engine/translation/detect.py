"""Find the dominant shifts of the visible texture. All coordinates local to the search window."""

from pathlib import Path
import cv2 as cv, numpy as np, json

cfg = json.loads(Path(__file__).with_name("config.json").read_text())


def peaks(g, valid, zone, span):
    # Circular correlation would fabricate matches between opposite edges. Pad to twice the size.
    scale = min(1.0, 520 / max(g.shape))
    gr = cv.resize(g, None, fx=scale, fy=scale, interpolation=cv.INTER_AREA).astype("f")
    good = (
        cv.resize(
            valid.astype("f"), (gr.shape[1], gr.shape[0]), interpolation=cv.INTER_AREA
        )
        > 0.999
    )
    area = cv.resize(
        zone.astype("f"), (gr.shape[1], gr.shape[0]), interpolation=cv.INTER_AREA
    )
    h, w = gr.shape
    yy, xx = np.indices((h, w))
    dist = cv.distanceTransform(np.uint8(area < 0.5), cv.DIST_L2, 5)
    size = span * scale
    weight = np.exp(-((dist / (0.45 * size)) ** 2)).astype("f") * cv.erode(
        good.astype("f"), np.ones((5, 5), "uint8")
    )
    signal = cv.GaussianBlur(gr, (0, 0), 0.7) - cv.GaussianBlur(
        gr, (0, 0), max(3.0, 0.03 * size)
    )

    def fft(a):
        return cv.dft(
            cv.copyMakeBorder(a, 0, h, 0, w, cv.BORDER_CONSTANT),
            flags=cv.DFT_COMPLEX_OUTPUT,
        )

    def corr(a, b):
        return np.roll(
            cv.idft(
                cv.mulSpectrums(a, b, 0, conjB=True),
                flags=cv.DFT_SCALE | cv.DFT_REAL_OUTPUT,
            ),
            (h // 2, w // 2),
            axis=(0, 1),
        )[:h, :w]

    a = fft(weight * signal)
    b = fft(weight)
    power = corr(fft(weight * signal**2), b)
    back = np.roll(power[::-1, ::-1], (int(h % 2 == 0), int(w % 2 == 0)), axis=(0, 1))
    score = corr(a, a) / np.sqrt(np.maximum(1, power * back))
    score[corr(b, b) < 0.19 * (weight**2).sum()] = 0
    xx -= w // 2
    yy -= h // 2
    radius = np.hypot(xx, yy)
    peaks = (
        (score == cv.dilate(score, np.ones((13, 13), "uint8")))
        & (score >= cfg["min_peak"])
        & (radius >= max(12, 0.065 * size))
        & (radius <= 1.05 * size)
        & ((yy > 0) | ((yy == 0) & (xx > 0)))
    )
    y, x = np.where(peaks)
    return [
        (float(score[j, i]), np.array([xx[j, i], yy[j, i]]) / scale)
        for j, i in sorted(zip(y, x), key=lambda p: -score[p])[:24]
    ]


def window(photo, mask, zone):
    x, y, w, h = cv.boundingRect(np.uint8(zone))
    s = max(w, h)
    ext = min(970, int(0.94 * s + 32))
    roi = np.s_[max(0, y - ext) : y + h + ext, max(0, x - ext) : x + w + ext]
    g = cv.cvtColor(photo[roi], cv.COLOR_BGR2GRAY)
    g[mask[roi]] = 127
    return roi, g, ~mask[roi], zone[roi], s


def families(ps, zone):
    ys, xs = np.where(zone)
    for score, shift in ps:
        period = np.linalg.norm(shift)
        if score < cfg["min_primary"] or period < cfg["min_shift"]:
            continue
        axis = shift / period
        extent = np.ptp(xs * axis[0] + ys * axis[1])
        if extent < period * 0.55:
            continue
        count = max(1, int(np.ceil(0.56 * extent / period)))
        if count > cfg["max_steps"]:
            continue
        harmonics = [
            (s, v)
            for s, v in ps
            if min(np.linalg.norm(v - 2 * shift), np.linalg.norm(v + 2 * shift))
            < max(4, period * 0.06)
        ]
        if harmonics:
            yield shift, score, harmonics[0][0], count
