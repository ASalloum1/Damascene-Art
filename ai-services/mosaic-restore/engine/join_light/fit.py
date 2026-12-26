"""Align the two panel axes using visible structure and disjoint validation tiles."""

import cv2 as cv, numpy as np


def pull(a, x, y, mode=cv.INTER_LINEAR):
    return cv.remap(a, np.float32(x), np.float32(y), mode)


def project(H, x, y):
    z = H[2, 0] * x + H[2, 1] * y + H[2, 2]
    return (H[0, 0] * x + H[0, 1] * y + H[0, 2]) / z, (
        H[1, 0] * x + H[1, 1] * y + H[1, 2]
    ) / z


def pose(t):
    cx, cy, w, h, s = t["panel"]
    return np.linalg.inv(t["image_to_face"]) @ np.array(
        [[w, 0, cx], [w * s, h, cy], [0, 0, 1.0]]
    )


def correct(H, p):
    x, y, a, b, c, d = p
    return H @ np.array([[1, a, x], [b, 1, y], [c, d, 1.0]])


def fit(im, mask, t, info):
    H = pose(t)
    g = cv.cvtColor(im, cv.COLOR_BGR2GRAY).astype("f")
    inside = cv.distanceTransform(np.uint8(~mask), cv.DIST_L2, 5)
    v, u = np.mgrid[0.005:1.29:0.014, 0.005:1.37:0.014].astype("f")
    ok = (u + v < 1.70) & (u + v > 0.68)
    test = (((u * 9).astype(int) + (v * 11).astype(int) * 2) % 4 == 0)[ok]
    u, v = u[ok], v[ok]
    steps = np.array([0.065, 0.065, 0.062, 0.062, 0.12, 0.13])
    signs = [(1, 1), (-1, 1), (1, -1), (-1, -1)]
    edges = [(0, 1), (2, 3), (0, 2), (1, 3), (0, 3), (1, 2)]

    def sample(p):
        M = correct(H, p)
        X, Y = project(
            M, np.stack([a * u for a, b in signs]), np.stack([b * v for a, b in signs])
        )
        vals = pull(signal, X, Y)
        use = pull(inside, X, Y) > max(4, sigma * 2.4)
        return vals, use

    p = np.zeros(6)

    def check(p):
        vals, use = sample(p)
        results = []
        for pair in range(3):
            x = []
            y = []
            for i, j in edges[pair * 2 : pair * 2 + 2]:
                k = use[i] & use[j] & test
                x.extend(vals[i, k])
                y.extend(vals[j, k])
            r = (
                float(np.corrcoef(x, y)[0, 1])
                if len(x) > 100 and min(np.std(x), np.std(y)) > 2
                else 0.0
            )
            results.append([len(x), round(r, 4)])
        return results

    sigma = 1.45
    signal = cv.GaussianBlur(g, (0, 0), sigma) - cv.GaussianBlur(g, (0, 0), sigma * 3.4)
    for axis in (0, 1):

        def quality(d, e):
            q = p.copy()
            q[axis] = d
            q[axis + 4] = e
            vals, use = sample(q)
            score = 0.0
            for i, j in edges[axis * 2 : axis * 2 + 2]:
                k = use[i] & use[j] & ~test
                if k.sum() > 220 and min(vals[i, k].std(), vals[j, k].std()) > 2:
                    score += np.corrcoef(vals[i, k], vals[j, k])[0, 1]
            return score - 2 * (d * d + e * e)

        _, p[axis], p[axis + 4] = max(
            (quality(d, e), d, e)
            for d in np.arange(-8, 9) * 0.011
            for e in np.arange(-11, 12) * 0.011
        )
    for sigma in (1.6, 1.1, 0.95):
        signal = cv.GaussianBlur(g, (0, 0), sigma) - cv.GaussianBlur(
            g, (0, 0), sigma * 3.4
        )
        for it in range(18):
            vals, use = sample(p)
            J = (
                np.stack(
                    [
                        sample(p + step)[0] - sample(p - step)[0]
                        for step in np.diag(steps * 0.021)
                    ],
                    axis=-1,
                )
                / 0.042
            )
            A = np.eye(6) * 1e4
            b = -1e4 * p / steps
            for i, j in edges:
                k = use[i] & use[j] & ~test
                if k.sum() < 120:
                    continue
                jac = J[i, k] - J[j, k]
                err = vals[i, k] - vals[j, k]
                weight = 1 / (1 + (err / 21) ** 2)
                A += jac.T @ (jac * weight[:, None])
                b -= jac.T @ (err * weight)
            dp = np.clip(np.linalg.solve(A, b), -0.25, 0.25)
            p = np.clip(p + 0.84 * dp * steps, -steps, steps)
            if max(abs(dp)) < 0.003:
                break
    old = check(np.zeros(6))
    new = check(p)
    info.update(axes_before=old, axes_after=new, correction=p.tolist())
    if sum(a[1] for a in new) < sum(a[1] for a in old):
        info["axes_after"] = old
        return H
    return correct(H, p)
