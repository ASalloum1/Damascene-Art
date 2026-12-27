"""Transfers between visible areas within each detected plane. No reference images."""

import cv2 as cv
import numpy as np
from .geometry import require
from dual_face.reflection import mirrors
from auto_face import polygon


def atlas(q):
    W = 1200
    H = int(
        np.clip(
            round(W * np.linalg.norm(q[0] - q[3]) / np.linalg.norm(q[2] - q[3])),
            100,
            1500,
        )
    )
    T = cv.getPerspectiveTransform(
        q, np.float32([[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]])
    )
    return T, W, H


def sample(image, u, v, method):
    # OpenCV limits either remap dimension to signed 16-bit coordinates.
    return np.concatenate(
        [
            cv.remap(image, u[i : i + 30000], v[i : i + 30000], method)
            for i in range(0, len(u), 30000)
        ]
    )


def reflected_front(s, m, q, target):
    T, W, H = atlas(q)
    valid = polygon(m.shape, q) & ~m
    img = cv.warpPerspective(s, T, (W, H))
    known = cv.warpPerspective(valid.astype("f"), T, (W, H)) > 0.999
    known = cv.erode(known.astype("uint8"), np.ones((7, 7), "uint8")) > 0
    g = cv.cvtColor(img, cv.COLOR_BGR2GRAY).astype("f")
    # Exclude the thin seam at the top. Test horizontal rails on each half
    # independently of the selected left/right shift.
    g -= cv.GaussianBlur(g, (0, 0), 4)
    yy, xx = np.where(known & (np.arange(W) < W * 0.49))
    subset = (xx > W * 0.035) & (yy > H * 0.22) & (yy < H - 5)
    y, x = yy[subset], xx[subset]
    require(len(x) > 500, "Insufficient wall checks")
    trials = []
    for dx in range(-16, 17, 2):
        for dy in range(-3, 4):
            u, v = W - 1 - x + dx, y + dy
            ok = known[v, u]
            if ok.sum() < 500:
                continue
            checks = []
            for test in (False, True):
                use = ok & (((x // 30) % 2 == 1) == test)
                if use.sum() < 120:
                    break
                p, r = g[y[use], x[use]], g[v[use], u[use]]
                if min(p.std(), r.std()) < 4:
                    break
                checks.append(float(np.corrcoef(p, r)[0, 1]))
            if len(checks) == 2:
                trials.append(
                    (checks[0] - 0.003 * abs(dx) - 0.008 * abs(dy), checks, dx, dy)
                )
    require(trials, "No supported front alignment")
    _, scores, dx, dy = max(trials)
    require(min(scores) > 0.34, "Weak front symmetry")
    Y, X = np.where(target)
    pts = cv.perspectiveTransform(np.float32(np.c_[X, Y])[None], T)[0]
    pts[:, 1] += np.where(pts[:, 0] < W / 2, dy, -dy)
    pts[:, 0] = W - 1 - pts[:, 0] + dx
    uv = cv.perspectiveTransform(pts[None], np.linalg.inv(T))[0]
    u, v = uv.T
    ok = sample(valid.astype("f"), u, v, cv.INTER_LINEAR).ravel() > 0.999
    require(ok.all(), "Front reflection overlaps a mask")
    raw = sample(s, u, v, cv.INTER_LINEAR).reshape(-1, 3)
    sharp = (
        sample(
            cv.erode(valid.astype("uint8"), np.ones((5, 5), "uint8")).astype("f"),
            u,
            v,
            cv.INTER_LINEAR,
        ).ravel()
        > 0.999
    )
    raw[sharp] = sample(s, u, v, cv.INTER_CUBIC).reshape(-1, 3)[sharp]
    # Smooth exposure field from paired visible wood on both sides.
    left = known[:, : W // 2] & known[:, ::-1][:, : W // 2]
    ay, ax = np.where(left)
    use = (ay > H * 0.20) & (ay < H - 4) & (ax > W * 0.02)
    diff = img[ay[use], ax[use]].astype("f") - img[ay[use], W - 1 - ax[use]]
    t = 1 - 2 * ax[use] / W
    require(len(t) > 250, "Insufficient wood support")
    slope = np.clip(np.sum(t[:, None] * diff, axis=0) / (np.sum(t * t) + 1), -45, 45)
    values = raw + (2 * pts[:, 0:1] / W - 1) * slope
    # Estimate slow exposure differences on the visible outer ring only.
    ref = (
        np.linalg.inv(T)
        @ np.array(
            [
                [-1, 0, W - 1 + dx],
                [0, 1, dy if np.median(pts[:, 0]) > W / 2 else -dy],
                [0, 0, 1.0],
            ]
        )
        @ T
    )
    ring = (cv.dilate(target.astype("uint8"), np.ones((13, 13), "uint8")) > 0) & valid
    ry, rxx = np.where(ring)
    refuv = cv.perspectiveTransform(np.float32(np.c_[rxx, ry])[None], ref)[0]
    ru, rv = refuv.T
    keep = sample(valid.astype("f"), ru, rv, cv.INTER_LINEAR).ravel() > 0.999
    residual = s[ry, rxx].astype("f") - sample(s, ru, rv, cv.INTER_LINEAR).reshape(
        -1, 3
    )
    residual -= (
        1
        - 2
        * cv.perspectiveTransform(np.float32(np.c_[rxx, ry])[None], T)[0, :, 0:1]
        / W
    ) * slope
    bx, by, bw, bh = cv.boundingRect(np.uint8(target | ring))
    buf = np.zeros((bh, bw, 4), "f")
    buf[ry[keep] - by, rxx[keep] - bx, :3] = np.clip(residual[keep], -36, 36)
    buf[ry[keep] - by, rxx[keep] - bx, 3] = 1
    field = cv.GaussianBlur(buf, (0, 0), max(3.0, 0.10 * bh))[Y - by, X - bx]
    values += field[:, :3] / (field[:, 3:] + 0.025)
    return np.uint8(np.clip(values, 0, 255)), dict(
        correlation=scores, dx=dx, dy=dy, illumination=slope.tolist()
    )


def strokes(gray, valid, x0, x1, y0, y1):
    """Locate two supported slants ending in an occluded vertex."""
    lines = cv.createLineSegmentDetector(0).detect(gray)[0]
    require(lines is not None, "No strip segments")
    h, w = gray.shape
    slopes = [[], []]
    for x, y, u, v in lines[:, 0, :]:
        if x > u:
            x, y, u, v = u, v, x, y
        if u - x < 0.10 * w or x < w * 0.43 or u < x0 - 0.065 * w or u > x1:
            continue
        slope = (v - y) / (u - x)
        if not 0.11 < abs(slope) < 0.9 or not y0 < v < y1:
            continue
        samples = np.linspace([x, y], [u, v], 80).round().astype(int)
        if valid[samples[:, 1], samples[:, 0]].mean() < 0.92:
            continue
        slopes[int(slope < 0)].append(
            (float(u - x), float(slope), float(y - x * slope))
        )
    require(all(slopes), "No visible paired strips")
    _, a, b = max(slopes[0])
    _, c, d = max(slopes[1])
    vx = (d - b) / (a - c)
    vy = a * vx + b
    require(
        x0 - 0.025 * w < vx < x1 and y0 < vy < y1 and abs(a + c) < 0.06, "Uncertain tip"
    )
    return a, b, c, d, vx, vy


def complete(s, m, q, missing):
    T, W, H = atlas(q)
    img = cv.warpPerspective(s, T, (W, H))
    gap = cv.warpPerspective(missing.astype("f"), T, (W, H)) > 0.01
    valid = cv.warpPerspective(np.float32(~m), T, (W, H)) > 0.999
    xx = np.arange(W)
    x0, y0, bw, bh = cv.boundingRect(np.uint8(gap & (xx > W // 2)))
    x1, y1 = x0 + bw, y0 + bh
    require(
        0.04 * W < bw < 0.23 * W and 0.07 * H < bh < 0.58 * H and x0 > 0.6 * W,
        "Unsupported opposed loss",
    )
    gray = cv.cvtColor(img, 6)
    a, b, c, d, vx, vy = strokes(gray, valid, x0, x1, y0, y1)
    # Pull rail texture from two intact strips in the same rectified plane.
    Y, X = np.where(missing)
    p = cv.perspectiveTransform(np.float32(np.c_[X, Y])[None], T)[0]
    x, y = p.T
    upper = y < vy
    right = x > W / 2
    # Estimate the horizontal reflection axis from intact border patterns.
    G = gray.astype("f") - cv.GaussianBlur(gray.astype("f"), (0, 0), 4)
    row, col = np.where(valid & (xx > 0.04 * W) & (xx < 0.47 * W))
    fits = []
    for off in range(-14, 15):
        other = W - 1 - col + off
        ok = valid[row, other]
        if ok.sum() > 500:
            score = np.corrcoef(G[row[ok], col[ok]], G[row[ok], other[ok]])[0, 1]
            if np.isfinite(score):
                fits.append((score, off))
    require(fits and max(fits)[0] > 0.25, "Weak border registration")
    axis = W - 1 + max(fits)[1]
    rx = np.where(right, x, axis - x)
    require(min(rx) > W * 0.58, "Unexplained central gap")
    # Fold visible rows to continue vertical rails without changing their width.
    width = max(5, int(min(y0, H - y1) * 0.14))
    top = y0 - 4
    bottom = y1 + 4
    require(top - width >= 0 and bottom + width < H, "Insufficient adjacent texture")

    def fold(z):
        return width - abs(z % (2 * width) - width)

    sy = np.where(upper, top - fold(y - top), bottom + fold(bottom - y))
    sx = np.clip(rx, 3, W - 4)
    # Along each slant, translate a visible section toward the hidden
    # intersection. Reuse the same phase on the other side.
    direction = np.where(upper, a, c)
    shift = np.maximum(0, rx - (x0 - 6))
    shift = np.ceil(shift / (0.046 * W)) * (0.046 * W)
    dy = np.where(upper, y - (a * rx + b), (c * rx + d) - y)
    ribbon = (dy >= -0.024 * H) & (rx < vx + 0.05 * W)
    sx[ribbon] = rx[ribbon] - shift[ribbon]
    sy[ribbon] = y[ribbon] - direction[ribbon] * shift[ribbon]
    # Where the side cells repeat above and below the gap, validate a
    # vertical flip independently on the unmasked half of the same column.
    row, col = np.where(
        valid
        & (xx > 0.025 * W)
        & (xx < 0.115 * W)
        & (np.arange(H)[:, None] < 0.47 * H)
        & (np.arange(H)[:, None] > 0.18 * H)
    )
    side = []
    for delta in range(-round(0.085 * H), round(0.085 * H) + 1):
        my = H - 1 - row + delta
        ok = valid[my, col]
        if ok.sum() > 500:
            score = np.corrcoef(G[row[ok], col[ok]], G[my[ok], col[ok]])[0, 1]
            if np.isfinite(score):
                side.append((score, delta))
    if side and max(side)[0] > 0.40:
        mirror_y = H - 1 - y + max(side)[1]
        local_x = np.clip(np.where(right, axis - x, x), 0, W - 1)
        good = (
            (local_x < 0.112 * W) & (local_x > 5) & (mirror_y >= 2) & (mirror_y < H - 2)
        )
        good &= (
            sample(
                cv.erode(valid.astype("f"), np.ones((3, 3), "uint8")),
                local_x,
                mirror_y,
                cv.INTER_LINEAR,
            ).ravel()
            > 0.999
        )
        sx[good] = local_x[good]
        sy[good] = mirror_y[good]
    require(
        not ribbon.any() or (ribbon.sum() > 50 and np.all(sx[ribbon] < x0)),
        "Invalid ribbon support",
    )
    coords = np.float32(np.c_[sx, sy])
    src = cv.perspectiveTransform(coords[None], np.linalg.inv(T))[0]
    known = polygon(m.shape, q) & ~m
    u, v = src.T
    ok = sample(known.astype("f"), u, v, cv.INTER_LINEAR).ravel() > 0.999
    require(ok.all(), "Missing source for a strip")
    values = sample(s, u, v, cv.INTER_CUBIC).reshape(-1, 3)
    sharp = (
        sample(
            cv.erode(known.astype("uint8"), np.ones((5, 5), "uint8")).astype("f"),
            u,
            v,
            cv.INTER_LINEAR,
        ).ravel()
        > 0.999
    )
    values[~sharp] = sample(s, u, v, cv.INTER_LINEAR).reshape(-1, 3)[~sharp]
    return (
        values,
        ribbon,
        dict(
            side=max(side) if side else None,
            axis=axis,
            bands=[a, b, c, d],
            vertex=[vx, vy],
            overlap=int(len(x)),
        ),
    )


def edge_tone(out, observed, target, q, mask):
    # Two narrow strips at the mask boundary estimate the local brightness
    # jump. Apply only a smooth low-amplitude correction inside the mask.
    band = cv.dilate(np.uint8(target), np.ones((7, 7), "uint8")) > 0
    bx, by, bw, bh = cv.boundingRect(np.uint8(band))
    require(bh > 0 and bw > 0, "Missing region")
    sub = np.s_[by : by + bh, bx : bx + bw]
    inner = target[sub]
    outside = band[sub] & ~inner & polygon(target.shape, q)[sub] & ~mask[sub]
    inside = inner & (cv.erode(inner.astype("uint8"), np.ones((7, 7), "uint8")) == 0)
    sigma = float(np.clip(0.017 * bw, 4, 22))

    def mean(image, idx):
        w = idx.astype("f")
        mass = cv.GaussianBlur(w, (0, 0), sigma)
        rgb = cv.GaussianBlur(image[sub].astype("f") * w[:, :, None], (0, 0), sigma)
        return rgb / np.maximum(mass[:, :, None], 1e-6), mass

    real, u = mean(observed, outside)
    pred, v = mean(out, inside)
    diff = np.clip(real - pred, -20, 20)
    amount = np.clip(np.minimum(u, v) * sigma / 1.1, 0, 1)
    out[sub][inner] = np.clip(
        out[sub][inner] + diff[inner] * amount[inner, None], 0, 255
    )


def render(s, m, geo, owner):
    out = s.copy()
    ids = np.zeros(m.shape, "uint16")
    front = owner == 2
    out[front], f = reflected_front(s, m, geo["front"], front)
    ids[front] = 1201
    lid = owner == 1
    best, log = mirrors(s, m, geo["lid"], lid, False)
    require(best is not None, "No reliable lid reflection")
    donor, take, _ = best
    out[take] = donor[take]
    ids[take] = 6
    missing = lid & ~take
    extra = None
    if missing.any():
        values, ribbon, extra = complete(s, m, geo["lid"], missing)
        out[missing] = values
        ids[missing] = np.where(ribbon, 1203, 1202)
    edge_tone(out, s, lid, geo["lid"], m)
    edge_tone(out, s, front, geo["front"], m)
    return out, ids, dict(front=f, lid=log, opposed=extra)
