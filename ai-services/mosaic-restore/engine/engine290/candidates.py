"""Fit sector geometry on visible wood. Propose alternatives without reading a reference."""

from pathlib import Path
import cv2 as cv
import numpy as np
from scipy.optimize import differential_evolution
from scipy.signal import find_peaks
import json

CFG = json.loads(Path(__file__).with_name("config.json").read_text())
D = CFG["working_half_size"]
R = CFG["plane_radius"]
STEP = np.pi / 4


def radial(x, y, phase=0):
    k = np.rint((np.arctan2(y, x) - phase) / STEP)
    t = k * STEP + phase
    return x * np.cos(t) + y * np.sin(t), y * np.cos(t) - x * np.sin(t)


def cap_fit(img, known):
    # The inward points of the eight gold pieces constrain centre, scale and orientation.
    b, g, r = cv.split(img.astype("f"))
    bright = (g > 90) & (r > 125) & (r - b > 50) & (g - b > 24)
    y, x = np.mgrid[-200:201:3, -200:201:3]
    sample = known[D + y, D + x] & (np.hypot(x, y) < 192)
    if sample.sum() < 1700:
        return
    obs = bright[D + y[sample], D + x[sample]].astype(float)
    if obs.mean() < 0.14 or obs.mean() > 0.87:
        return
    X = x[sample]
    Y = y[sample]
    train = (np.arange(len(obs)) % 4) != 0

    def objective(p, idx=train):
        cx, cy, phase, tip, sl = p
        u, v = radial(X[idx] - cx, Y[idx] - cy, phase)
        # Kite sides meet the black wedges near their inner tips.
        signed = np.minimum(
            (u - tip) * sl - np.abs(v), (0.37 * tip + 0.35 * (2 * tip - u)) - np.abs(v)
        )
        active = (u > tip * 0.83) & (u < tip * 1.85)
        pred = np.clip(0.5 + signed / 8, 0, 1)
        if active.sum() < 130:
            return 2.0
        pos = active & (obs[idx] == 1)
        neg = active & ~pos
        if min(pos.sum(), neg.sum()) < 42:
            return 2.0
        return 0.5 * ((1 - pred[pos]).mean() + pred[neg].mean()) + 0.012 * (
            (cx / 9) ** 2 + (cy / 9) ** 2
        )

    res = differential_evolution(
        objective,
        [(-12, 12), (-12, 12), (-STEP / 2, STEP / 2), (48, 112), (0.75, 1.65)],
        seed=CFG["seed"],
        maxiter=26,
        popsize=7,
        tol=0.003,
        polish=False,
    )
    score = 1 - objective(res.x, ~train)
    if score < CFG["min_facet_accuracy"]:
        return
    cx, cy, phase, tip, sl = res.x
    u, v = radial(X - cx, Y - cy, phase)
    points = (u >= tip * 0.89) & (u <= tip * 1.5) & (np.abs(v) < tip * 0.36)
    if (
        len(
            np.unique(
                np.rint(
                    (np.arctan2(Y[points] - cy, X[points] - cx) - phase) / STEP
                ).astype(int)
                % 8
            )
        )
        < 2
    ):
        return
    return dict(cx=cx, cy=cy, phase=phase, radius=tip, slope=sl, held_out=score)


def strip_fit(img, known):
    # Either orientation of the weave is possible. Fit regular paired strokes
    # on separate spokes and reserve the inner ends for the join test.
    gray = cv.cvtColor(img, 6)
    y, x = np.mgrid[-155:156, 265:353]
    best = None
    for phase in np.linspace(-STEP / 2, STEP / 2, 121, endpoint=False):
        a, b = np.cos(phase), np.sin(phase)
        # Estimate phase by pooling the eight signed, transverse profiles.
        t = np.arange(8) * STEP + phase
        c = np.cos(t)[:, None, None]
        s = np.sin(t)[:, None, None]
        xx = x[:, ::7]
        yy = y[:, ::7]
        i = np.rint(D + c * xx - s * yy).astype(int)
        j = np.rint(D + s * xx + c * yy).astype(int)
        ok = known[j, i]
        profile = (gray[j, i] * ok).sum((0, 2)) / np.maximum(1, ok.sum((0, 2)))
        energy = np.mean(
            np.diff(cv.GaussianBlur(profile[:, None], (1, 5), 1).ravel()) ** 2
        )
        if best is None or energy > best[0]:
            best = (energy, phase)
    phase = best[1]
    fits = []
    for k in range(8):
        t = k * STEP + phase
        c = np.cos(t)
        s = np.sin(t)
        i = np.rint(D + c * x - s * y).astype(int)
        j = np.rint(D + s * x + c * y).astype(int)
        ok = known[j, i]
        profile = (gray[j, i] * ok).sum(1) / np.maximum(1, ok.sum(1))
        edges = []
        for sign in (-1, 1):
            p = profile[155 + sign * np.arange(151)]
            peaks = find_peaks(p, prominence=43, distance=14, height=120)[0]
            options = [
                (l, r)
                for l in peaks
                for r in peaks
                if 38 < l < 105
                and 16 <= r - l <= 38
                and r < 140
                and p[l:r].min() < 0.65 * min(p[l], p[r])
            ]
            if not options:
                break
            edges.append(max(options, key=lambda pair: p[pair[0]] + p[pair[1]]))
        if len(edges) == 2 and np.max(np.abs(np.diff(np.array(edges), axis=0))) < 12:
            fits.append([k, *edges[0], *edges[1]])
    if len(fits) < CFG["min_strip_support"]:
        return
    med = np.median(np.array(fits)[:, 1:], axis=0)
    agree = [e for e in fits if np.max(abs(np.array(e[1:]) - med)) < 9]
    if len(agree) < CFG["min_strip_support"]:
        return
    pitch = (med[1] + med[3] - med[0] - med[2]) / 2
    width = (med[1] + med[3]) / 2 + pitch * 0.26
    return dict(phase=phase, radius=width, pitch=pitch, spokes=agree)
