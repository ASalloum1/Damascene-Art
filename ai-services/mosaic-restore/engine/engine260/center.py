"""Aesthetic center when an inferred outline and repeated inlays are both supported."""

import cv2 as cv, numpy as np
from auto_rotation import xy
from scipy.optimize import differential_evolution


def flower(o, known, H):
    r = np.indices((900, 900))[::-1].transpose(1, 2, 0) - 450
    uv = cv.perspectiveTransform(np.float32(r / 500), H)
    im = cv.remap(o, uv, None, 1)
    ok = cv.remap(np.float32(known), uv, None, 1) > 0.999
    b, g, red = cv.split(im.astype("f"))
    gold = (g > 115) & (red - b > 55) & (g - b > 29) & ok
    z = cv.morphologyEx(np.uint8(gold), cv.MORPH_CLOSE, np.ones((9, 9), "uint8"))
    _, lab, stat, c = cv.connectedComponentsWithStats(z)
    candidates = []
    for i, (x, y, w, h, area) in enumerate(stat):
        if not (
            32 < min(w, h)
            and max(w, h) < 86
            and 0.71 < w / h < 1.4
            and area > 0.33 * w * h
        ):
            continue
        pos = c[i]
        radius = np.linalg.norm(pos - 450) / 500
        if not 0.48 < radius < 0.86:
            continue
        half = round(0.55 * max(w, h))
        u, v = np.rint(pos).astype(int)
        if (
            min(u, v, 899 - u, 899 - v) < half
            or not ok[v - half : v + half + 1, u - half : u + half + 1].all()
        ):
            continue
        patch = g[v - half : v + half + 1, u - half : u + half + 1]
        symmetry = np.corrcoef(patch.ravel(), np.rot90(patch).ravel())[0, 1]
        if symmetry > 0.36:
            candidates.append((symmetry, pos, half, radius))
    if len(candidates) < 2:
        return
    top = max(candidates, key=lambda k: k[0])
    if not any(
        0.0 < np.linalg.norm(t[1] - top[1]) and abs(t[3] - top[3]) < 0.045
        for t in candidates
    ):
        return
    return top


