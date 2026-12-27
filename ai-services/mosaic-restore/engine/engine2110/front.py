"""Experimental single front from paired exterior rails and visible repeated blocks.
Uses no manual coordinates or unmasked reference."""

import cv2 as cv, numpy as np
from engine2100.pipeline import write_image, require
from engine2100.wall_geometry import plan
from engine200.assisted import propose
from auto_face import polygon
from auto_rotation import xy


def line(a):
    x, y, u, v = a
    return np.array([y - v, u - x, x * v - u * y], float)


def cross(a, b):
    v = np.cross(line(a), line(b))
    return v[:2] / v[2]


def quad(l, r, t, b):
    return np.float32([cross(l, t), cross(r, t), cross(r, b), cross(l, b)])


def plane(s, m):
    x, y, w, h = cv.boundingRect(np.uint8(m))
    H, W = m.shape
    gray = cv.cvtColor(s, 6)
    segments = cv.createLineSegmentDetector(0).detect(gray)[0]
    require(segments is not None, "No rails")
    L = segments.reshape(-1, 4).astype(float)
    flip = L[:, 0] > L[:, 2]
    L[flip] = L[flip][:, [2, 3, 0, 1]]
    X, Y, U, V = L.T
    dx = U - X
    dy = V - Y
    cx = (X + U) / 2
    cy = (Y + V) / 2
    horiz = np.abs(dy) < 0.06 * dx
    outer = (
        (np.abs(dy) > 0.85 * h) & (dx < 0.80 * np.abs(dy)) & (cy > y - h) & (cy < y + h)
    )
    left = L[outer & (cx < x + 0.10 * w) & (dy > 0)]
    right = L[outer & (cx > x + w) & (dy < 0)]
    require(len(left) and len(right), "No exterior sides")
    l = max(left, key=lambda a: abs(a[3] - a[1]))
    r = max(right, key=lambda a: abs(a[3] - a[1]))
    # Pick a full-width rail, and fit the foot from two separated segments.
    top = L[horiz & (dx > W * 0.64) & (cy < y - 0.25 * h) & (cy > y - 1.6 * h)]
    base = L[
        horiz & (dx > 0.075 * W) & (cy >= y + h + 0.012 * h) & (cy < y + h + 0.35 * h)
    ]
    require(len(top) >= 2, "Missing upper rails")
    bases = [
        (a, b)
        for a in base
        for b in base
        if b[0] - a[2] > 0.35 * W and abs(a[1] - b[3]) < 0.045 * h
    ]
    require(bases, "No paired base")
    a, b = min(bases, key=lambda z: z[0][1] + z[1][1])
    foot = np.r_[a[:2], b[2:]]
    q = next(
        (
            Q
            for Q in (
                quad(l, r, bar, foot) for bar in sorted(top, key=lambda a: a[0] - a[2])
            )
            if (Q >= 0).all() and (Q <= [W - 1, H - 1]).all()
        ),
        None,
    )
    require(q is not None, "No complete rail")
    require(
        cv.isContourConvex(q) and (q >= 0).all() and (q < [W, H]).all(),
        "Incomplete face",
    )
    domain = polygon(m.shape, q)
    loss = m & domain
    require(
        loss.sum() / m.sum() > 0.99
        and cv.distanceTransform(np.uint8(~domain), 2, 3)[m].max() < 0.10 * h,
        "Excess background",
    )
    plans, _, area = plan(loss, q)
    p = plans[0]
    require(area["status"] == "eligible" and area["upper"] <= 0.4, "40 percent gate")
    rail = L[horiz & (dx > 0.65 * W) & (abs(cy - y) < 0.12 * h)]
    require(len(rail), "Missing inlay rail")
    upper = max(rail, key=lambda a: a[2] - a[0])
    rightbar = L[(dy < -0.65 * h) & (cx > upper[2] - 0.1 * W) & (cy > y) & (cy < y + h)]
    leftbar = L[
        (dy > 0.25 * h)
        & (cx < upper[0] + 0.08 * W)
        & (cy > y)
        & (cy < y + h)
        & (dx > 0.24 * dy)
    ]

    def edge(lines, pt):
        return min(lines, key=lambda a: np.linalg.norm(cross(a, upper) - pt))

    require(len(rightbar) and len(leftbar), "Missing side of inlay")
    le = edge(leftbar, upper[:2])
    ri = edge(rightbar, upper[2:])
    lower = L[
        horiz
        & (dx > W * 0.15)
        & (abs(cy - (y + h)) < 0.055 * h)
        & (X >= x + w - 0.03 * h)
    ]
    require(len(lower), "Missing lower rail")
    low = max(lower, key=lambda a: a[2] - a[0])
    frame = quad(le, ri, upper, low)
    require(
        cv.isContourConvex(frame)
        and (frame >= 0).all()
        and (frame <= [W - 1, H - 1]).all()
        and all(domain[j, i] for i, j in np.rint(frame).astype(int)),
        "Frame outside wall",
    )
    return p, area, frame


