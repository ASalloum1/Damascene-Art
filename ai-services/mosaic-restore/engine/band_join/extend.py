"""Flatten the visible rails and use the opposite borders of the same motif."""

from .detect import *
from center_v4.render import facets
from .stripe import pattern, repeat, rail_points


def unit(q, fit, frac):
    result = []
    for dim in range(2):
        z, t = q[:, dim], q[:, 1 - dim]
        r = fit[dim]
        sign = (z > 0).astype(int)
        inner, outer = (r[sign, :, 0] + t[:, None] * r[sign, :, 1]).T
        result.append(np.sign(z) * (1 + (abs(z) - outer) * frac / (outer - inner)))
    return np.stack(result, 1)


def undo(z, fit, frac):
    a = []
    b = []
    for dim in range(2):
        axis = z[:, dim]
        r = fit[dim, (axis > 0).astype(int), :, :2]
        v = (
            r[:, 1] + (np.abs(axis[:, None]) - 1) * (r[:, 1] - r[:, 0]) / frac
        ) * np.sign(axis[:, None])
        a.append(v[:, 0])
        b.append(v[:, 1])
    return (
        np.stack((a[0] + b[0] * a[1], a[1] + b[1] * a[0]), 1)
        / (1 - b[0] * b[1])[:, None]
    )


def texture(photo, ok, H, uv):
    valid = sample(ok, H, uv) > 0.999
    return sample(photo, H, uv), valid


def ribbon(photo, ok, H, angle, c, a, fit, frac, q):
    # Canonical square, with both widths and orientations determined locally.
    z = unit(q, fit, frac)
    src = undo(-z, fit, frac)
    return texture(photo, ok, H, lattice(src * a, c, angle))


