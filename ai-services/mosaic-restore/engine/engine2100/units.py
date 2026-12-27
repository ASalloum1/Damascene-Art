"""Measure repeated framed motifs in perspective corrected wall coordinates."""

import numpy as np
import cv2 as cv
from engine200.geometry import require

H = 240


def rectify(s, m, q):
    a, b, c, d = np.float32(q)
    W = round(
        H
        * (np.linalg.norm(b - a) + np.linalg.norm(c - d))
        / (np.linalg.norm(a - d) + np.linalg.norm(b - c))
    )
    require(70 <= W <= 1600, "Extreme wall aspect")
    M = cv.getPerspectiveTransform(
        np.float32(q), np.float32([[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]])
    )
    return (
        cv.warpPerspective(s, M, (W, H)),
        cv.warpPerspective(np.float32(m), M, (W, H)) > 0.001,
        np.linalg.inv(M),
    )


def band(img, mask, near=None):
    """Match the pair of continuous horizontal edges around a gap."""
    y, x = np.where(mask)
    gray = cv.cvtColor(img, 6).astype("f")
    ok = cv.erode(np.uint8(~mask), np.ones((7, 7), np.uint8))
    grad = cv.Sobel(gray, cv.CV_32F, 0, 1)
    strengths = np.sum(np.clip(grad, -200, 200) * ok, axis=1) / np.maximum(1, ok.sum(1))
    choices = []
    center = np.median(y) if near is None else np.mean(near)
    for sign in [1, -1]:
        a = sign * strengths
        for top in np.where((a > 70) & (np.arange(H) < center))[0]:
            for bot in np.where((a < -70) & (np.arange(H) > center))[0]:
                if not H * 0.20 < bot - top < H * 0.80:
                    continue
                if near is None:
                    error = abs(top - y.min()) + abs(bot - y.max())
                    if error > H * 0.33:
                        continue
                else:
                    error = abs(top - near[0]) + abs(bot - near[1])
                    if error > H * 0.14:
                        continue
                score = a[top] - a[bot] - 2 * error
                choices.append((score, int(top), int(bot)))
    require(choices, "No matching rails")
    return max(choices)[1:]


def bars(img, loss, span):
    """Follow thin reddish wooden dividers, allowing for residual perspective."""
    top, bottom = span
    depth = bottom - top
    _, g, r = cv.split(img.astype("f"))
    strong = (r - g) / (r + g + 1) > 0.19
    runs = []
    for y in range(top + 4, bottom - 3):
        for a, b in np.flatnonzero(np.diff(np.r_[0, strong[y], 0].astype(int))).reshape(
            -1, 2
        ):
            if (
                a < 2
                or b >= img.shape[1] - 2
                or not 0.038 * depth <= b - a <= 0.21 * depth
            ):
                continue
            if loss[y, a - 2 : b + 2].any():
                continue
            runs.append((y, (a + b - 1) * 0.5, b - a))
    if not runs:
        return []
    yy, xx, ww = np.array(runs).T
    out = []
    while len(xx) >= 5 and len(out) < 24:
        # Vote for a divider line with nearly constant width and at most modest tilt.
        best = None
        for slope in np.linspace(-0.15, 0.15, 13):
            pos = xx - slope * (yy - top)
            hist = np.bincount(np.maximum(0, np.rint(pos).astype(int)))
            vote = np.convolve(hist, [1, 1, 1, 1, 1], "same")
            x = vote.argmax()
            use = abs(pos - x) < 2.51
            score = use.sum() - 0.2 * abs(slope)
            if best is None or score > best[0]:
                best = score, use
        n, use = best
        if n < max(4, 0.045 * depth):
            break
        Y = yy[use] - top
        slope = np.polyfit(Y, xx[use], 1)[0] if np.ptp(Y) > 0.35 * depth else 0
        slope = np.clip(slope, -0.16, 0.16)
        x = np.median(xx[use] - slope * Y)
        width = np.median(ww[use])
        if (
            np.ptp(Y) > 0.43 * depth
            or np.min(Y) < depth * 0.15
            or np.max(Y) > depth * 0.85
        ):
            out.append((x, x + slope * depth, width, int(use.sum())))
        keep = abs(xx - x - slope * (yy - top)) > max(4, 0.6 * width)
        if keep.all():
            break
        xx, yy, ww = xx[keep], yy[keep], ww[keep]
    return sorted(out)[:24]


def frames(img, loss, span, T):
    dividers = bars(img, loss, span)
    top, bottom = span
    for i, (l, u, wl, n) in enumerate(dividers):
        for r, v, wr, k in dividers[i + 1 :]:
            w = (r + v - l - u) / 2
            if not loss.any() and min(n, k) < 0.42 * (bottom - top):
                continue
            if (
                not 0.77 * (bottom - top) < w < 3.35 * (bottom - top)
                or abs((r - l) - (v - u)) > 0.13 * w
            ):
                continue
            if min(wl, wr) < 0.42 * max(wl, wr):
                continue
            if any(
                l + wl < a < r - wr and count > 0.58 * (bottom - top)
                for a, b, c, count in dividers
            ):
                continue
            q = np.float32([[l, top], [r, top], [v, bottom], [u, bottom]])
            if loss.any():
                y, x = np.where(loss)
                if (
                    abs(x.mean() - (l + u + r + v) / 4) > 0.25 * w
                    or np.ptp(x) > 1.65 * w
                ):
                    continue
            yield cv.perspectiveTransform(q[None], T)[0], min(n, k) / (bottom - top - 7)
