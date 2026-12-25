"""Estimate a front panel coordinate system and mirror/repeat a visible inlay cell."""

import numpy as np, cv2 as cv
from .layout import sample, CFG

FRAME = np.float32([[0, 0], [559, 0], [559, 174], [0, 174]])


def rectify(photo, known, quad):
    H = cv.getPerspectiveTransform(np.float32(quad), FRAME)
    raw = photo.copy()
    raw[~known] = 127
    wall = cv.warpPerspective(raw, H, (560, 175))
    ok = cv.warpPerspective(known.astype("f"), H, (560, 175)) > 0.99999
    return wall, ok, H


def detect(wall, ok):
    gray = cv.cvtColor(wall, cv.COLOR_BGR2GRAY).astype("f")
    lines = cv.createLineSegmentDetector(0).detect(np.uint8(gray))[0]
    if lines is None:
        return None
    rail = []
    uprights = []
    for x, y, u, v in lines.reshape(-1, 4):
        if not ok[round((y + v) / 2), round((x + u) / 2)]:
            continue
        if (
            abs(x - u) > 285
            and 130 < (y + v) / 2 < 166
            and abs(v - y) < 0.04 * abs(u - x)
        ):
            rail.append(
                (abs(x - u), min(x, u), max(x, u), (y + v) / 2, (y - v) / (x - u))
            )
        if (
            min(x, u) > 40
            and max(x, u) < 136
            and abs(v - y) > 50
            and abs(x - u) < 0.35 * abs(v - y)
            and min(y, v) > 48
        ):
            uprights.append(
                (
                    (x - u) / (y - v),
                    min(y, v),
                    max(y, v),
                    x + (115 - y) * (x - u) / (y - v),
                )
            )
    if not rail or len(uprights) < 2:
        return None
    run, L, U, level, tilt = max(rail)
    shear, top, bot, _ = np.median(uprights, axis=0)
    # Anchor the outer pair of keylines from the visible corner of the panel.
    left = min(row[3] for row in uprights)
    right = U - shear * (level - 115) + 4
    if not 345 < right - left < 470:
        return None
    # Match the outer pale keylines at the visible foot of the frame.
    axes = []
    for y in range(int(level) - 25, int(level) - 5):
        row = ok[y] & (gray[y] > 170)
        lo = np.where(row & (np.abs(np.arange(560) - left - shear * (y - 115)) < 13))[0]
        hi = np.where(row & (np.abs(np.arange(560) - right - shear * (y - 115)) < 13))[
            0
        ]
        if len(lo) > 1 and len(hi) > 1:
            axes.append(float(lo.mean() + hi.mean() - left - 2 * shear * (y - 115)))
    if len(axes) > 5 and abs(np.median(axes) - right) < 13:
        right = float(np.median(axes))
    xlo = int(left + 24)

    def strong(lo, hi, x0, x1):
        g = gray[:, x0:x1]
        v = ok[:, x0:x1]
        scores = np.where(v[:-2] & v[2:], g[2:] - g[:-2], 0).mean(1)
        j = lo + np.argmax(scores[lo:hi])
        return (int(j + 1), float(scores[j]))

    start, edge = strong(max(45, int(top) - 14), int(top) + 2, xlo, xlo + 31)
    if edge < 37:
        return None
    cap = max(r[3] for r in rail) + 1
    mid = (start + cap) / 2
    border = max(u[3] for u in uprights) - left - 2
    if not 12 < border < 48 or not 0.36 < (cap - start) / 175 < 0.7:
        return None
    # The upper row of inlays repeats at a shorter pitch. Measure on the exposed end.
    dot, strong_edge = strong(9, 39, int(left - 6), int(left + 12))
    if strong_edge < 35:
        return None
    lo = int(left - 20)
    shadow = np.mean(gray[dot + 5 : dot + 10], 0)
    good = ok[dot + 5 : dot + 10].all(0)
    profile = gray[dot + 2 : dot + 5].mean(0)
    t = np.where(
        (profile > 135) & good & (np.arange(560) >= lo) & (np.arange(560) < left + 25)
    )[0]
    if not len(t):
        return None
    onset = int(t[0])
    peaks = [
        i
        for i in range(onset + 3, min(180, onset + 105))
        if good[i] and shadow[i] < 112 and shadow[i] == min(shadow[i - 4 : i + 5])
    ]
    if len(peaks) < 2:
        return None
    pitch = float(np.median(np.diff(peaks)))
    if not 9 <= pitch <= 28:
        return None
    return dict(
        left=float(left),
        right=float(right),
        shear=float(shear),
        tilt=float(tilt),
        top=start,
        mid=float(mid),
        bottom=float(cap),
        border=float(border),
        dot=dot,
        pitch=pitch,
        onset=onset,
    )


