"""Assemble a decorative alternative in the locally fitted panel."""

from .shape import *
import hashlib
import os

library = Path(
    os.environ.get("MOSAIC_ORNAMENTS_DIR") or Path(__file__).with_name("library")
)


def select(im, valid, dist, rx, ry, info):
    band = valid & (dist > 0.78) & (dist < 1.65)
    gray = cv.cvtColor(im, cv.COLOR_BGR2GRAY)
    target = np.percentile(gray[band], [10, 50, 90])
    units = json.loads((library / "index.json").read_text())

    def cost(u):
        return float(
            np.abs(target - u["tone"]).mean() / 78
            + 0.66 * abs(np.log((rx / ry) / u["aspect"]))
            + 0.65 * max(0, np.log(1.5 * rx / u["size"]))
        )

    units.sort(key=cost)
    info["ranking"] = [(u["file"], cost(u)) for u in units]
    unit = units[0]
    p = library / unit["file"]
    if hashlib.sha256(p.read_bytes()).hexdigest() != unit["sha"]:
        raise ValueError("changed donor")
    donor = cv.imread(str(p))
    info["donor"] = unit["file"]
    info["tone"] = target.tolist()
    source = np.float32(unit["tone"])
    gain = np.clip((target[2] - target[0]) / (source[2] - source[0]), 0.80, 1.18)
    adjustment = np.clip((target[1] - source[1]) * 0.54, -25, 28)
    donor = np.clip(
        (donor.astype("f") - source[1]) * gain + source[1] + adjustment, 0, 255
    ).astype("uint8")
    return donor, np.float32(unit["tips"])


from .surround import pull, fill


def render(donor, tips, u, v):
    lattice = np.float32([[-1, 0], [0, -1], [1, 0], [0, 1]])
    H = cv.getPerspectiveTransform(lattice, tips)
    z = cv.perspectiveTransform(np.stack([u, v], 2).reshape(-1, 1, 2), H).reshape(
        *u.shape, 2
    )
    return pull(donor, z[:, :, 0], z[:, :, 1], cv.INTER_CUBIC)


def profile(im, valid, d):
    cx, cy, rx, ry, s = d
    z, t = np.meshgrid(np.linspace(0.55, 1.10, 440), np.linspace(0.50, 0.97, 184))
    values = []
    for i in [1, -1]:
        for j in [1, -1]:
            tx = cx + i * t * rx
            ty = cy + i * t * rx * s + j * (z - t) * ry
            good = (z > t) & (pull(valid.astype("f"), tx, ty) > 0.999)
            rgb = pull(im, tx, ty).astype("f")
            rgb[~good] = np.nan
            values.append(rgb)
    import warnings

    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        a = np.nanmedian(np.concatenate(values), 0)
    return a


