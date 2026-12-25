"""Continue aligned border rails; adapt light from observed counterparts only."""

from .border import rails
from .fit import fit, pose, pull, project
import cv2 as cv, numpy as np


def smooth(x, sigma):
    return cv.GaussianBlur(np.float32(x), (0, 0), sigma)


def clamp(a):
    return np.clip(a + 0.5, 0, 255).astype("uint8")


def propagate(color, valid, sigma):
    weight = smooth(valid, sigma)
    return (
        smooth(color * valid[..., None], sigma) / np.maximum(0.0001, weight[..., None]),
        weight,
    )


def symmetry(im, mask, H, u, v, info):
    x, y = np.abs(u), np.abs(v)
    dst = np.zeros_like(u)
    best = np.zeros(u.shape + (3,), np.float32)
    distance = cv.distanceTransform(np.uint8(~mask), cv.DIST_L2, 5)
    X, Y = project(H, u, v)
    target = pull(im, X, Y)
    known = pull(distance, X, Y) > 2
    for idx, (sx, sy) in enumerate([(-1, 1), (1, -1), (-1, -1)]):
        count, score = info["axes_after"][idx]
        if count < 180 or score < 0.29:
            continue
        a, b = project(H, sx * u, sy * v)
        valid = pull(distance, a, b) > 1.5
        donor = pull(im, a, b, cv.INTER_CUBIC).astype("f")
        matched = known & valid
        # The local offsets in highlights differ from the wood-grain contrast.
        error = target.astype("f") - donor
        shade, w = propagate(error, matched, 19)
        residual = np.mean(abs(error - shade), axis=-1)
        shade, w = propagate(error, matched / (1 + (residual / 42) ** 2), 22)
        corrected = donor + np.clip(shade, -105, 105)
        weight = (1 + score) * valid * np.clip(w / 0.014, 0.55, 1.0)
        take = weight > dst
        best[take] = corrected[take]
        dst[take] = weight[take]
    return best, dst


