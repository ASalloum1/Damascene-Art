"""One physical face per record. Pixel coordinates use the unwarped input."""

import cv2 as cv
import numpy as np
from auto_face import polygon
from auto_rotation import xy
from inlay.limit import inventory, classify

UNIT = np.float32([[-1, -1], [1, -1], [1, 1], [-1, 1]])


def require(ok, message):
    if not ok:
        raise ValueError(message)


def points(raw, shape, n=None):
    p = np.float32(raw)
    require(
        p.ndim == 2
        and p.shape[1] == 2
        and len(p) > 0
        and (n is None or n == len(p))
        and np.isfinite(p).all()
        and (p >= 0).all()
        and (p <= np.array(shape[::-1]) - 1).all(),
        "Invalid point(s) or image bounds",
    )
    return p


def outline(raw, shape, n=None):
    p = points(raw, shape, n)
    require(
        len(p) >= 3 and cv.isContourConvex(p) and cv.contourArea(p) > 16,
        "Expected nondegenerate convex polygon in perimeter order",
    )
    return p


def fit(m, frame, domain):
    shape = domain.shape
    k = m["order"]
    require(type(k) == int and 2 <= k <= 32, "Invalid symmetry order")
    band = m.get("band", [24, 120])
    require(len(band) == 2 and 0 <= band[0] < band[1] <= 400, "Invalid radial band")
    if "anchors" in m:
        a = points(m["anchors"], shape)
        idx = np.asarray(m["indices"])
        require(
            idx.shape == (len(a),)
            and idx.dtype.kind in "iu"
            and len(a) >= 4
            and len(set(idx % k)) == len(a),
            "Need four or more distinct sector indices",
        )
        angles = idx * (2 * np.pi / k)
        basis = np.c_[np.cos(angles), np.sin(angles), np.ones(len(a))]
        A = np.linalg.lstsq(basis, xy(a, np.linalg.inv(frame)), rcond=None)[0].T
    else:
        a = points([m["center"], m["tip"]], shape, 2)
        c, t = xy(a, np.linalg.inv(frame))
        dx, dy = t - c
        A = np.array([[dx, -dy, c[0]], [dy, dx, c[1]]])
    require(
        np.linalg.det(A[:, :2]) > 1e-7 and np.linalg.cond(A[:, :2]) < 10,
        "Invalid axes or sector order",
    )
    P = frame @ np.vstack([A, [0, 0, 1]]) @ np.diag([0.01, 0.01, 1])
    require(abs(P[2, 2]) > 1e-8, "Invalid center")
    P /= P[2, 2]
    c = P[:2, 2]
    points([c], shape)
    x, y = np.rint(c).astype(int)
    require(
        domain[y, x] and all(domain[j, i] for i, j in np.rint(a).astype(int)),
        "Motif outside face",
    )
    error = 0.0
    if "anchors" in m:
        error = float(np.max(np.linalg.norm(xy(basis[:, :2] * 100, P) - a, axis=1)))
        require(
            error <= max(3.0, 0.1 * np.median(np.linalg.norm(a - c, axis=1))),
            "Inconsistent radial anchors",
        )
    return dict(
        status="detected",
        method="manual",
        center_xy=c.tolist(),
        order=k,
        angle_deg=360 / k,
        plane_px=P.tolist(),
        radial_support=band,
        max_fit_error_px=error,
    )


