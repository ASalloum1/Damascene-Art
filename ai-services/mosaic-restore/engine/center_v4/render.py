"""Facet construction in the rectified plane; supersampled back to the camera."""

from .geometry import *


def rotate(p, t):
    c, s = np.cos(t), np.sin(t)
    return np.asarray(p) @ np.array([[c, s], [-s, c]])


def facets(desc, n):
    rng = np.random.default_rng(cfg["seed"])
    size = 420
    image = np.zeros((4 * size + 1, 4 * size + 1, 3), "f")

    def put(vertices, t, tone):
        pts = np.rint(rotate(vertices, t) * size + 2 * size).astype("int32")
        cv.fillConvexPoly(image, pts, tuple((tone + rng.normal(0, 3.8)).tolist()))

    if desc["mode"] == "triangular":
        dark, gold = np.array(desc["tones"])
        gold = gold * 1.04
        image[:] = dark
        R = desc["radius"]
        a, b, m, d, e, f, l, r = triangle_points()
        g = polar(2 - np.sqrt(3), 0)
        nxt = rotate(g, np.pi / 6)
        for t in desc["phase"] + np.arange(n) * 2 * np.pi / n:
            for vertices, tone in [
                ([a, l, m], dark),
                ([m, l, r], gold),
                ([b, m, r], dark),
                ([a, m, d], gold),
                ([m, b, e], gold),
                ([d, m, e], dark),
                ([d, e, f], gold),
                ([a, f, f * [1, -1]], dark),
                ([g, f, f * [1, -1]], gold),
                ([g, nxt, f], dark),
            ]:
                put(np.array(vertices) * R, t, tone)
        for i, t in enumerate(desc["phase"] + np.arange(n) * 2 * np.pi / n):
            put(np.array([g, nxt, [0, 0]]) * R, t, [dark, gold][i % 2])
    else:
        dark, edge, outer = np.array(desc["tones"])
        dark = np.minimum(outer, dark) * 0.84
        image[:] = dark
        u, s, w = desc["inner"], desc["pitch"], desc["stroke"]

        def star(radius):
            aa = np.arange(2 * n) * np.pi / n
            return polar(
                np.where(
                    np.arange(2 * n) % 2 == 0,
                    radius,
                    radius / (np.cos(np.pi / n) - s * np.sin(np.pi / n)),
                ),
                aa,
            )

        def cap(u):
            outer = u + 3 * w
            beta = np.arctan(
                (outer - u) / (u * np.tan(np.pi / n) + outer * desc["slope"])
            )
            theta = (
                np.arange(n)[:, None] * 2 * np.pi / n
                + np.array([0, beta, np.pi / n, 2 * np.pi / n - beta])
            ).ravel()
            rr = np.tile(
                [
                    u,
                    u / (np.cos(beta) - desc["slope"] * np.sin(beta)),
                    outer * np.cos(np.pi / n),
                    u / (np.cos(beta) - desc["slope"] * np.sin(beta)),
                ],
                n,
            )
            return polar(rr, theta)

        s = desc["slope"]
        for offset, tone in [(0.55, edge), (-0.55, dark)]:
            p = rotate(cap(desc["valley"] + offset * w), desc["phase"])
            cv.fillPoly(image, [np.int32(np.rint(p * size + 2 * size))], tuple(tone))
        s = desc["pitch"]
        for inset, tone in [(0.48, edge), (-0.52, dark), (-1.32, edge), (-2.03, dark)]:
            p = rotate(star(u + inset * w), desc["phase"])
            cv.fillPoly(image, [np.int32(np.rint(p * size + 2 * size))], tuple(tone))
        gold, red = np.array(desc["accents"])
        gold = gold * 1.07
        ring = star(u - 2.7 * w)
        a, b, c = ring[:3]
        j = polar(0.67 * u, np.pi / n)
        q = polar(0.40 * u, 0)
        r = rotate(q, 2 * np.pi / n)
        for t in desc["phase"] + np.arange(n) * 2 * np.pi / n:
            for vs, tone in [
                ([a, b, j], gold),
                ([b, c, j], gold * 0.92),
                ([a, j, q], dark),
                ([q, j, r], edge),
                ([q, r, [0, 0]], red),
            ]:
                put(vs, t, tone)
        for i, t in enumerate(desc["phase"] + np.arange(n) * 2 * np.pi / n):
            put([q * 0.84, r * 0.84, [0, 0]], t, [dark, gold][i % 2])
    # Small correlated grain at two scales and a little variation between pieces.
    for scale, amp in ((42, 3.0), (300, 6.0), (700, 5.0)):
        image += (
            amp
            * cv.resize(
                rng.standard_normal((scale, scale * 2)).astype("f"),
                image.shape[:2],
                interpolation=cv.INTER_CUBIC,
            )[:, :, None]
        )
    return np.uint8(np.clip(image, 0, 255)), np.array(
        [[size, 0, 2 * size], [0, size, 2 * size], [0, 0, 1.0]]
    )