def compact(im, mask, b, zone, H, t, u, v, info):
    x, y = abs(u), abs(v)
    r = x + y
    out = b.astype("f")
    mirror, w = symmetry(im, mask, H, u, v, info)
    X, Y = project(H, u, v)
    photo = pull(im, X, Y).astype("f")
    valid = pull((~mask).astype("f"), X, Y) > 0.999
    # Recover horizontal and vertical trim at the panel vertices.
    if (
        min(
            (valid & (r > 0.78) & (r < 0.955)).sum(),
            (valid & (r > 1) & (r < 1.5)).sum(),
        )
        < 100
    ):
        return out
    red = np.percentile(photo[valid & (r > 0.78) & (r < 0.955)], 18, axis=0)

    # Align the previous inlay to the refined common axes, without using
    # any concealed samples as a source.
    radius = np.clip(float(np.percentile(r[valid], 0.05)) - 0.046, 0.49, 0.67)
    info["insert_radius"] = float(radius)
    from inlay.paint import render, library
    import hashlib, json

    unit = next(
        a
        for a in json.loads((library / "index.json").read_text())
        if a["file"] == t["donor"]
    )
    path = library / unit["file"]
    if hashlib.sha256(path.read_bytes()).hexdigest() != unit["sha"]:
        raise ValueError("Changed inlay")
    center = render(
        cv.imread(str(path)), np.float32(unit["tips"]), u / radius, v / radius
    ).astype("f")
    center = (center - 125) * 0.88 + 132
    tone = photo[valid & (r < 1.5) & (r > 1.0)]
    dark = np.percentile(tone, 7, axis=0)
    light = np.percentile(tone, 94, axis=0)
    warm = np.percentile(tone, 69, axis=0)
    # Straight spandrel rails and continuous strips, separate from reflected texture.
    sep = x - 0.378 * y - 0.236
    wing = r >= 1.01
    out[wing & (sep < 0)] = dark
    out[wing & (sep >= 0)] = warm
    out[wing & (abs(sep) < 0.043)] = dark
    out[wing & (abs(sep) < 0.011)] = light
    out[
        wing & (sep < -0.04) & (y > 0.795) & (abs(x - 0.333) < 0.142 - (1.0 - y) * 0.48)
    ] = light * [0.73, 0.91, 1.0]
    use = (w > 0) & (r > 1.04) & ((x > 0.51) | (y > 0.86))
    out[use] = mirror[use]
    info["counterpart_pixels"] = int((use & zone).sum())
    # Follow the mitres at all four vertices. Estimate the light fillet radius
    # with a trimmed sample of exposed ends on either side of the occlusion.
    probes = np.arange(0.935, 1.045, 0.005)
    f = photo[:, :, 1]

    def peak(select):
        pick = valid & select & (abs(r - 1) < 0.11)
        rr = r[pick]
        sample = f[pick]
        if len(rr) < 150:
            return 0.99
        means = [
            (
                np.median(sample[abs(rr - q) < 0.009])
                if (abs(rr - q) < 0.009).sum() > 12
                else 0
            )
            for q in probes
        ]
        return float(probes[np.argmax(means)])

    side = peak(x > 0.55)
    tip = peak(x < 0.22)
    info["fillets"] = [side, tip]
    rho = x / side + y / tip
    rail = (rho < 1.082) & (x > 0.404)
    out[rail] = dark
    # Borrow wood parallel to the angular frame where glare would spill over.
    stripe = (rho < 1.225) & (sep > 0.039) & (x < 0.743) & (x > 0.4) & (rho > 1.07)
    donor = out.copy()
    # Normalised fill from adjacent veneer, excluding the dark edge.
    grain = (
        (rho > 1.17)
        & (rho < 1.36)
        & (sep > 0.065)
        & (x < 0.82)
        & (x > 0.46)
        & (out[:, :, 1] > 86)
    )
    veneer, conf = propagate(donor, grain, 13)
    usewood = stripe & (conf > 0.015)
    out[usewood] = veneer[usewood] + 0.18 * (donor[usewood] - veneer[usewood])
    use[usewood] = False
    out[(rho < 1.22) & (rho > 1.018) & (sep < -0.029) & (y < 0.817)] = dark
    out[(rho < 1.15) & (x < 0.42) & (y < 0.79) & (rho > 1.015)] = dark
    out[(rho < 1.19) & (rho > 1.02) & (abs(sep) < 0.045)] = dark
    out[(rho < 1.19) & (rho > 1.02) & (abs(sep) < 0.012)] = light
    out[(rho > 1.018) & (rho < 1.25) & (abs(sep) < 0.013)] = light
    # Where both flanks carry a gold triangle, continue the flat face
    # to its measured edge. Limit the fill to the interior of the black rail.
    tri = (sep < -0.045) & (rho > 1.035) & (y < 0.95) & (x > 0.128) & (x < 0.54)
    out[tri] = dark
    gold = tri & (y > 0.826) & (abs(x - 0.331) < 0.185 - (1.0 - y) * 0.52)
    out[gold] = light * [0.73, 0.91, 1.0]
    out[rho <= 1.018] = light
    out[rho < 0.982] = red
    out[(rho < 0.982) & (np.minimum(x, y) < 0.006)] = 0.77 * red + 0.23 * light
    out[abs(r - radius - 0.064) < 0.010] = light
    out[abs(r - radius - 0.033) < 0.019] = dark
    out[r < radius] = center[r < radius]
    out[abs(r - radius) < 0.009] = light
    # Low-frequency illumination from exposed veneer, preserving high frequencies.
    offset, conf = propagate(photo - red, valid & (rho > 0.77) & (rho < 0.963), 38.0)
    z = rho < 1.06
    out[z] += (
        np.clip(offset[z], -27, 99)
        * np.minimum(conf[z, None] / 0.083, 0.94)
        * np.clip((r[z, None] - 0.33) * 1.55, 0, 0.84)
    )
    rng = np.random.default_rng(133)
    texture = cv.resize(
        rng.normal(size=(out.shape[0] // 2, out.shape[1] // 13)).astype("f"),
        r.shape[::-1],
    )
    out[z] += texture[z, None] * 4
    bl = smooth(out, 0.95)
    inside = zone & (~use | z | tri | rail)
    out[inside] = bl[inside]
    # Suppress patch edges inside wedge faces while keeping measured rails sharp.
    wedge = (abs(sep) > 0.055) & (rho > 1.094) & (rho < 1.29) & (x > 0.45) & (x < 0.82)
    out[wedge] = smooth(out, 1.6)[wedge]
    return out


def cap(im, mask, b, zone, H, u, v, out, info):
    # If an ivory-coloured triangular end meets the gap, complete its paired
    # kite from the visible half around the local vertical axis.
    x, y = abs(u), abs(v)
    f = (~zone) & (x < 0.84) & (x > 0.45) & (y < 0.23)
    dist = cv.distanceTransform(np.uint8(~zone), cv.DIST_L2, 5)
    white = (b.min(2) > 145) & ((b.max(2).astype(float) - b.min(2)) < 59)
    pts = f & white & (dist < 14)
    if pts.sum() < 40 or not ((u[pts] < 0).any() and (u[pts] > 0).any()):
        return
    offset = np.percentile(x[pts], 3)
    width = np.clip(np.percentile(y[pts], 96), 0.06, 0.24)
    if offset < 0.475 or offset > 0.805 or width < 0.125:
        return
    tx = offset + (offset - x) * 1.08
    accepted = np.zeros_like(zone)
    for sign in [1, -1]:
        for j in [1, -1]:
            X, Y = project(H, np.sign(u) * sign * tx, j * v)
            t = (
                zone
                & ~accepted
                & (x < offset + 0.001)
                & (x > offset - width * 0.65)
                & (y < width * 1.055)
                & (pull(np.float32(~mask), X, Y) > 0.999)
            )
            if not t.any():
                continue
            src = pull(im, X, Y, cv.INTER_CUBIC)
            light = (src.min(2) > 140) & ((src.max(2).astype(float) - src.min(2)) < 66)
            light &= (tx + y < 0.786) & (x > offset - 0.09)
            out[t & light] = src[t & light] * 0.956
            accepted |= t & light
    info["kite_extension"] = int(accepted.sum())
    if accepted.any():
        blur = cv.dilate(np.uint8(accepted), np.ones((3, 3), "uint8")) > 0
        out[blur] = smooth(out, 0.77)[blur]


def blend(out, base, zone, radius):
    # Solve for a screened smooth colour offset with fixed boundary samples.
    avg = base.astype("f")
    distance = cv.distanceTransform(zone.astype("uint8"), cv.DIST_L2, 5)
    y, x = np.nonzero(zone & (distance <= 1.01))
    total = np.zeros_like(out)
    n = np.zeros_like(distance)
    for i, j in [(1, 0), (-1, 0), (0, 1), (0, -1)]:
        ok = ~zone[y + i, x + j]
        yy, xx = y[ok], x[ok]
        total[yy, xx] += avg[yy + i, xx + j] - out[yy, xx]
        n[yy, xx] += 1
    total /= np.maximum(1, n[..., None])
    for sigma, strength in [(radius, 0.59), (4, 0.74), (1.2, 0.7)]:
        f, w = propagate(total, n > 0, sigma)
        field = f * np.exp(-distance[..., None] / (sigma * 1.6)) * strength
        out[zone] += field[zone]
        total[n > 0] -= field[n > 0]
    return out


def propose(im, mask, before, region, t, info):
    im = im.copy()
    im[mask] = 127
    H = fit(im, mask, t, info)
    x, y, w, h = cv.boundingRect(np.uint8(region))
    if x < 2 or y < 2 or x + w >= mask.shape[1] - 1 or y + h >= mask.shape[0] - 1:
        return before
    box = np.s_[
        max(0, y - 48) : min(im.shape[0], y + h + 48),
        max(0, x - 48) : min(im.shape[1], x + w + 48),
    ]
    b = before[box]
    zone = region[box]
    Y, X = np.mgrid[box].astype("f")
    u, v = project(np.linalg.inv(H), X, Y)
    if max(c[1] for c in info["axes_after"]) < 0.28:
        return before
    if t["side_count"] == 6:
        if info["axes_after"][0][1] < 0.48:
            return before
        out = compact(im, mask, b, zone, H, t, u, v, info)
    else:
        out = b.astype("f")
        rails(im, mask, zone, H, u, v, out, info)
        cap(im, mask, b, zone, H, u, v, out, info)
    out = blend(out, b, zone, 11)
    target = before.copy()
    target[box][zone] = clamp(out[zone])
    return target