def compose(im, m, base, left, d, n, info):
    cx, cy, rx, ry, s = d
    dst, valid, u, v, r = fill(im, m, base, left, d, n, info)
    donor, tips = select(im, valid, r, rx, ry, info)
    ring = profile(im, valid, d)
    light = np.nanpercentile(ring, 92, axis=0)
    dark = np.nanpercentile(ring, 8, axis=0)
    # Extend measured outline colours along the inferred rhombus.
    idx = np.clip(np.rint((r - 0.55) / 0.55 * 439), 0, 439).astype(int)
    border = ring[idx]
    if n == 6:
        light = np.percentile(im[valid & (r < 1.58)], 90, axis=0)
        dark = np.median(im[valid & (r < 1.58)], 0) * [0.35, 0.35, 0.63]
        border[:] = dark
        border[abs(r - 0.964) < 0.011] = light
        border[abs(r - 0.815) < 0.013] = light
    if n == 6:
        outer = 0.81
    else:
        outer = 0.83 if np.isfinite(ring[218:]).all() else 0.916
    rim = (r <= 1.012) & (r >= outer) & left
    dst[rim] = np.uint8(np.nan_to_num(border[rim], nan=60))
    # Inner diamond and matching side inserts.
    a = outer * 0.98
    b = min(a, 1.4 * a * ry / rx)
    z = abs(u) / b + abs(v) / a
    bg = dark * 0.86
    patch = render(donor, tips, u / b, v / a)
    inside = (r < outer) & left
    # Angled veneer grain and a fine light border.
    rng = np.random.default_rng(cfg["seed"])
    h, w = r.shape
    grain = cv.resize(
        rng.standard_normal((h // 2, w // 22)).astype("f"),
        (w, h),
        interpolation=cv.INTER_CUBIC,
    )
    grain = grain + 1.2 * rng.standard_normal(r.shape)
    walnut = bg + (np.median(im[valid & (r < 1.48)], 0) - bg) * 0.27
    dst[inside] = np.clip(walnut + grain[inside, None] * 3, 0, 255)
    dst[inside & (z <= 1)] = patch[inside & (z <= 1)]
    if b < a * 0.9:
        # Nested compass points, joining the two intact ends to the main unit.
        # Keep both side inlays entirely inside the space available on both sides.
        y0 = (abs(v) < 0.026) & (abs(u) > 0.26) & ~left
        end = min(a, float(np.min(abs(u[y0]))) - 0.017) if y0.any() else a
        b = min(b, end * 0.68) if end - b > 0.06 else min(b, end * 0.94)
        z = abs(u) / b + abs(v) / a
        patch = render(donor, tips, u / b, v / a)
        dst[inside] = np.clip(walnut + grain[inside, None] * 3, 0, 255)
        dst[inside & (z <= 1)] = patch[inside & (z <= 1)]
        ratio = max(0.001, (end - b) / (2 * a))
        dx = (abs(u) - end - a * ratio) / a / ratio
        dy = v / (a * ratio)
        q = abs(dx) + abs(dy) if ratio > 0.048 else np.full_like(dx, 9.0)
        ivory = np.percentile(im[valid & (r < 1.38)], 96, axis=0)
        light = np.maximum(ivory * 0.82, light)
        for pol in [z, q]:
            t = 0.014 if pol is z else 0.045
            dst[inside & (abs(pol - 1) < t)] = light
        for f, color in [(0.92, dark * 0.67), (0.80, light), (0.72, walnut * 0.7)]:
            dst[inside & (q < f)] = color
        theta = np.arctan2(dy, dx)
        radius = np.hypot(dx, dy)
        st = np.abs((theta + np.pi / 8) % (np.pi / 4) - np.pi / 8)
        star = radius * (np.cos(st) + 1.57 * np.sin(st))
        area = inside & (star < 0.61) & (q < 0.92)
        colorfield = np.where(
            (np.sin(theta * 8) > 0)[..., None], ivory, light * [0.55, 0.73, 1.0]
        )
        dst[area] = np.clip(colorfield[area] + grain[area, None] * 3, 0, 255)
        dst[inside & (q < 0.17)] = dark * 0.85
        # Twin diagonal fillets follow the long sides of the parent lozenge.
        for sign in [-1, 1]:
            delta = abs(abs(u) - end * (1 - abs(v) / a))
            sel = inside & (z > 1.028) & (q > 1.05) & (delta < 0.005) & (v * sign > 0)
            dst[sel] = light
    if n == 6:
        # Continue the triangular spandrels beyond each of the four edges.
        x, y = abs(u), abs(v)
        sep = x - 0.40 * y - 0.238
        edge = left & (r > 1.01) & (y < 1.0) & (x < 1.03)
        chocolate = dark * [1.27, 1.18, 0.68]
        edgewood = np.percentile(im[valid & (r < 1.6)], 74, axis=0) * [0.73, 0.9, 1.0]
        dst[edge] = np.clip(chocolate + grain[edge, None] * 2, 0, 255)
        dst[edge & (sep > 0)] = edgewood
        rail = edge & ((abs(sep) < 0.016) | (abs(r - 1.024) < 0.013))
        dst[rail] = light

        wing = edge & (sep > 0.033) & (x > 1.06 - 0.44 * y)
        dst[wing] = dark
        dst[wing & (x > 1.09 - 0.44 * y)] = [54, 51, 113]
        # Restore the outer ring only from observed neighbours.
        cx0, cy0, rx0, ry0, sl = d
        tx = cx0 - u * rx0
        ty = cy0 + v * ry0
        q = edge & (x > 1.08 - 0.48 * y) & (pull(valid.astype("f"), tx, ty) > 0.999)
        copy = pull(im, tx, ty).astype("f")
        dst[q] = np.clip(copy[q] * 0.86, 0, 255)
        # Extend exposed gold triangles over the interior of the spandrels.
        t = (
            edge
            & (sep < -0.025)
            & (y > 0.805)
            & (abs(x - 0.334) < 0.14 - (1 - y) * 0.53)
        )
        dst[t] = light * [0.67, 0.92, 1.0]
        dst[edge & (abs(sep) < 0.052) & (abs(sep) > 0.018)] = chocolate
        # Let the lighting at the open ends taper into the inlay.
        distance = cv.distanceTransform(left.astype("uint8"), cv.DIST_L2, 5)
        support = cv.GaussianBlur(valid.astype("f"), (0, 0), 6.0)
        colors = cv.GaussianBlur(
            im.astype("f") * valid[..., None], (0, 0), 6.0
        ) / np.maximum(0.001, support[..., None])
        mean = cv.GaussianBlur(dst.astype("f"), (0, 0), 6.0)
        correction = (
            np.clip(colors - mean, -55, 60)
            * np.maximum(0, 1 - distance / 15)[..., None]
        )
        t = left & (support > 0.01)
        dst[t] = np.clip(dst[t] + correction[t], 0, 255)
    changed = left if n == 6 else left & (r < 1.015)
    smooth = cv.GaussianBlur(dst, (0, 0), 1.14 if n == 6 else 0.7)
    dst[changed] = smooth[changed]
    if n == 6:
        # Feather into intact endpoints on the damaged side only.
        guide = cv.inpaint(im, np.uint8(m), 4, cv.INPAINT_TELEA)
        a = np.clip(distance / 5.0, 0.0, 1.0)[..., None]
        dst[left] = (a * dst + (1 - a) * guide)[left]
    return dst
