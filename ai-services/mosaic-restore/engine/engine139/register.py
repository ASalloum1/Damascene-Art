"""Find shifts on an outer training collar. Validation uses a separate inner collar."""

import cv2 as cv, numpy as np


def alignments(img, mask, field, target, H, side, hypotheses):
    w, h = (520, 168) if side else (460, 460)
    M = np.diag([w - 1, h - 1, 1]) @ H

    def warp(a, m=M):
        return cv.warpPerspective(a, m, (w, h))

    gray = warp(cv.cvtColor(img, cv.COLOR_BGR2GRAY)).astype("f")
    valid = warp(np.float32(field & ~mask)) > 0.999
    ok = cv.erode(np.uint8(valid), np.ones((7, 7), "uint8"), borderValue=0) > 0
    loss = warp(np.float32(target)) > 0.05
    # Hold the immediate band around the loss out of all shift fitting.
    dist = cv.distanceTransform(np.uint8(~loss), cv.DIST_L2, 5)
    train = (dist >= 12) & (dist <= 65) & ok
    if train.sum() < 150:
        return
    g = cv.GaussianBlur(gray, (0, 0), 0.9) - cv.GaussianBlur(gray, (0, 0), 3.7)
    if side:
        # Rail positions along the height contain more evidence than wood grain.
        g += cv.Sobel(cv.GaussianBlur(gray, (0, 0), 1), cv.CV_32F, 0, 1) * 0.2
    x, y, a, b = cv.boundingRect(np.uint8(train))
    dst = np.s_[y : y + b, x : x + a]
    train = np.float32(train[dst])
    ref = g[dst] * train
    total = (ref * ref).sum()
    if total < 1000:
        return
    choices = list(hypotheses(side))
    if side:
        choices.append(("slide", np.eye(3)))
    for name, R in choices:
        wide = name == "slide"
        dx, dy = (int(0.62 * w), 9) if wide else ((18, 9) if side else (22, 22))
        D = np.diag([w - 1, h - 1, 1])
        A = D @ R @ np.linalg.inv(D)

        def search(arr):
            return cv.warpPerspective(
                arr,
                np.float64([[1, 0, dx - x], [0, 1, dy - y], [0, 0, 1]]) @ A,
                (a + 2 * dx, b + 2 * dy),
            )

        obs = search(g * ok)
        src = search(np.float32(ok))

        def corr(v, t):
            return cv.matchTemplate(v, t, cv.TM_CCORR)

        den = corr(src, ref * ref)
        score = corr(obs, ref) / np.sqrt(np.maximum(1, corr(obs * obs, train) * den))
        coverage = corr(src, train) / train.sum()
        score -= 0.14 * (1 - coverage)
        score[(den < total * 0.22) | (coverage < 0.28)] = -1
        if wide:
            minshift = max(0.06 * w, cv.boundingRect(np.uint8(loss))[2] * 0.94)
            score[:, np.abs(np.arange(2 * dx + 1) - dx) < minshift] = -1
        iy, ix = np.unravel_index(score.argmax(), score.shape)
        if score[iy, ix] < 0.12:
            continue
        L = np.eye(3)
        L[:2, 2] = [(dx - ix) / (w - 1), (dy - iy) / (h - 1)]
        yield name, L @ R, float(score[iy, ix])