def design(o, m, owner, geo, report, out, labels):
    pose = report.get("pose")
    if not pose or pose.get("order") != 8 or pose.get("sector_votes", 0) < 5:
        return {}
    H = np.array(geo["log"]["orientation"])
    known = (owner == 1) & ~m
    pt = np.rint(H[:2, 2]).astype(int)
    cc = cv.connectedComponents(np.uint8(m & (owner == 1)))[1]
    k = cc[pt[1], pt[0]]
    if not k:
        return {}
    zone = cc == k
    y, x = np.where(zone)
    uv = xy(np.c_[x, y], np.linalg.inv(H))
    if np.max(np.linalg.norm(uv, axis=1)) > 0.26:
        return {}
    chosen = flower(o, known, H)
    if chosen is None:
        return {}
    quality, pos, half, _ = chosen
    start = (
        pose["tip_radius"]
        * np.linalg.norm(np.array(pose["plane_px"])[:2, 0])
        / np.linalg.norm(H[:2, 0])
    )

    # Locate light trim by its signed contrast along the surviving parts of the radial outline.
    def vertices(p):
        rad, inset, angle, dx, dy = p
        t = np.arange(16) * np.pi / 8 + angle
        return np.c_[np.cos(t), np.sin(t)] * np.tile([rad, rad * inset], 8)[:, None] + [
            dx,
            dy,
        ]

    gray = cv.cvtColor(o, 6)
    visible = cv.erode(np.uint8(known), np.ones((3, 3), "uint8"))

    def cost(p):
        a = xy(vertices(p), H)
        e = np.roll(a, -1, axis=0) - a
        normal = np.c_[-e[:, 1], e[:, 0]] / np.linalg.norm(e, axis=1)[:, None]
        samples = a + np.linspace(0.05, 0.95, 24)[:, None, None] * e
        q = np.float32(
            samples[None] + np.array([0, 3, -3])[:, None, None, None] * normal
        ).reshape(3, -1, 2)
        value = cv.remap(gray, q, None, 1).astype("f")
        ok = cv.remap(visible, q, None, 0).all(0)
        if ok.sum() < 40:
            return 0
        return (
            -(value[0] - 0.5 * (value[1] + value[2]))[ok].sum()
            / max(80, ok.sum()) ** 0.65
        )

    best = differential_evolution(
        cost,
        [
            (start * 0.63, start * 0.90),
            (0.62, 0.85),
            (
                pose["phase_rad"] + np.pi / 8 - 0.08,
                pose["phase_rad"] + np.pi / 8 + 0.08,
            ),
            (-0.016, 0.016),
            (-0.016, 0.016),
        ],
        seed=12,
        popsize=7,
        maxiter=32,
        polish=False,
    )
    if best.fun > -140:
        return dict(reason="insufficient outline support")
    rad, inset, angle, dx, dy = best.x
    local = uv - [dx, dy]
    # Get a visible, dark reddish wooden ground in the surrounding ornament.
    rho = np.linspace(rad * 1.12, rad * 2.8, 120)
    t = np.arange(8) * np.pi / 4 + pose["phase_rad"]
    points = np.float32(rho[:, None, None] * np.c_[np.cos(t), np.sin(t)] + [dx, dy])
    q = cv.perspectiveTransform(points, H)
    wood = cv.remap(o, q, None, 1).astype("f")
    b, g, r = cv.split(wood)
    score = cv.GaussianBlur(
        np.float32((r - b) * ((r > 36) & (r < 137) & (g < 50))), (1, 11), 2
    )
    if score.max() < 29:
        return {}
    i, j = np.unravel_index(score.argmax(), score.shape)
    src = points[i, j]
    sample_uv = xy(src + 0.13 * local, H).reshape(-1, 1, 2)
    if len(y) >= 32767:
        return {}
    clean = cv.remap(visible, sample_uv, None, 0).ravel() > 0
    base = cv.remap(o, sample_uv, None, 1)[:, 0]
    if clean.mean() < 0.6:
        return {}
    base[~clean] = np.median(base[clean], 0)
    # Copy only the flower, leaving out the frame of the donor.
    size = rad * inset * 0.78
    norm = local / size
    sc = xy((pos - 450 + norm * half * 0.91) / 500, H).reshape(-1, 1, 2)
    petal = cv.remap(o, sc, None, cv.INTER_CUBIC)[:, 0]
    px, py = np.abs(norm.T)
    shape = np.maximum(np.maximum(px, py), np.minimum(px, py) * 2.02)
    mix = np.clip((1.015 - shape) * 13, 0, 1)
    if not cv.remap(visible, sc, None, 0).ravel()[mix > 0].all():
        return {}
    sel = (g < 32) & (r > 32) & (r < 100) & (r - b > 22)
    if np.count_nonzero(sel) < 5:
        return {}
    pigment = np.median(wood[sel], 0)
    base = (
        pigment * 0.84 + np.clip(base.astype("f") - np.median(base, 0), -17, 17) * 0.52
    )
    colors = base + (petal - base) * mix[:, None]
    # Keep real pixels intact. Draw the fitted border at subpixel resolution inside the hole.
    poly = xy(vertices(best.x), H)
    lo = np.floor(poly.min(0) - 7).astype(int)
    w, h = np.ceil(poly.max(0) - lo + 7).astype(int)
    matte = np.zeros((h * 4, w * 4), "uint8")
    cv.polylines(
        matte,
        [np.int32(np.rint((poly - lo) * 4 + 1.5))],
        True,
        255,
        max(3, round(0.021 * np.sqrt(abs(np.linalg.det(H[:2, :2]))))),
        16,
    )
    matte = cv.resize(matte, (w, h), interpolation=cv.INTER_AREA)
    u, v = x - lo[0], y - lo[1]
    ok = (u >= 0) & (u < w) & (v >= 0) & (v < h)
    alpha = np.zeros((len(x), 1))
    alpha[ok, 0] = matte[v[ok], u[ok]] / 255.0
    paint = np.percentile(o[known], 95, axis=0)
    out[zone] = np.clip(np.round(colors * (1 - alpha) + paint * alpha), 0, 255).astype(
        "uint8"
    )
    labels[zone] = 700
    return dict(
        aesthetic_only=True,
        donor=xy([(pos - 450) / 500], H)[0],
        symmetry=quality,
        outline=poly,
        fit=-best.fun,
    )
