"""Measure four physical arms, shadow gaps and continuity of opposite dark rims."""

from .crossings import detect, frame, direction
import cv2 as cv
import numpy as np
from scipy.optimize import least_squares
from scipy.special import expit


def shape_params(n, pitch, delta):
    angles = n["angles"] + delta[2:4]
    widths = n["widths"] + delta[4:6] * pitch
    return n["p"] + pitch * delta[:2], angles, widths


def fit(n, g, pitch):
    # Fit the low frequency union of the two bands on their arms only.
    r = round(2.94 * pitch)
    x, y = np.int32(n["p"])
    yy, xx = np.mgrid[-r : r + 1 : 2, -r : r + 1 : 2]
    outside = (xx**2 + yy**2 < r * r) & (xx**2 + yy**2 > (1.38 * pitch) ** 2)
    xy = np.c_[xx[outside], yy[outside]] + n["p"]
    target = g[xy[:, 1].astype(int), xy[:, 0].astype(int)]
    lim = np.array([0.56, 0.56, 10.0, 10.0, 0.32, 0.32])

    def error(t):
        center, ang, w = shape_params(n, pitch, t)
        norm = frame(ang)
        dist = np.abs((xy - center) @ norm.T)
        pred = expit((w / 2 - dist) / (0.094 * pitch)).max(1)
        return np.r_[pred - target, t / lim * 0.5]

    sol = least_squares(
        error,
        np.zeros(6),
        bounds=(-lim, lim),
        loss="soft_l1",
        f_scale=0.28,
        max_nfev=12,
    )
    p, a, w = shape_params(n, pitch, sol.x)
    return dict(n, p=p, angles=a, widths=w, loss=float(np.mean(abs(error(sol.x)))))


def sample(im, points):
    return cv.remap(np.float32(im), np.float32(points), None, cv.INTER_LINEAR)


def measure(n, gray, pitch):
    p = n["p"]
    a = n["angles"]
    w = n["widths"]
    vote = []
    support = []
    for i in [0, 1]:
        j = 1 - i
        t = np.linspace(-2.78, 2.78, 73)
        u = np.linspace(-0.9, 0.9, 53)
        q = (
            p
            + direction(a[i]) * t[:, None, None] * pitch
            + direction(a[i] + 90) * u[None, :, None] * w[i]
        )
        other = (q - p) @ direction(a[j] + 90)
        z = sample(gray, q)
        # Compare inner black rails, luminous gap and the next strip on either side.
        v = []
        for sign in (-1, 1):
            sub = (abs(other) < 0.46 * w[j]) & (u[None, :] * sign > 0.16)

            def val(l, h):
                sel = sub & (abs(u)[None, :] >= l) & (abs(u)[None, :] <= h)
                return float(z[sel].mean()) if sel.any() else 0

            v.append([val(0.215, 0.38), val(0.50, 0.66), val(0.72, 0.875)])
        prof = np.mean(v, 0)
        # A visible edge has both a dark shoulder and a separation from the interrupted strip.
        vote.append(float((prof[1] - 0.64 * prof[0] - 0.36 * prof[2]) / 180.0))
        for sign in (-1, 1):
            m = (sign * t > 1.55) & (sign * t < 2.8)
            barb = z[m][:, (abs(u) > 0.21) & (abs(u) < 0.39)]
            edge = z[m][:, abs(u) > 0.71]
            support.append(float((np.median(edge) - np.median(barb)) / 180))
    return dict(
        n,
        evidence=vote,
        arms=support,
        top=int(np.argmax(vote)),
        margin=float(abs(vote[1] - vote[0])),
    )


def nodes(gray, info):
    pitch = info["pitch"]
    dark = np.clip((184 - np.float32(gray)) / 155, 0, 1)
    k = 2 * round(0.38 * pitch) + 1
    filled = cv.morphologyEx(
        dark, cv.MORPH_CLOSE, cv.getStructuringElement(cv.MORPH_ELLIPSE, (k, k))
    )
    signal = cv.GaussianBlur(0.73 * filled + 0.27 * dark, (0, 0), pitch * 0.09)
    ans = []
    for n in detect(gray, info):
        if n["score"] < 0.69:
            continue
        if min(*n["p"], *(np.array(gray.shape[::-1]) - n["p"])) < 3.12 * pitch:
            continue
        node = measure(fit(n, signal, pitch), gray, pitch)
        ans.append(node)
    return ans


def analyze_track(n, index, gray, pitch):
    """Align the top surface by the dark shoulders and frequency of its bright inlays."""
    a = n["angles"][index]
    p = n["p"]
    w = n["widths"][index]
    rot, shift = np.mgrid[-6:6.1:2, -0.18:0.181:0.045]
    rot, shift = rot.ravel(), shift.ravel()
    t = np.linspace(-2.51, 2.51, 87)
    lateral = np.array(
        [-0.64, -0.52, -0.4, -0.31, -0.23, -0.08, 0, 0.08, 0.23, 0.31, 0.4, 0.52, 0.64]
    )
    ang = np.deg2rad(a + rot)
    tan = np.c_[np.cos(ang), np.sin(ang)]
    norm = np.c_[-np.sin(ang), np.cos(ang)]
    positions = (
        p
        + tan[:, None, None] * pitch * t[None, :, None, None]
        + norm[:, None, None]
        * w
        * (shift[:, None, None, None] + lateral[None, None, :, None])
    )
    v = (
        sample(gray, positions.reshape(-1, len(lateral), 2)).reshape(
            len(ang), len(t), -1
        )
        / 255.0
    )
    rails = v[:, :, [2, 3, 4, 8, 9, 10]].mean(2)
    middle = v[:, :, 5:8].mean(2)
    line = middle - rails
    freq = np.linspace(0.68, 1.22, 55)
    kernel = np.exp(-2j * np.pi * t[:, None] * freq)
    transform = (line - line.mean(1)[:, None]) @ kernel / len(t)
    main = np.argmax(abs(transform), axis=1)
    response = transform[np.arange(len(main)), main]
    core = abs(t) < 1.12
    penalty = 0.25 * rails[:, core].mean(1) + 0.46 * np.quantile(
        rails[:, core], 0.86, axis=1
    )
    strength = 1.62 * abs(response) + 0.26 * line[:, core].mean(1) - penalty
    idx = int(np.argmax(strength - 0.023 * (rot / 6) ** 2 - 0.03 * (shift / 0.18) ** 2))
    period = pitch / freq[main[idx]]
    return dict(
        angle=float(a + rot[idx]),
        center=p + norm[idx] * w * shift[idx],
        width=float(w),
        pitch=float(period),
        phase=float(-np.angle(response[idx]) * period / (2 * np.pi)),
        strength=float(strength[idx]),
        amplitude=float(abs(response[idx])),
        rail=float(rails[idx, core].mean()),
    )


def evidence(n, g, pitch):
    tracks = [analyze_track(n, i, g, pitch) for i in [0, 1]]
    scores = np.array(n["evidence"]) * 0.45 + np.array([t["strength"] for t in tracks])
    n.update(
        tracks=tracks,
        scores=scores,
        local=int(np.argmax(scores)),
        confidence=float(abs(scores[1] - scores[0])),
    )
