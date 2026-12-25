"""Sample repeating short inlay bars on observed lengths of a striped band."""

from .detect import *


def rail_points(rails, t, s):
    inner, outer = rails
    return (1 - s) * (inner[0] + t * inner[1]) + s * (outer[0] + t * outer[1])


def pattern(photo, ok, H, ang, c, a, fit, dim):
    # Sample the centreline over both parallel bands. The outer edge offers
    # a longer unobscured section for estimating the pitch of the bars.
    glow = []
    t = np.arange(-0.60, 0.60, 0.005)
    for side in [1, -1]:
        ss = np.linspace(0.385, 0.615, 5)[:, None]
        q = rail_points(fit[(side + 1) // 2], t, ss)
        v = lattice(
            a * np.stack(np.broadcast_arrays(q * side, t), -1)[..., ::dim], c, ang
        )
        y = sample(photo, H, v).mean((0, 2))
        vis = sample(ok, H, v).min(0) > 0.999
        glow.append((y, vis))
    signal, valid = glow[0]
    if not valid.all() or signal.std() < 24:
        return
    signal = signal - signal.mean()
    scores = []
    for jump in range(17, 47):
        x, y = signal[:-jump], signal[jump:]
        scores.append((float(x @ y / np.sqrt((x @ x) * (y @ y) + 1e-6)), jump))
    quality, jump = max(scores)
    if quality < cfg["min_pitch_score"]:
        return
    period = jump * 0.005
    y, vis = glow[1]
    vis = vis & (t > -0.46) & (t < 0.49)
    phase = 0.0
    if vis.sum() >= 22:
        shifts = np.arange(-jump // 2, jump // 2 + 1)
        target = y[vis] - np.mean(y[vis])
        test = np.array([signal[(np.where(vis)[0] + s) % len(t)] for s in shifts])
        best = np.argmax((test @ target) / np.maximum(1, np.linalg.norm(test, axis=1)))
        phase = float(shifts[best] * 0.005)
    # A complete multi-period swatch, cut through a dark gap.
    start = int(np.argmin(signal[20 : 20 + jump]) + 20)
    end = start + jump * ((len(t) - 12 - start) // jump)
    end += int(np.argmin(signal[end - 6 : end + 7])) - 6
    return dict(
        pitch=period,
        quality=quality,
        start=float(t[start]),
        length=float(t[end] - t[start]),
        shift=phase,
    )


def repeat(photo, ok, H, ang, c, a, fit, dim, pattern, t, s):
    # Periodic extension in the fitted tangential coordinate preserves both rails.
    u = (t + pattern["shift"] - pattern["start"]) % pattern["length"] + pattern["start"]
    pos = rail_points(fit[1], u, s)
    uv = lattice(a * np.stack((pos, u), 1)[:, ::dim], c, ang)
    if not (sample(ok, H, uv) > 0.999).all():
        return
    return sample(photo, H, uv)