def synth(wall, ok, params):
    p = params
    L, U, mid, border = [p[k] for k in ("left", "right", "mid", "border")]
    k = p["shear"]
    tilt = p["tilt"]
    y, x = np.indices(ok.shape, dtype="f")
    left = L + k * (y - 115)
    d = x - left
    w = U - L
    orient = (x - L) / w
    Y = y - tilt * (x - L)

    # Work in the observed panel's own axes; compare candidate pitches on the visible half-row.
    def at(im, t, h):
        xx = L + t + k * (h - 115)
        return sample(
            im, np.stack(np.broadcast_arrays(xx, h + tilt * (xx - L)), axis=-1)
        )

    candidates = []
    g = cv.cvtColor(wall, cv.COLOR_BGR2GRAY).astype("f")
    lo = L + border
    span = w - 2 * border
    for n in range(2, 7):
        interval = span / n
        yy, xx = np.mgrid[
            int(mid) + 1 : int(p["bottom"]) - 10, 3 : int(interval * 0.45)
        ]
        for shift in np.arange(-interval * 0.06, interval * 0.06, 0.5):
            center = border + interval * 0.5 + shift
            valid = (at(ok.astype("f"), center - xx, yy) > 0.99999) & (
                at(ok.astype("f"), center + xx, yy) > 0.99999
            )
            a = at(g, center - xx, yy)[valid]
            b = at(g, center + xx, yy)[valid]
            if len(a) < 230 or min(a.std(), b.std()) < 16:
                continue
            score = float(np.corrcoef(a, b)[0, 1])
            candidates.append([score, n, float(shift)])
    if not candidates or max(candidates)[0] < CFG["min_reflection"]:
        return None
    score, n, shift = max(candidates)
    p.update(repeats=n, reflection_score=score, shift=shift)
    # Mirror from the closest visible half of a lozenge. Use a single original sample per point.
    half = span / n / 2
    dx = np.minimum(d, w - d)
    phase = half - abs((dx - border) % (2 * half) - half)
    t = np.where(dx < border, dx, border + 6 + phase * (half + shift - 6) / half)
    h = np.where((Y >= p["top"] + 10) & (Y < mid), 2 * mid - Y, Y)
    inner = (Y >= p["top"] - 3) & (Y < p["bottom"] + 4)
    t = np.where(inner, t, dx)
    t = np.where(
        inner & (dx >= border) & ((Y < p["top"] + 10) | (Y >= p["bottom"] - 10)),
        border + 9 + phase % 18,
        t,
    )
    # Repeating dots on a short rail, followed by the plain veneer above the frame.
    dot = p["dot"]
    on = p["onset"]
    pitch = p["pitch"]
    upper = Y < p["top"] - 3
    xedge = np.minimum(x, 2 * (L + w * 0.5 + k * (y - 115)) - x)
    xd = np.where(xedge > on + pitch, on + 6 + (xedge - on - 6) % pitch, xedge)
    tx = xd - L - k * (Y - 115)
    t = np.where(upper, tx, t)
    qx = L + t + k * (h - 115)
    qx = np.where(upper & (xedge < on), np.clip(xedge, 1, on), qx)
    qy = np.clip(h + tilt * (qx - L), 1, 173)
    q = np.float32(np.stack([qx, qy], -1))
    valid = sample(np.float32(ok), q) > 0.99999
    donor = sample(wall, q)
    # Reflect isolated clipped points across the vertical axis of the visible fragment.
    mx = 2 * (L + w * 0.5 + k * (y - 115)) - x
    for alt in (
        np.stack([mx, y + tilt * (mx - x)], -1),
        np.stack([qx, 2 * mid - qy], -1),
    ):
        take = ~valid & (sample(np.float32(ok), alt) > 0.99999)
        donor[take] = sample(wall, alt)[take]
        valid |= take
    donor[ok] = wall[ok]
    valid |= ok
    p["support"] = float(valid.mean())
    return donor, valid
