"""Two planes of an oblique rectangular wooden box with a visible front."""

import cv2 as cv
import numpy as np
from inlay.limit import classify
from engine200.geometry import require
from dual_face.geometry import crossbar, checks, intersect, assign


def fit(points):
    v, w, x, y = cv.fitLine(np.float32(points), cv.DIST_HUBER, 0, 0.01, 0.01).ravel()
    return np.array([-w, v, w * x - v * y], float)


def detect(s, mask, place=None):
    place = place or ownership
    h, w = mask.shape
    if max(h, w) > 1500:
        scale = 1440 / max(h, w)
        size = round(w * scale), round(h * scale)
        small = cv.resize(s, size, interpolation=cv.INTER_AREA)
        loss = cv.resize(mask.astype("f"), size, interpolation=cv.INTER_AREA) > 0
        small[loss] = 127
        shapes, _, validation = detect(small, loss, place)
        geo = {
            key: np.float32((q + 0.5) * np.array([w, h]) / size - 0.5)
            for key, q in shapes.items()
        }
        return geo, place(geo, mask, w), validation
    gray = cv.cvtColor(s, cv.COLOR_BGR2GRAY)
    # Use the silhouette only for hypotheses. All six sides and the seam
    # must also have unmasked image gradients across their lengths.
    warm = s[:, :, 2].astype("int16") - s[:, :, 0] > 32
    k = max(3, round(w * 0.006)) | 1
    body = cv.morphologyEx(
        np.uint8(warm | mask), cv.MORPH_CLOSE, np.ones((k, k), "uint8")
    )
    contours = cv.findContours(body, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)[0]
    require(contours, "No outline")
    contour = max(contours, key=cv.contourArea)
    raw = cv.drawContours(np.zeros_like(body), [contour], -1, 1, cv.FILLED)
    hull = cv.convexHull(contour)
    require(cv.contourArea(hull) > 0.18 * h * w, "Outline too small")
    body[:] = 0
    cv.fillConvexPoly(body, hull, 1)
    rows = np.flatnonzero(body.any(axis=1))
    left = body.argmax(axis=1)
    right = w - 1 - body[:, ::-1].argmax(axis=1)
    width = right - left
    middle = int(rows[np.argmax(width[rows])])
    span = width[middle]
    require(
        span > 0.45 * w
        and middle - rows[0] > 0.15 * span
        and rows[-1] - middle > 0.04 * span,
        "No distinct front",
    )
    upper = rows[
        (rows > rows[0] + 0.12 * (middle - rows[0]))
        & (rows < middle - 0.12 * (middle - rows[0]))
    ]
    lower = rows[
        (rows > middle + 0.18 * (rows[-1] - middle))
        & (rows < rows[-1] - 0.12 * (rows[-1] - middle))
    ]
    require(min(len(upper), len(lower)) >= 15, "Short sides")
    # Fit side segments separately so a clipped corner can be extrapolated.
    L, R, U, V = [
        fit(np.c_[x[yy], yy])
        for yy in (upper, lower)
        for x in (raw.argmax(axis=1), w - 1 - raw[:, ::-1].argmax(axis=1))
    ]
    a, b = intersect(L, U), intersect(R, V)
    require(
        a[0] < b[0]
        and abs(a[1] - b[1]) < 0.09 * span
        and np.max(np.abs([a[1] - middle, b[1] - middle])) < 0.065 * span,
        "Unstable side intersections",
    )
    axis = np.array([a[1] - b[1], b[0] - a[0]]) / np.linalg.norm(b - a)
    valid = cv.dilate(np.uint8(mask), np.ones((7, 7), "uint8")) == 0
    edges = cv.Canny(gray, 38, 100)
    edges[~valid] = 0
    dist = cv.distanceTransform(np.uint8(edges == 0), cv.DIST_L2, 5)
    gx, gy = (cv.Sobel(gray, cv.CV_32F, i, 1 - i, scale=0.125) for i in [1, 0])
    power = np.abs(gx * axis[0] + gy * axis[1]).astype("f")
    mid = crossbar(a, b, power, valid, axis, 0.014 * span, "joint")
    joint = np.array(
        [
            (intersect(line, mid) + intersect(side, mid)) / 2
            for line, side in [(L, U), (R, V)]
        ]
    )
    columns = np.arange(
        int(left[middle] + 0.26 * span), int(right[middle] - 0.26 * span)
    )
    back = fit(np.c_[columns, body[:, columns].argmax(axis=0)])
    base = fit(np.c_[columns, h - 1 - body[::-1, columns].argmax(axis=0)])

    def rail(p, q, line, kind):
        return crossbar(
            intersect(p, line),
            intersect(q, line),
            power,
            valid,
            axis,
            0.014 * span,
            kind,
        )

    back = rail(L, R, back, "top")
    base = rail(U, V, base, "bottom")
    lid = np.float32([intersect(L, back), intersect(R, back), joint[1], joint[0]])
    front = np.float32([*joint, intersect(V, base), intersect(U, base)])
    geo = {"lid": lid, "front": front}
    validation = {}
    for name, q in geo.items():
        require(
            cv.isContourConvex(q)
            and cv.contourArea(q, oriented=True) > 0.035 * span**2,
            "Unstable quadrilateral",
        )
        require(
            (q >= -0.025 * span).all()
            and (q <= [w + 0.025 * span, h + 0.025 * span]).all(),
            "Incomplete sides",
        )
        hit, vis = checks(q, dist, valid)
        validation[name] = dict(edge=hit.tolist(), visible=vis.tolist())
        require(
            min(hit) > 0.54 and hit.mean() > 0.78 and min(vis) > 0.25,
            "Insufficient outline support",
        )
    require(
        np.max(np.abs((lid[:2, 1] - lid[2:, 1][::-1]))) > 0.10 * span
        and np.min(front[2:, 1] - front[:2, 1][::-1]) > 0.035 * span,
        "Shallow surface",
    )
    return geo, place(geo, mask, span), validation


