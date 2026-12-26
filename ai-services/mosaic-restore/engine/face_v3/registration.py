"""Half-turn verification using the visible pattern, independent of the frame lengths."""

import cv2 as cv, numpy as np
from auto_face import polygon
from face_v2.planes import project
from face_v2.orbit import normalized


def matrix(t):
    x, y, a, b = t
    return np.array([[1.0, 0, x], [0, 1.0, y], [a, b, 1.0]])


def base(photo, mask, p, H, S):
    known = polygon(mask.shape, p) & ~mask
    diag = np.array([[0.46 * S, 0, S / 2], [0, 0.46 * S, S / 2], [0, 0, 1.0]])
    m = diag @ H
    g = cv.cvtColor(photo, cv.COLOR_BGR2GRAY)
    g[~known] = 0
    warp = lambda a: cv.warpPerspective(a, m, (S, S))
    valid = np.float32(warp(np.float32(known)) > 0.99999)
    return warp(np.float32(g)), valid, diag


def coarse(photo, mask, p, H):
    S = 160
    g, v, D = base(photo, mask, p, H, S)
    valid = cv.erode(v, np.ones((7, 7), np.uint8))
    f = normalized(g, v, 1.05) * valid
    y, x = (np.indices(g.shape, dtype="f") - S / 2) / (0.46 * S)
    weight = np.exp(-(x * x + y * y) / 0.78)
    r = S // 6

    def corr(a, b):
        aa = cv.copyMakeBorder(a, r, r, r, r, cv.BORDER_CONSTANT)
        return cv.matchTemplate(aa, b[::-1, ::-1].copy(), cv.TM_CCORR)

    best = (-1, None)
    for a in np.linspace(-0.20, 0.20, 9):
        for b in np.linspace(-0.20, 0.20, 9):
            Z = matrix([0, 0, a, b])
            T = D @ Z @ np.linalg.inv(D)
            warp = lambda z: cv.warpPerspective(
                z, T, (S, S), flags=cv.WARP_INVERSE_MAP | cv.INTER_LINEAR
            )
            w = (warp(valid) > 0.99999) * weight
            u = warp(f)
            energy = corr(w * u * u, w)
            score = corr(u * w, u * w) / np.maximum(energy, 1e-4)
            score[energy < 160] = -1
            _, quality, _, pos = cv.minMaxLoc(score)
            center = (np.array(pos) - r - 1) / (0.92 * S)
            value = quality - 0.32 * np.linalg.norm(center) - 0.075 * np.hypot(a, b)
            if value > best[0]:
                Z = Z @ matrix([*center, 0, 0])
                best = (value, Z)
    return best


def refine(photo, mask, p, H, Z):
    S = 480
    g, v, D = base(photo, mask, p, H, S)
    safe = cv.erode(v, np.ones((9, 9), np.uint8))
    y, x = (np.indices((S, S), dtype="f") - S / 2) / (0.46 * S)
    cells = (np.rint(np.abs(x) * 8) + np.rint(np.abs(y) * 8)).astype(int)
    use = (x > 0) & (np.indices(x.shape)[0] % 2 == 0) & (np.hypot(x, y) < 0.9)
    uv = np.float32(np.c_[x[use], y[use]])
    hold = cells[use] % 3 == 0
    z = np.zeros(4)
    for sigma in [3.4, 1.8, 0.95]:
        im = normalized(g, v, sigma)
        grad = np.dstack(
            [cv.Sobel(im, -1, i, 1 - i, scale=0.46 * S / 8) for i in [1, 0]]
        )
        for _ in range(14):
            M = Z @ matrix(z)

            def evalpair(u):
                dest = project(u, M)
                coords = np.float32(dest * 0.46 * S + S / 2)[:, None]

                def sample(a):
                    return cv.remap(a, coords, None, cv.INTER_LINEAR)[:, 0]

                value = sample(im)
                ok = sample(safe) > 0.99999
                jac = sample(grad)
                j = np.c_[jac, -(jac * dest).sum(1)]
                gx, gy = (j @ Z[:, :2]).T
                scale = j @ Z[:, 2]
                J = (
                    np.stack([gx, gy, scale * u[:, 0], scale * u[:, 1]], 1)
                    / (u @ M[2, :2] + M[2, 2])[:, None]
                )
                return value, ok, J

            a, va, J = evalpair(uv)
            b, vb, K = evalpair(-uv)
            take = va & vb & ~hold
            if take.sum() < 1500:
                return None
            delta = (a - b)[take]
            j = (J - K)[take]
            w = 1 / (1 + (delta / 1.35) ** 2)
            step = np.linalg.solve(
                (j.T * w) @ j + np.eye(4) * 1000, -(j.T @ (delta * w))
            )
            z += step * min(0.92, 0.03 / max(1e-8, np.linalg.norm(step)))
            if np.linalg.norm(step) < 0.00014:
                break
            if np.linalg.norm(z) > 0.17:
                return None
    take = va & vb & hold
    if take.sum() < 600 or min(a[take].std(), b[take].std()) < 0.18:
        return None
    quality = float(np.corrcoef(a[take], b[take])[0, 1])
    return np.linalg.inv(Z @ matrix(z)) @ H, quality, z
