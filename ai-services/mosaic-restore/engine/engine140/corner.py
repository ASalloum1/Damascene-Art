"""Aesthetic mitred corner using two strips of the same visible lid."""

from .geometry import Plane
import numpy as np, cv2 as cv
from scipy.signal import find_peaks


def rail(im, ok):
    # Work in arm coordinates: columns run along the rim, rows into the lid.
    g = cv.cvtColor(im, cv.COLOR_BGR2GRAY).astype("f")
    visible = cv.erode(np.uint8(ok), np.ones((7, 7), np.uint8), borderValue=0) > 0
    d = cv.Sobel(cv.GaussianBlur(g, (0, 0), 1), cv.CV_32F, 0, 1) / 8
    region = visible[:100, 170:425]
    if region.mean() < 0.55:
        return
    profile = (np.minimum(abs(d[:100, 170:425]), 25) * region).sum(1) / np.maximum(
        1, region.sum(1)
    )
    # Locate a dark/light inner fillet with two or more resolvable transitions.
    peaks = find_peaks(profile, distance=4, height=6)[0]
    groups = [
        q
        for q in np.split(peaks, np.flatnonzero(np.diff(peaks) > 10) + 1)
        if len(q) >= 2 and 30 < q.mean() < 86
    ]
    if not groups:
        return
    group = max(groups, key=lambda q: profile[q].sum())
    depth = int(group[-1] + 6)
    start = 0
    for i in range(24, 340):
        if visible[5:depth, i : i + 80].mean() > 0.995:
            start = i
            break
    if not start:
        return
    # Match the repeat spacing in the outer band. Reuse an integral number of repeats.
    row = g[6 : max(20, int(group[0]) - 5), start : start + 175]
    hp = row - cv.GaussianBlur(row, (0, 0), 5)

    def ncc(a, b):
        return float((a * b).sum() / max(1, np.linalg.norm(a) * np.linalg.norm(b)))

    def quality(step, sl):
        t = hp[:, sl]
        return ncc(t[:, :-step], t[:, step:])

    candidates = [
        (quality(step, slice(0, 116)) - 0.002 * step, step) for step in range(12, 65)
    ]
    score, period = max(candidates)
    test = quality(period, slice(55, 175))
    if min(test, score) < 0.2:
        return
    # Fit the drift of the inner fillet from its visible continuation.
    columns = np.arange(start + 4, start + 125)
    y0 = int(group[0]) - 6
    section = d[y0 : depth + 6, columns]
    rows = np.argmax(-section, axis=0) + y0
    use = (rows < np.median(rows) + 3) & (rows > np.median(rows) - 3)
    slope = (
        float(np.clip(np.polyfit(columns[use], rows[use], 1)[0], -0.032, 0.032))
        if use.sum() > 30
        else 0
    )
    y1 = int(group[0]) - 5
    strength = np.std(g[y1:depth, start : start + 140], axis=0)
    # Prefer a continuous, high-contrast interval of the inner strip.
    pos = (
        int(
            np.argmax(
                np.convolve(strength, np.ones(28), mode="valid")
                - np.arange(len(strength) - 27) * 2
            )
        )
        + start
    )
    return dict(
        depth=depth,
        start=start,
        period=period,
        fit=score,
        check=test,
        slope=slope,
        fillet=pos,
        first=y1,
    )