def ownership(geo, mask, span):
    owner = assign(mask, geo, False)
    missing = mask & (owner == 0)
    # Small antialiased edge overruns only; charge every pixel to a single face.
    if missing.any():
        require(missing.sum() <= 0.005 * mask.sum(), "Outside box")
        distances = [
            cv.distanceTransform(np.uint8(owner != i), 2, 5)[missing] for i in (1, 2)
        ]
        require(
            np.min(distances, axis=0).max() <= max(3, 0.004 * span), "Unassigned mask"
        )
        owner[missing] = 1 + np.argmin(distances, axis=0)
    require(
        set(np.unique(owner[mask])) == {1, 2} and not owner[~mask].any(),
        "Expected two damaged planes",
    )
    return owner


def estimate(geo, owner):
    """Projective area fractions. Opposite faces of a cuboid are equal.
    For the two simulated losses only, (a*f+b*g)/(2*(a+b+c))
    <= max(f,g)/2 independently of the unknown positive surface areas.
    """
    estimates = {}
    h, w = owner.shape
    for i, (name, q) in enumerate(geo.items(), 1):
        field = cv.fillConvexPoly(np.zeros_like(owner), np.int32(np.rint(q)), 1) > 0
        H = cv.getPerspectiveTransform(q, np.float32([[0, 0], [1, 0], [1, 1], [0, 1]]))
        loss = owner == i
        rim = max(2, round(0.003 * min(h, w)))
        kernel = np.ones((2 * rim + 1, 2 * rim + 1), "uint8")
        core = (
            cv.erode(
                np.uint8(field), kernel, borderType=cv.BORDER_CONSTANT, borderValue=0
            )
            > 0
        )
        margin = cv.dilate(np.uint8(loss), kernel) > 0
        y, x = np.where(field | margin)
        z = x * H[2, 0] + y * H[2, 1] + H[2, 2]
        require(
            z.min() > 0 and z.max() < 3 * z.min() and core.any(),
            "Degenerate projection",
        )
        weight = z**-3

        def mass(arr):
            return float(weight[arr[y, x]].sum())

        estimates[name] = dict(
            estimated_fraction=mass(loss) / mass(field),
            sensitivity_upper=min(1.0, mass(margin) / mass(core)),
            pixels=int(loss.sum()),
        )
    upper = 0.5 * max(item["sensitivity_upper"] for item in estimates.values())
    return dict(
        status=classify(0, upper),
        upper=upper,
        lower=0,
        estimated=True,
        basis="synthetic_closed_cuboid_two_adjacent_faces",
        other_loss_assumed_zero=True,
        faces=estimates,
    )
