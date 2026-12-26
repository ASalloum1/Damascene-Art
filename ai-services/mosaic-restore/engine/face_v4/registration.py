"""Refine a projective half-turn on exposed wood, without fitting to the verification strip."""

from .plane import *
from face_v2.orbit import normalized
from refine_rotation import erode


def optimize(photo, mask, p):
    H = cv.getPerspectiveTransform(p, unit)
    S = 448
    D = np.float64([[S * 0.46, 0, S * 0.5], [0, S * 0.46, S * 0.5], [0, 0, 1]])
    A = D @ H
    field = polygon(mask.shape, p)
    safe = field & ~cv.dilate(
        mask.astype("uint8"),
        np.ones((2 * round(0.014 * max(mask.shape)) + 1,) * 2, "uint8"),
    ).astype(bool)

    def warp(x):
        return cv.warpPerspective(x, A, (S, S))

    g = warp(cv.cvtColor(photo, cv.COLOR_BGR2GRAY)).astype("f")
    v = np.float32(warp(np.float32(safe)) > 0.9999)
    x, y = np.indices((S, S), dtype="f")[::-1]
    ok = (v > 0) & (x % 2 == 0) & (y % 3 == 0)
    u = np.c_[x[ok], y[ok]]
    if len(u) < 1000:
        return
    uv = (u - S * 0.5) / (0.46 * S)
    hold = ((np.int32(u[:, 0] // 24) + np.int32(u[:, 1] // 24)) % 4) == 0
    z = np.zeros(4)
    for sig in [10, 6, 3, 1.5]:
        a = normalized(g, v, sig)
        r = int(sig + 2)
        stable = erode(v, r)
        visible = stable[ok]
        src = a[ok]
        data = np.dstack(
            [
                a,
                stable,
                cv.Sobel(a, -1, 1, 0, scale=S * 0.46 / 8),
                cv.Sobel(a, -1, 0, 1, scale=S * 0.46 / 8),
            ]
        )
        for _ in range(16):
            e = uv - z[:2]
            c = 1 + e @ z[2:]
            if c.min() < 0.45:
                return
            t = e / c[:, None]
            pts = (z[:2] - t) * (0.46 * S) + 0.5 * S
            b = cv.remap(data, np.float32(pts[:, None]), None, cv.INTER_LINEAR)[:, 0]
            valid = visible & (b[:, 1] > 0.9999)
            tr = valid & ~hold
            if tr.sum() < 1200:
                return
            grad = b[tr, 2:]
            f = (grad * t[tr]).sum(1)
            J = np.c_[
                grad * (1 + 1 / c[tr, None]) - f[:, None] * z[2:] / c[tr, None],
                t[tr] * f[:, None],
            ]
            residual = src[tr] - b[tr, 0]
            wt = 1 / (1 + (residual / 1.2) ** 2)
            step = np.linalg.solve(
                (J.T * wt) @ J + np.diag([100, 100, 200, 200]), (J.T * wt) @ residual
            )
            z += step * min(0.95, 0.05 / max(np.linalg.norm(step), 1e-8))
            if np.linalg.norm(step) < 0.00015:
                break
            if np.linalg.norm(z[:2]) > 0.16 or np.linalg.norm(z[2:]) > 0.36:
                return
    test = valid & hold
    if test.sum() < 450 or min(src[test].std(), b[test, 0].std()) < 0.18:
        return
    quality = float(np.corrcoef(src[test], b[test, 0])[0, 1])
    T = np.eye(3)
    T[:2, 2] = -z[:2]
    T[2, :2] = z[2:] / 2
    T[2, 2] = 1 - z[2:] @ z[:2] / 2
    R = T @ H
    return quality, R, z


def estimate(photo, mask):
    options = propose(photo, mask)
    tried = []
    fits = []
    for merit, q, c, b, v in options[:160]:
        if not valid(q, mask.shape):
            continue
        if any(
            np.linalg.norm(q - p, axis=1).mean() < max(mask.shape) * 0.014
            for p in tried
        ):
            continue
        tried.append(q)
        a = optimize(photo, mask, q)
        if a is not None:
            quality, R, z = a
            inv = np.linalg.inv(R)
            corners = project(q, R)
            f = project(np.float32(unit * np.mean(abs(corners), axis=0)), inv)
            if (
                valid(f, mask.shape)
                and np.isfinite(quality)
                and np.linalg.norm(q - f, axis=1).mean() < max(mask.shape) * 0.063
            ):
                fits.append((float(quality), q, f, R, float(c), merit, b, v))
        if len(tried) >= 5:
            break
    return sorted(fits, key=lambda x: -x[0])
