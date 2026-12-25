"""Look for paired intact diamond motifs bracketing an obscured center on a long lid."""

import cv2 as cv, numpy as np


def repeats(a, m, t, field, f, donors):
    w, h = f["rectified_size"]
    if max(h, w) < 2.1 * min(h, w) or min(h, w) < 125 or not donors:
        return
    H = np.array(f["image_to_face"])
    if w > h:
        H = H[[1, 0, 2]]
        w, h = h, w
    # Search in a common coordinate scale. Final colours are sampled at native resolution.
    H = np.diag([280 / w, 280 / w, 1]) @ H
    h = round(h * 280 / w)
    w = 280
    if h > 1600:
        return

    def warp(v):
        return cv.warpPerspective(v, H, (w, h))

    ok = warp(np.float32(field & ~m)) > 0.9999
    gray = warp(cv.cvtColor(a, cv.COLOR_BGR2GRAY)).astype("f")
    loss = warp(np.float32(t)) > 0.5
    if not loss[h // 2, w // 2]:
        return
    hp = cv.GaussianBlur(gray, (0, 0), 1) - cv.GaussianBlur(gray, (0, 0), 5)

    def center(lo, hi):
        best = None
        for y in range(max(82, lo), min(h - 82, hi), 8):
            b = hp[y - 60 : y + 61, 80:201]
            if ok[y - 60 : y + 61, 80:201].mean() < 0.99:
                continue
            zone = hp[y - 80 : y + 81, 60:221]
            q, score, p, z = cv.minMaxLoc(
                cv.matchTemplate(zone, b[::-1, ::-1], cv.TM_CCOEFF_NORMED)
            )
            if best is None or score > best[0]:
                best = (score, 130 + z[0] * 0.5, y - 10 + z[1] * 0.5)
        return best

    up = center(60, int(0.33 * h))
    down = center(int(0.67 * h), h - 60)
    if not up or not down or min(up[0], down[0]) < 0.45:
        return
    cx, cy = np.mean([up[1:], down[1:]], axis=0)
    if abs(cy - h * 0.5) > 0.045 * h or abs(up[1] - down[1]) > 9:
        return
    # Require parallel diagonal edges in both complete units and a matching visible tip.
    seg = cv.createLineSegmentDetector().detect(np.uint8(gray))[0]
    if seg is None:
        return
    q = seg[:, 0].reshape(-1, 2, 2)
    d = np.abs(q[:, 0] - q[:, 1])
    q = q[(abs(d[:, 0] - d[:, 1]) < 0.15 * d.sum(1)) & (d.sum(1) > 16)]

    def edges(x, y):
        radius = abs(q - [x, y]).sum(2).mean(1)
        return radius[(radius > 43) & (radius < 76)]

    z = edges(cx, cy)
    if len(z) < 3:
        return
    radius = float(np.percentile(z, 85))
    if not 49 < radius < 74:
        return
    points = np.float32(np.column_stack(np.where(t)[::-1]))
    coords = cv.perspectiveTransform(points[:, None], H)[:, 0]
    diff = coords - [cx, cy]
    dist = abs(diff).sum(1)
    # Independent intact motifs must agree after scaling; check the visible diamond tip too.
    yy, xx = np.mgrid[-75:76, -75:76].astype("f")
    ring = abs(xx) + abs(yy)

    def patch(x, y, r):
        return cv.remap(hp, x + xx * r / radius, y + yy * r / radius, cv.INTER_LINEAR)

    def corr(u, v, sel):
        x = u[sel]
        y = v[sel]
        return float(x @ y / max(1, np.linalg.norm(x) * np.linalg.norm(y)))

    templates = []
    for score, x, y in (up, down):
        sample = edges(x, y)
        if len(sample) < 6:
            return
        r = float(np.percentile(sample, 90))
        templates.append((patch(x, y, r), x, y, r))
    agreement = corr(templates[0][0], templates[1][0], ring <= radius)
    if agreement < 0.4:
        return
    visible = (
        (cv.remap(ok.astype("f"), xx + cx, yy + cy, cv.INTER_LINEAR) > 0.999)
        & (ring <= radius + 1)
        & (ring > radius - 17)
    )
    if visible.sum() < 90:
        return
    ref = patch(cx, cy, radius)
    choices = []
    for _, x, y, r in templates:
        for scale in np.arange(0.93, 1.08, 0.015):
            c = corr(ref, patch(x, y, r * scale), visible)
            choices.append((c, x, y, r * scale))
    c, x, y, r = max(choices)
    if c < 0.35:
        return
    uv = cv.perspectiveTransform(
        np.float32(diff * r / radius + [x, y])[:, None], np.linalg.inv(H)
    )

    def read(b, grid):
        return np.concatenate(
            [
                cv.remap(b, q, None, cv.INTER_LINEAR)[:, 0]
                for q in np.array_split(grid, 1 + len(grid) // 25000)
            ]
        )

    safe = read(np.float32(field & ~m), uv) > 0.9999
    inner = dist <= radius + 2
    if not safe[inner].all():
        return
    unit = read(a, uv)
    result = a.copy()
    use = np.zeros_like(t)
    for name, pix, avail, confidence in sorted(donors, key=lambda v: v[-1]):
        if confidence < 0.45:
            continue
        result[avail] = pix[avail]
        use |= avail
    colors = result[t]
    colors[inner] = unit[inner]
    result[t] = colors
    use[t] |= inner
    # Fill small orphaned background wedges between the unit and the intact tips
    # only if there is a uniform, visible wood field next to the diamond.
    missing = ~use[t]
    band = (np.abs(diff[:, 0]) + 0.41 * np.abs(diff[:, 1]) < radius * 0.99) & (
        np.abs(diff[:, 1]) < 1.53 * radius
    )
    need = missing & band
    if need.any():
        X, Y = np.meshgrid(np.arange(w) - cx, np.arange(h) - cy)
        region = (
            (np.abs(X) + np.abs(Y) > radius + 9)
            & (np.abs(X) + 0.41 * np.abs(Y) < radius - 3)
            & (abs(Y) < radius * 1.35)
        )
        clean = cv.erode(np.uint8(ok), np.ones((9, 9), "uint8")) > 0
        std = np.sqrt(
            np.maximum(0, cv.blur(gray**2, (9, 9)) - cv.blur(gray, (9, 9)) ** 2)
        )
        good = region & clean & (std < 7)
        if good.sum() >= 12:
            var = np.where(good, std, 1e5)
            v, u = np.unravel_index(var.argmin(), var.shape)
            offset = np.abs(diff[need] % 12 - 6) - 3
            points = cv.perspectiveTransform(
                np.float32(offset + [u, v])[:, None], np.linalg.inv(H)
            )
            if np.all(read(np.float32(field & ~m), points) > 0.9999):
                colors = result[t]
                colors[need] = read(a, points)
                result[t] = colors
                use[t] |= need
    if use.sum() < 0.9 * t.sum():
        return
    yield result, use, dict(
        estimated_wood_pixels=int((need & use[t]).sum()),
        centers=[up, down],
        target=[cx, cy],
        radius=radius,
        replica_agreement=agreement,
        visible_tip=c,
        estimated=True,
    )