def build(photo, mask, before, H, meta, info, zone):
    n = meta["order"]
    desc = meta["design"]
    phase = desc["phase"]
    angles = phase + (np.arange(n) + 0.5) * 2 * np.pi / n
    results = detect(photo, mask, H, angles, info)
    if results is None:
        return
    c, a, fits = results
    frac = info["width_fraction"]
    ok = np.float32(~mask)
    xy = np.float32(np.c_[np.where(zone)[::-1]])
    uv = project(np.linalg.inv(H), xy)
    r = np.linalg.norm(uv, axis=1)
    theta = np.arctan2(uv[:, 1], uv[:, 0]) - phase
    step = 2 * np.pi / n
    group = np.floor(theta / step).astype(int) % n
    d = (theta + step * 0.5) % step - step * 0.5
    x = r * np.cos(d)
    y = r * np.abs(np.sin(d))
    inner = x + np.tan(np.pi / n) * y
    outer = x - desc["slope"] * y
    pic = before[zone].copy()
    use = r < c + 0.05 * a
    if not use.all():
        return
    # Follow each of the two bordering rails to bound the pale inset.
    gap = np.zeros(len(uv))
    for i, ang in enumerate(angles):
        ids = np.flatnonzero(group == i)
        q = inverse(uv[ids], c, ang) / a
        for j in (0, 1):
            fit = fits[i, j, 0, 1]
            dist = -(q[:, j] + fit[0] + fit[1] * q[:, 1 - j]) * a / np.sqrt(2)
            gap[ids] = np.maximum(gap[ids], dist)
    # Use visible local luminance to continue the light wood between the rails.
    # Fit a local shade from the visible part of each wedge. If it is fully
    # obscured, fall back to the other wedges on the same face.
    xx, yy = np.meshgrid(np.linspace(1.05, 1.85, 100), np.linspace(-0.25, 0.25, 72))
    t = np.stack([xx, yy], -1)
    means = []
    for ang in angles - step / 2:
        col, valid = texture(photo, ok, H, rotate(t, ang))
        pale = (
            valid
            & (col.min(2) > 96)
            & (np.ptp(col, axis=2) < 44)
            & (col[:, :, 0].astype(float) + 14 >= col[:, :, 2])
        )
        means.append(np.median(col[pale], 0) if pale.sum() > 45 else np.full(3, np.nan))
    means = np.array(means)
    if np.isfinite(means[:, 0]).sum() < n / 2:
        return
    fallback = np.nanmedian(means, 0)
    means = np.where(np.isfinite(means), means, fallback)
    tint = means[np.rint(theta[use] / step).astype(int) % n]
    info["shade"] = means.tolist()
    dark, edge, black = np.array(desc["tones"])
    rail = outer[use] - desc["valley"]
    # Tapered dark rule and light insert terminate at the extrapolated frame.
    noise = np.random.default_rng(131).normal(0, 3, (len(rail), 1))
    fill = np.where((rail < 0.022)[:, None], dark * 0.81, black * 0.45) + noise
    alpha = np.clip((0.023 - np.abs(rail)) / 0.012, 0, 1)[:, None]
    fill = fill * (1 - alpha) + (edge + noise) * alpha
    alpha = np.clip((np.minimum(rail - 0.065, gap[use] - 0.077) + 0.009) / 0.018, 0, 1)[
        :, None
    ]
    fill = fill * (1 - alpha) + (tint + noise) * alpha
    pic[use] = np.clip(fill, 0, 255)
    # Keep the existing central marquetry at the largest scale that fits the band tips.
    radius = (c - a * fits[:, :, 0, 1, 0].mean()) / (
        np.cos(step / 2) + np.sin(step / 2)
    )
    # Reproject v1.30 design at the size supported by the band intersection.
    if not 0.45 < radius < desc["inner"]:
        return
    info["radius"] = radius
    atlas, A = facets(desc, n)
    sigma = (
        0.72 * 420 * desc["inner"] / (radius * np.sqrt(abs(np.linalg.det(H[:2, :2]))))
    )
    atlas = cv.GaussianBlur(atlas, (0, 0), sigma)
    core = inner < radius + 0.034
    pic[core] = sample(atlas, A, uv[core] * desc["inner"] / (radius - 0.003))
    bands = np.zeros_like(use)
    info["patterns"] = []

    for i, ang in enumerate(angles):
        ids = np.flatnonzero((group == i) & use)
        q = inverse(uv[ids], c, ang) / a
        z = unit(q, fits[i], frac)
        part = np.abs(z).max(1) < 1.05
        if not part.any():
            continue
        color, good = ribbon(photo, ok, H, ang, c, a, fits[i], frac, q[part])
        pic[ids[part][good]] = color[good]
    # Extend adjacent strips up to their true mitre, including across a sector ray.
    for i, ang in enumerate(angles):
        local = (theta - (i + 0.5) * step + np.pi) % (2 * np.pi) - np.pi
        ids = np.flatnonzero(use & (abs(local) < step * 0.83))
        q = inverse(uv[ids], c, ang) / a
        for j in [1, 0]:
            rails = fits[i, j]
            dim = 1 if j == 0 else -1
            pat = pattern(photo, ok, H, ang, c, a, rails, dim)
            if not pat:
                return
            info["patterns"].append(pat)
            t = q[:, 1 - j]
            rail0 = rail_points(rails[0], t, 0.0)
            rail1 = rail_points(rails[0], t, 1.0)
            s = (-q[:, j] - rail0) / np.maximum(0.10, rail1 - rail0)
            other = (i + dim) % n
            q2 = inverse(uv[ids], c, angles[other]) / a
            opposite = fits[other, 1 - j, 0]
            low = rail_points(opposite, q2[:, j], 0.0)
            high = rail_points(opposite, q2[:, j], 1.0)
            s2 = (-q2[:, 1 - j] - low) / np.maximum(0.10, high - low)
            idx = (s > -0.104) & (s < 1.104) & (t < 0.57) & (s >= s2)
            if not idx.any():
                continue
            col = repeat(photo, ok, H, ang, c, a, rails, dim, pat, t[idx], s[idx])
            if col is None:
                return
            pic[ids[idx]] = col
            bands[ids[idx]] = True

    out = before.copy()
    out[zone] = pic
    region = np.zeros_like(mask)
    region[zone] = use
    stripes = np.zeros_like(mask)
    stripes[zone] = bands
    return out, region, stripes