def radial_uv(xy, inv, desc, n):
    uv = project(inv, xy)
    angle = np.arctan2(uv[:, 1], uv[:, 0]) - desc["phase"]
    d = (angle + np.pi / n) % (2 * np.pi / n) - np.pi / n
    radius = np.linalg.norm(uv, axis=1)
    if desc["mode"] == "triangular":
        inset = desc["radius"] * np.cos(np.pi / n) - radius * np.cos(
            np.pi / n - np.abs(d)
        )
    else:
        inset = desc["valley"] - radius * (
            np.cos(d) - desc["slope"] * np.abs(np.sin(d))
        )
        inset = np.minimum(
            inset,
            desc["valley"]
            + 3 * desc["stroke"]
            - radius * (np.cos(d) + np.tan(np.pi / n) * abs(np.sin(d))),
        )
    return uv, radius, inset


def paint(photo, mask, old, H, n, desc, region):
    inv = np.linalg.inv(H)
    xy = np.float32(np.c_[np.where(region)[::-1]])
    uv, radius, inset = radial_uv(xy, inv, desc, n)
    atlas, A = facets(desc, n)
    # Approximate native optical softness in plane coordinates.
    jac = H[:2, :2] - np.outer(H[:2, 2], H[2, :2])
    pixel_scale = float(np.sqrt(abs(np.linalg.det(jac))))
    atlas = cv.GaussianBlur(atlas, (0, 0), max(1.0, 420 * 0.81 / pixel_scale))
    colors = sample(atlas, A, uv).astype("f")
    result = old.copy()
    exterior = old[region].copy()
    # Only use repeated visible parts for the narrow collar outside the new polygon.
    ok = cv.erode(
        np.uint8(~mask),
        np.ones((5, 5), "uint8"),
        borderType=cv.BORDER_CONSTANT,
        borderValue=0,
    )
    tri = desc["mode"] == "triangular"
    if tri:
        inset += 0.026
    else:
        inset += 0.024
    missing = inset < 0.052
    if not missing.any():
        result[region] = np.uint8(np.clip(colors + 0.5, 0, 255))
        return result
    values = []
    weights = []
    for i in range(1, 2 * n):
        q = uv[missing]
        if i >= n:
            q = rotate(q * [1, -1], 2 * desc["phase"])
        pts = rotate(q, i * 2 * np.pi / n)
        visible = sample(ok.astype("f"), H, pts) > 0.999
        values.append(sample(photo, H, pts).astype("f"))
        weights.append(visible)
    ok = np.stack(weights)
    values = np.stack(values)
    count = ok.sum(0)
    # Medoid selection avoids averaging different edges.
    avg = (values * ok[..., None]).sum(0) / np.maximum(count[:, None], 1)
    cost = np.abs(values - avg).mean(2) + 1000 * (~ok)
    if not tri:
        # Prefer a single, well-supported neighbour for each sector to avoid
        # alternating between shifted donors at every high-contrast stripe.
        angle = np.arctan2(uv[missing, 1], uv[missing, 0]) - desc["phase"]
        group = np.floor(angle * n / (2 * np.pi)).astype(int) % n
        for k in np.unique(group):
            use = group == k
            rank = ok[:, use].sum(1) / use.sum()
            cost[:, use] = (
                0.03 * cost[:, use]
                + 1000 * (~ok[:, use])
                - 90 * rank[:, None]
                - np.linspace(0, 2, len(ok))[:, None]
            )
    value = values[cost.argmin(0), np.arange(len(count))]
    v = exterior[missing]
    v[count > 0] = value[count > 0]
    if tri:
        mix = np.clip((inset[missing] + 0.11) / 0.09, 0, 1)
        v = v * mix[:, None] + exterior[missing] * (1 - mix[:, None])
    exterior[missing] = v
    w = np.clip(inset * pixel_scale / 4.0 + 0.5, 0, 1)
    w[np.flatnonzero(missing)[count == 0]] = 1
    result[region] = np.uint8(
        np.clip(exterior * (1 - w[:, None]) + colors * w[:, None] + 0.5, 0, 255)
    )
    return result