def repeat(s, m, p, f, root):
    B = cv.getPerspectiveTransform(np.float32([[-1, -1], [1, -1], [1, 1], [-1, 1]]), f)
    p = dict(p, frame=B)
    out, ok, log = propose(s, m, p, 1, p["loss"], dict(kind="mirror_x"), None)
    require(log["accepted"] and ok.sum() > m.sum() / 2, "No mirror")
    w = round(np.linalg.norm(f[1] - f[0]))
    h = round(np.mean(f[2:, 1] - f[:2, 1]))
    T = cv.getPerspectiveTransform(
        f, np.float32([[0, 0], [w - 1, 0], [w - 1, h - 1], [0, h - 1]])
    )
    field = cv.warpPerspective(s, T, (w, h))
    known = cv.warpPerspective(np.float32(p["domain"] & ~m), T, (w, h)) > 0.99999
    g = cv.cvtColor(field, 6).astype("f")
    gradient = abs(cv.Sobel(g, 5, 1, 0)).mean(0)
    peaks = [
        i
        for i in range(3, w - 3)
        if known[:, i].all()
        and gradient[i] > 90
        and gradient[i] == max(gradient[i - 3 : i + 4])
    ]
    # Find a pair of strongly delineated vertical borders with a symmetric motif.
    missing = p["loss"] & ~ok
    rim = missing & (cv.distanceTransform(np.uint8(p["domain"]), 2, 3) < 2)
    missing = missing & ~rim
    require(rim.sum() < m.sum() * 0.001, "Unsupported outer rim")
    for row, col in np.argwhere(rim):
        choices = np.where(ok[row])[0]
        require(len(choices) > 0, "Missing wood")
        out[row, col] = out[row, choices[np.argmin(abs(choices - col))]]
    y, x = np.where(missing)
    require(len(x) > 0, "No central gap")
    uv = xy(np.c_[x, y], T)
    width = np.ptp(uv[:, 0])
    choices = []
    for i in peaks:
        for j in peaks:
            if not width * 0.56 < j - i < width * 1.25 or not known[:, i : j + 1].all():
                continue
            block = g[:, i : j + 1]
            if block.std() < 22:
                continue
            sim = float(np.corrcoef(block.flatten(), block[:, ::-1].flatten())[0, 1])
            score = (
                sim
                + 0.85 * min(gradient[i], gradient[j]) / max(gradient.max(), 1)
                - 0.2 * abs(1 - (j - i) / width)
            )
            choices.append((float(score), i, j, sim))
    require(choices, "No matching cell")
    best, i, j, sym = max(choices)
    require(sym > 0.2, "Weak cell evidence")

    # Fit central cell to the two seam lines of the missing strip in native coordinates.
    lo = np.full(m.shape[0], m.shape[1])
    hi = np.full(m.shape[0], -1)
    np.minimum.at(lo, y, x)
    np.maximum.at(hi, y, x)
    require(
        (hi[y] - lo[y]).min() > width * 0.62 and (hi[y] - lo[y]).max() < width * 1.25,
        "Irregular gap",
    )

    # Straight projective seam rather than a jagged edge inferred from raster rows.
    def fit(vals):
        ys = np.unique(y)
        return np.polyval(np.polyfit(ys, vals[ys], 1), y)

    left = fit(lo)
    right = fit(hi)
    u = i + (j - i) * np.clip((x - left) / (right - left), 0, 1)
    positions = xy(np.c_[u, uv[:, 1]], np.linalg.inv(T))

    def sample(im, interp):
        mp = positions.astype("f").reshape(-1, 1, 2)
        return np.concatenate(
            [
                cv.remap(im, block, None, interp)[:, 0]
                for block in np.array_split(mp, 1 + len(mp) // 30000)
            ]
        )

    valid = cv.erode(np.uint8(p["domain"] & ~m), np.ones((5, 5), "uint8"))
    require(sample(valid, cv.INTER_NEAREST).all(), "Invalid repeated source")
    out[y, x] = sample(s, cv.INTER_CUBIC)
    outside = m & ~p["domain"]
    # Tiny rectangle overhang beyond the silhouette: use only clear backdrop from that row.
    by, bx = np.where(outside)
    if len(bx):
        require(np.ptp(bx) < 0.05 * h and len(bx) < 0.01 * m.sum(), "Excess spill")
        for row in np.unique(by):
            cols = bx[by == row]
            back = np.where((~m[row]) & (~p["domain"][row]))[0]
            vals = s[row, back[np.argsort(abs(back - cols.mean()))[:9]]]
            require(len(vals) > 4 and vals.std(0).max() < 16, "Uncertain background")
            out[row, cols] = np.median(vals, axis=0)
    if root is not None:
        viz = s.copy()
        q = xy(np.float32([[i, 0], [j, 0], [j, h - 1], [i, h - 1]]), np.linalg.inv(T))
        for poly, col in [
            (p["face"]["corners"], (255, 195, 0)),
            (f, (0, 180, 255)),
            (q, (30, 235, 65)),
        ]:
            cv.polylines(viz, [np.int32(np.rint(poly))], True, col, 2, 16)
        write_image(root / "detection.png", viz)
    labels = np.zeros(m.shape, np.uint16)
    labels[ok] = 6
    labels[missing] = 1101
    labels[rim] = 1102
    labels[outside] = 1103
    require(np.array_equal(labels > 0, m), "Missing source")
    return (
        out,
        labels,
        dict(
            trials=len(choices),
            rim_pixels=int(rim.sum()),
            mirror_pixels=int(ok.sum()),
            aesthetic_pixels=int(missing.sum()),
            backdrop=int(outside.sum()),
            cell=dict(left=i, right=j, similarity=sym),
            alignment=log,
        ),
    )
