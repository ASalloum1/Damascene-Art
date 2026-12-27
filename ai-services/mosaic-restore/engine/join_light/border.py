"""Extend horizontal band profiles between exposed sides in the same plane."""

import numpy as np, cv2 as cv
from .fit import pull, project
import warnings


def rails(im, mask, zone, H, u, v, out, info):
    records = []
    for sign in [-1, 1]:
        if not (zone & (sign * v > 1.06)).any():
            continue
        z = np.arange(0.95, 1.63, 0.0025)
        y = z[:, None] * sign
        x = np.linspace(-1.29, 1.29, 460)[None, :] + y * 0
        X, Y = project(H, x, y)
        observed = pull(im, X, Y, cv.INTER_CUBIC).astype("f")
        valid = pull(np.float32(~mask), X, Y) > 0.999
        search = []
        bound = np.max(v[zone] * sign) + 0.026
        xmax = min(1.14, max(0.72, np.max(abs(u[zone & (sign * v > 1.04)])) + 0.22))
        # Correct remaining skew with a consensus of the two visible flanks.
        for slope in np.linspace(-0.046, 0.046, 47):
            ii, jj = np.indices(x.shape, dtype="f")
            rows = ii + sign * x * slope / 0.0025
            gray = pull(observed[:, :, 1], jj, rows)
            w = (
                (pull(valid.astype("f"), jj, rows) > 0.999)
                & (abs(x) < xmax)
                & (abs(x) > 0.17)
            )
            count = w.sum(1)
            avg = (gray * w).sum(1) / np.maximum(1, count)
            dx = np.abs(avg[4:] - avg[:-4]) * (np.minimum(count[4:], count[:-4]) > 24)
            dx[(z[:-4] < 1.045) | (z[:-4] > min(1.53, bound))] = 0
            search.append((float(np.sum(dx**2)), slope, dx))
        _, slope, dx = max(search, key=lambda p: p[0])
        rows = ii + sign * x * slope / 0.0025
        aligned = pull(observed, jj, rows, cv.INTER_CUBIC)
        ok = (pull(valid.astype("f"), jj, rows) > 0.999) & (abs(x) < xmax + 0.025)
        # Require a sustained, paired run before modifying any pixels.
        energy = np.convolve(dx**2, np.ones(56), "same")
        peak = int(np.argmax(energy))
        if energy[peak] < 2450:
            continue
        strong = np.nonzero(
            (dx > np.sqrt(energy[peak] / 56) * 0.8) & (abs(z[:-4] - z[peak]) < 0.124)
        )[0]
        if len(strong) < 3:
            continue
        lo = max(0, int(strong.min()) - 5)
        hi = min(len(z), int(strong.max()) + 10)
        side = []
        for sx in (-1, 1):
            good = (ok[lo:hi].mean(0) > 0.999) & (x[0] * sx > 0)
            chunks = np.split(
                np.flatnonzero(good), np.where(np.diff(np.flatnonzero(good)) > 1)[0] + 1
            )
            candidates = [a for a in chunks if len(a) >= 12]
            if not candidates:
                continue
            # Favour coherent horizontal patterns. Reject corner and hinge samples.
            result = []
            for c in candidates:
                for l in range(c[0], c[-1] - 10, 3):
                    j = np.arange(l, min(l + 40, c[-1] + 1))
                    val = aligned[lo:hi, j, 1]
                    score = val.mean(1).std() - val.std(1).mean() * 0.82 + len(j) * 0.12
                    result.append((score, j))
            score, j = max(result, key=lambda p: p[0])
            if score > 5:
                side.append((score, j))
        if not side:
            continue
        yy = ((v - slope * u) * sign - z[0]) / 0.0025
        sel = zone & (yy >= lo) & (yy < hi) & (abs(u) < 1.06)
        if not sel.any():
            continue
        part = []
        for score, j in side:
            xx = (u - x[0, 0]) / (x[0, 1] - x[0, 0])
            width = len(j) - 1
            pos = abs((xx - j[0] + width) % (width * 2) - width) + j[0]
            tex = pull(aligned, pos, yy, cv.INTER_CUBIC)
            part.append(tex)
        if len(part) == 2:
            # Use one source per contiguous section unless both profiles agree.
            profiles = [aligned[lo:hi, j, 1].mean(1) for _, j in side]
            if np.corrcoef(*profiles)[0, 1] > 0.82:
                a = np.clip(0.5 + u * 2, 0, 1)[..., None]
                tex = (1 - a) * part[0] + a * part[1]
            else:
                tex = part[int(side[1][0] > side[0][0])]
        out[sel] = tex[sel]
        records.append(
            [
                sign,
                round(float(slope), 4),
                float(z[lo]),
                float(z[hi - 1]),
                int(sel.sum()),
            ]
        )
    info["horizontal"] = records