def corner(p, t):
    x, y = p.coords(t)
    if np.hypot(x, y).min() > 12 or max(x.max(), y.max()) > 305:
        return
    arms = [rail(p.im, p.ok), rail(p.im.transpose(1, 0, 2), p.ok.T)]
    if not all(arms) or abs(arms[0]["depth"] - arms[1]["depth"]) > 16:
        return
    dy, dx = [a["depth"] for a in arms]
    dy = max(dy, arms[0]["depth"] - int(arms[0]["start"] * arms[0]["slope"]))
    dx = max(dx, arms[1]["depth"] - int(arms[1]["start"] * arms[1]["slope"]))
    result = np.zeros((len(x), 3), "uint8")
    good = np.zeros(len(x), bool)
    # A mitre only at the corner, never a copy from a wall.
    for i, (u, v, cut, perp) in enumerate([(x, y, dy, dx), (y, x, dx, dy)]):
        take = (v / cut <= u / perp) if not i else (v / cut < u / perp)
        band = take & (v < cut)
        if not band.any():
            continue
        r = arms[i]
        step = r["period"]
        # Use the nearest visible span. Along the arm the chevrons retain their slope.
        s = u[band]
        z = v[band]
        shift = np.maximum(1, np.ceil((r["start"] - s) / step)) * step
        su = s + shift
        thick = z > r["first"]
        sv = np.maximum(2, z)
        val, ok = p.sample(sv, su) if i else p.sample(su, sv)
        # Follow a continuous subpixel intensity profile along the thin
        # inner rails to avoid projecting transverse detail onto the frame.
        if thick.any():
            mid = r["fillet"] + 12
            axis = np.arange(0, cut + 16, 0.25, dtype="f")
            us, vs = np.meshgrid(np.arange(mid - 10, mid + 11), axis)
            vs = vs + r["slope"] * (us - mid)
            uu, vv = us.ravel(), vs.ravel()
            samples, valid = p.sample(vv, uu) if i else p.sample(uu, vv)
            samples = samples.reshape(len(axis), -1, 3)
            enough = valid.reshape(len(axis), -1).all(1)
            profile = np.median(samples, axis=1)
            query = z[thick] + r["slope"] * (mid - s[thick])
            pos = np.clip(query * 4, 0, len(axis) - 1.001)
            j = pos.astype(int)
            frac = (pos - j)[:, None]
            val[thick] = np.clip(
                profile[j] * (1 - frac) + profile[j + 1] * frac, 0, 255
            )
            ok[thick] = enough[j] & enough[j + 1]
        result[band] = val
        good[band] = ok
    # The centre has no surviving counterpart. Reuse real grain from the
    # closest intact arm. The decorative insert is explicitly marked as designed.
    interior = (x >= dx) & (y >= dy)
    if interior.any():
        X = x[interior]
        Y = y[interior]
        med = np.median([dx, dy])
        # Require local evidence of a repeating central ornament before designing.
        z = p.gray
        w = p.ok
        # Verify central symmetry inside the repeated ornament. The two
        # squares can be installed with a different orientation.
        candidates = []
        for c0 in range(int(3.35 * med), int(5.5 * med), 2):
            for d0 in range(int(med + 28), int(med + 66), 2):
                sl = np.s_[d0 - 41 : d0 + 42, c0 - 41 : c0 + 42]
                ok = w[sl] & w[sl][::-1, ::-1]
                if ok.sum() < 3400:
                    continue
                a = z[sl][ok]
                b = z[sl][::-1, ::-1][ok]
                if a.std() < 28:
                    continue
                a = a - a.mean()
                b = b - b.mean()
                corr = float((a * b).sum() / (np.linalg.norm(a) * np.linalg.norm(b)))
                candidates.append((corr, c0, d0))
        if not candidates:
            return
        score, c, d = max(candidates)
        if score < 0.53:
            return
        # Select a low-texture patch from the bordering material.
        patches = []
        for v in range(int(max(dx, dy)) + 10, 172, 4):
            for u in range(96, 376, 6):
                sl = np.s_[v - 9 : v + 10, u - 10 : u + 11]
                for flip in [False, True]:
                    src = z.T if flip else z
                    valid = w.T if flip else w
                    if valid[sl].all() and 45 < src[sl].mean() < 155:
                        patches.append(
                            (float(src[sl].std() + 0.035 * abs(u - 155)), u, v, flip)
                        )
        if not patches:
            return
        cost, u0, v0, flip = min(patches)

        def fold(a, b):
            return abs((a + b) % (4 * b) - 2 * b) - b

        along = np.maximum(X, Y)
        across = np.minimum(X, Y)
        u = u0 + fold(along, 9)
        v = v0 + fold(across, 8)
        wood, supported = p.sample(v, u) if flip else p.sample(u, v)
        X0 = X - dx
        Y0 = Y - dy
        # Match the two grain directions at a diagonal joint.
        wood = np.uint8(
            np.clip(
                wood.astype("f") * np.where(X0[:, None] < Y0[:, None], 1.04, 1.42),
                0,
                255,
            )
        )
        # Fill the corner using the same grain with a diagonal mitre.
        # The lozenge is an aesthetic proposal, not a recovered original.
        center = med * 0.53
        rad = abs(X0 + Y0 - 2 * center) / (med * 0.61) + abs(X0 - Y0) / (med * 0.35)
        bright = np.percentile(p.im[:250, :275][p.ok[:250, :275]], 94, axis=0)
        alpha = np.clip((1 - rad) * 8, 0, 1)[:, None]
        wood = np.uint8(
            np.clip(
                wood * (1 - alpha)
                + (bright + (wood.astype("f") - wood.mean(0)) * 0.28) * alpha,
                0,
                255,
            )
        )
        result[interior] = wood
        good[interior] = supported
    return result, good, dict(method="designed_corner", arms=arms)
