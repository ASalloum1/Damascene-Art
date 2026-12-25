"""Find a visible front wall and the adjacent side planes of a nested hexagonal lid."""

from pathlib import Path
import cv2 as cv
import numpy as np, json

CFG = json.loads(Path(__file__).with_name("settings.json").read_text())


def project(H, p):
    return cv.perspectiveTransform(np.float32(p).reshape(-1, 1, 2), H)[:, 0]


def sample(im, xy):
    return cv.remap(im, np.float32(xy), None, cv.INTER_LINEAR)


def polygon(shape, p):
    x = np.zeros(shape, "uint8")
    cv.fillConvexPoly(x, np.int32(np.rint(p)), 1)
    return x > 0


def meet(a, b, c, d):
    f = np.cross(np.r_[a, 1], np.r_[b, 1])
    g = np.cross(np.r_[c, 1], np.r_[d, 1])
    v = np.cross(f, g)
    if abs(v[2]) < 1e-6:
        raise ValueError("parallel sides")
    return v[:2] / v[2]


def rim_offset(gray, valid, a, b, prior, front=False):
    u = b - a
    w = np.linalg.norm(u)
    u /= w
    v = np.array([u[1], -u[0]])
    t = np.linspace(0.03, 0.97, 211)
    q = np.arange(round(prior * 0.75), round(prior * 1.25) + 1)
    xy = a + t[None, :, None] * w * u + q[:, None, None] * v
    g = sample(gray, xy)
    ok = sample(valid, xy) > 0.99999
    # Look for the lip's end on the plain corner of the trim, not a row of dots on the wall.
    step = max(2, round(w * 0.005))
    edge = np.abs(g[2 * step :] - g[: -2 * step])
    q = q[step:-step]
    ok = ok[2 * step :] & ok[: -2 * step]
    support = (t < 0.12) | (t > 0.88)
    if front:
        support &= (t > 0.91) | (t < 0.09)
    v = ok & support
    s = (edge * v).sum(1) / np.maximum(1, v.sum(1))
    s[v.sum(1) < 7] = 0
    score = s * np.exp(-0.5 * ((q / prior - 1) / 0.13) ** 2)
    j = score.argmax()
    if s[j] < 16:
        return None
    return float(q[j]), float(s[j]), int(v[j].sum())


def find(photo, mask, f):
    if f.get("method") != "nested_hexagon" or f.get("side_count") != 6:
        return None, "unsupported_outline"
    p = np.asarray(f["evidence"]["inner_corners"], float)
    # Choose the lowest long, nearly horizontal edge of a photographed, closed box.
    j = np.argmax((p[:, 1] + np.roll(p[:, 1], -1)) / 2)
    p = np.roll(p, 3 - j, axis=0)
    a, b = p[4], p[3]
    w = np.linalg.norm(b - a)
    u = (b - a) / w
    v = np.array([-u[1], u[0]])
    if (
        w < 165
        or u[0] < 0.92
        or w < 0.88 * np.median(np.linalg.norm(p - np.roll(p, 1, axis=0), axis=1))
    ):
        return None, "unsupported_view"
    G = np.array([[*u, -u @ a], [*v, -v @ a], [0, 0, 1.0]])
    gray = cv.cvtColor(photo, cv.COLOR_BGR2GRAY).astype("f")
    valid = np.float32(~mask)
    gray[mask] = 127
    seg = cv.createLineSegmentDetector(0).detect(np.uint8(gray))[0]
    if seg is None:
        return None, "no_lines"
    lines = project(G, seg.reshape(-1, 2)).reshape(-1, 2, 2)
    top = rim_offset(gray, valid, b, a, w * 0.17, True)
    if top is None or top[1] < 40:
        return None, "no_visible_lip"
    D = top[0]
    choices = []
    for start, end in lines:
        if start[0] > end[0]:
            start, end = end, start
        dx, dy = end - start
        if not (
            0.67 * w < dx < 1.26 * w
            and abs(dy) < 0.055 * dx
            and abs(start[0]) < w * 0.23
            and abs(end[0] - w) < w * 0.23
        ):
            continue
        if not 0.12 * w < start[1] - D < 0.56 * w:
            continue
        q = np.linspace(start, end, 151)
        xy = a + q[:, 0, None] * u + q[:, 1, None] * v
        h = w * 0.014
        seen = (
            sample(valid, (xy[:, None] + np.array([-h, h])[None, :, None] * v))
            > 0.99999
        ).all(1)
        if seen.mean() < 0.65:
            continue
        inside, outside = sample(
            gray, xy[:, None] + np.array([-h, h])[None, :, None] * v
        ).T
        delta = np.median(outside[seen] - inside[seen])
        if delta < 19:
            continue
        choices.append((dx / w + delta / 150 + start[1] / w, start, end))
    if not choices:
        return None, "no_supported_base"
    _, bl, br = max(choices, key=lambda a: a[0])
    # Infer convergence from the base. Allow the top rail to be slightly less tilted.
    slope = (br[1] - bl[1]) / (br[0] - bl[0])
    if not np.isfinite(slope):
        return None, "bad_base"
    front = np.array([a + D * v, b + (D + 0.44 * w * slope) * v])
    sides = []
    for ix, k in [(4, 5), (2, 3)]:
        pa, pb = p[ix], p[k]
        unit = (pb - pa) / np.linalg.norm(pb - pa)
        normal = np.array([unit[1], -unit[0]])
        lip = rim_offset(gray, valid, pa, pb, D * 0.885)
        if not lip:
            return None, "no_lip_on_flank"
        off = lip[0]
        if not 0.65 * D < off < 1.15 * D:
            return None, "inconsistent_flank"
        t = meet(*front, pa + normal * off, pb + normal * off)
        far = pa if ix == 2 else pb
        # The outer corner is the intersection with the adjacent rear edge of the lid.
        c, d = (p[1], p[2]) if ix == 2 else (p[5], p[0])
        n = (d - c) / np.linalg.norm(d - c)
        n = np.array([n[1], -n[0]])
        end = meet(
            pa + normal * off, pb + normal * off, c + n * (0.59 * D), d + n * (0.59 * D)
        )
        sides.append((t, end, lip))
    left, right = [s[0] for s in sides]
    B = project(np.linalg.inv(G), [bl, br]).astype(float)
    TL, TR = project(G, [left, right])
    if not (
        -0.19 * w < TL[0] < 0.04 * w
        and 0.96 * w < TR[0] < 1.19 * w
        and -0.06 * w < bl[0] - TL[0] < 0.17 * w
        and -0.06 * w < TR[0] - br[0] < 0.19 * w
    ):
        return None, "no_wall_convergence"
    front_quad = np.array([left, right, B[1], B[0]])
    if not cv.isContourConvex(np.float32(front_quad)):
        return None, "invalid_wall"
    return (
        dict(
            front=front_quad,
            ends=np.array([s[1] for s in sides]),
            inner=p,
            depths=[s[2] for s in sides],
            top=top,
            G=G,
            w=w,
        ),
        None,
    )