def prepare(spec, mask, physical):
    shape = mask.shape
    require(spec["size"] == list(shape[::-1]), "Image size mismatch")
    owner = np.zeros(shape, np.uint16)
    plans = []
    names = set()
    fractions = []
    for i, f in enumerate(spec["faces"], 1):
        key = f["id"].strip().casefold()
        require(key and key not in names, "Duplicate or empty surface ID")
        names.add(key)
        corners = outline(f["corners"], shape)
        sides = len(corners)
        require(
            sides in (4, 6, 8) and cv.contourArea(corners, oriented=True) > 0,
            "Use four, six or eight clockwise corners",
        )
        frame = outline(f["frame"], shape, 4) if "frame" in f else None
        domain = polygon(shape, corners)
        require(not (domain & (owner > 0) & mask).any(), "Ambiguous mask ownership")
        require(
            not (
                cv.erode(domain.astype("uint8"), np.ones((3, 3), "uint8")).astype(bool)
                & (owner > 0)
            ).any(),
            "Overlapping face interiors",
        )
        owner[domain] = i
        loss = mask & domain
        require(loss.any(), "Specify only damaged faces")
        if frame is not None:
            require(
                all(domain[y, x] for x, y in np.rint(frame).astype(int))
                and cv.contourArea(frame, oriented=True) > 0,
                "Frame outside face or wrong orientation",
            )
        wh = f.get("rectified_size", [900, 900])
        require(
            len(wh) == 2 and all(type(v) == int and 64 <= v <= 4096 for v in wh),
            "Invalid rectification size",
        )
        mid = (np.array(wh) - 1) / 2
        if sides == 4:
            H = cv.getPerspectiveTransform(corners, np.float32((UNIT + 1) * mid))
            B = cv.getPerspectiveTransform(UNIT, corners)
        else:
            # Regular covers. First vertex maps to the leftmost vertex in the atlas.
            require(wh[0] == wh[1], "Polygon atlas must be square")
            t = np.pi + np.arange(sides) * 2 * np.pi / sides
            atlas = np.float32(mid + np.c_[np.cos(t), np.sin(t)] * (mid[0] * 0.90))
            H = cv.findHomography(corners, atlas, 0)[0]
            require(
                H is not None
                and np.max(np.linalg.norm(xy(corners, H) - atlas, axis=1))
                < 0.035 * wh[0],
                "Not a regular polygon under perspective",
            )
            B = np.linalg.inv(H) @ np.array(
                [[mid[0], 0, mid[0]], [0, mid[1], mid[1]], [0, 0, 1]]
            )
        if frame is not None:
            B = cv.getPerspectiveTransform(UNIT, frame)
        face = dict(
            status="detected",
            method="manual",
            side_count=sides,
            corners=corners.tolist(),
            rectified_size=wh,
            image_to_face=H.tolist(),
            face_to_image=np.linalg.inv(H).tolist(),
        )

        # Rectification removes perspective weighting. Expand by one pixel for raster uncertainty.
        def mass(a):
            return float(
                cv.warpPerspective(np.float32(a), H, tuple(wh)).sum(dtype=np.float64)
            )

        total = mass(domain)
        require(total > 0, "Invalid projected area")

        def fraction(a):
            return mass(np.logical_and(a, domain)) / total

        est = fraction(loss)
        upper = fraction(cv.dilate(np.uint8(loss), np.ones((3, 3), "uint8")))
        fractions.append(upper)
        sym = fit(f["motif"], B, domain) if "motif" in f else None
        if sym:
            m = f["motif"]
            anchors = m.get("anchors") if "anchors" in m else [m["tip"]]
            require(
                all(not mask[y, x] for x, y in np.rint(anchors).astype(int)),
                "A landmark falls in the masked area",
            )
        labels = cv.connectedComponents(np.uint8(loss))[1]
        routes = []
        seen = set()
        for r in f.get("routes", []):
            x, y = np.rint(points([r["at"]], shape, 1)[0]).astype(int)
            tag = int(labels[y, x])
            require(
                tag and tag not in seen,
                "Route point must identify one unique damaged component",
            )
            seen.add(tag)
            for op in [r["primary"]] + ([r["secondary"]] if "secondary" in r else []):
                require(
                    op["kind"]
                    in (
                        "verified_turn",
                        "mirror_x",
                        "mirror_y",
                        "turn",
                        "paired_half_turn",
                        "designed_v1",
                    ),
                    "Unknown operation",
                )
                if op["kind"] == "paired_half_turn":
                    paired_turn(op, shape, domain & ~mask, domain)
                if op["kind"] == "designed_v1":
                    tips = points(op["tips"], shape, 7)
                    require(
                        sides == 4
                        and "secondary" not in r
                        and all(
                            (domain & ~mask)[y, x] for x, y in np.rint(tips).astype(int)
                        ),
                        "Seven visible tips and a separate central hole required",
                    )
                    require(
                        sym
                        and (
                            labels[tuple(np.rint(sym["center_xy"][::-1]).astype(int))]
                            == tag
                        )
                        and sym["order"] >= 7,
                        "Design is limited to the calibrated central hole",
                    )
                if op["kind"] == "verified_turn":
                    require(
                        sym and op.get("origin", "motif") in ("motif", "frame"),
                        "Verified turn requires a motif",
                    )
                if op["kind"] in ("turn", "verified_turn"):
                    require(0 < op["degrees"] < 360, "Invalid degrees")
            if "secondary" in r:
                outline(r["seed_polygon"], shape)
                require(1 <= r["seam_width"] <= max(shape), "Invalid cut width")
            if r["primary"]["kind"] == "designed_v1":
                y, x = np.where(labels == tag)
                require(
                    np.max(
                        np.linalg.norm(
                            xy(np.c_[x, y], np.linalg.inv(sym["plane_px"])), axis=1
                        )
                    )
                    < 95,
                    "Central hole extends beyond the design area",
                )
            routes.append((tag, labels == tag, r))
        require(sym or routes, "A motif or at least one route is required")
        plans.append(
            dict(
                id=key,
                face=face,
                frame=B,
                domain=domain,
                loss=loss,
                sym=sym,
                routes=routes,
                estimated_fraction=est,
            )
        )
    require(plans and owner[mask].all(), "Mask outside calibrated surfaces")
    if physical is not None:
        area = inventory(physical)
        if area["status"] == "eligible":
            damaged = {
                str(e["id"]).strip().casefold()
                for e in physical["faces"]
                if float(e["damaged_max"]) > 0
            }
            require(names <= damaged, "Missing damaged surface in inventory")
    else:
        area = dict(
            status=classify(0, max(fractions)),
            basis="synthetic_max_rectified_face_estimate_with_1px_margin",
            lower=0,
            upper=max(fractions),
        )
    return plans, owner, area


def paired_turn(op, shape, known, domain):
    """Opposite landmarks, checked by excluding both directions of each pair."""
    a = points(op["source"], shape)
    b = points(op["opposite"], shape, len(a))
    require(5 <= len(a) <= 60, "Use 5 to 60 opposite pairs")
    pts = np.vstack([a, b])
    require(
        len(np.unique(pts, axis=0)) == len(pts)
        and all(known[y, x] for x, y in np.rint(pts).astype(int)),
        "Pairs must be distinct and visible",
    )
    require(
        cv.contourArea(cv.convexHull(pts)) > 0.10 * domain.sum(),
        "Insufficient pair spread",
    )

    def solve(u, v):
        H = cv.findHomography(np.vstack([u, v]), np.vstack([v, u]), 0)[0]
        require(
            H is not None and np.isfinite(H).all() and np.linalg.matrix_rank(H) == 3,
            "Degenerate pairs",
        )
        return H

    errors = []
    for i in range(len(a)):
        j = np.arange(len(a)) != i
        pred = xy([a[i], b[i]], solve(a[j], b[j]))
        errors.append(float(np.max(np.linalg.norm(pred - [b[i], a[i]], axis=1))))
    require(
        max(errors) <= max(3.0, 0.02 * np.sqrt(domain.sum())),
        "Opposite landmark validation failed",
    )
    return solve(a, b), errors
