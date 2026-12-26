"""Find wall strips from coincident endpoints of stacked, non-collinear rail families."""

import numpy as np
import cv2 as cv
from engine200.geometry import prepare, require


def segments(safe, mask):
    gray = cv.cvtColor(safe, cv.COLOR_BGR2GRAY)
    raw = cv.createLineSegmentDetector(0).detect(gray)[0]
    require(raw is not None, "No rails")
    lines = raw[:, 0].reshape(-1, 2, 2).astype(float)
    flip = lines[:, 0, 0] > lines[:, 1, 0]
    lines[flip] = lines[flip, ::-1]
    dx, dy = (lines[:, 1] - lines[:, 0]).T
    lines = lines[(dx > max(25, 0.058 * min(mask.shape))) & (abs(dy) < 1.25 * dx)]
    pts = np.rint(
        lines[:, 0, None]
        + np.linspace(0, 1, 25)[None, :, None] * (lines[:, 1, None] - lines[:, 0, None])
    ).astype(int)
    blocked = cv.dilate(np.uint8(mask), np.ones((7, 7), "uint8"))
    return lines[
        blocked[
            pts[:, :, 1].clip(0, mask.shape[0] - 1),
            pts[:, :, 0].clip(0, mask.shape[1] - 1),
        ].sum(1)
        <= 9
    ]


def rails(safe, m):
    x, y, w, h = cv.boundingRect(m.astype("uint8"))
    L = segments(safe, m)
    dx, dy = (L[:, 1] - L[:, 0]).T
    k = dy / dx
    b = L[:, 0, 1] - k * L[:, 0, 0]
    # Independent evidence for shared vertical seams from neighbouring directions.
    groups = []
    for i in np.where(
        (L[:, 0, 0] < x) & (L[:, 1, 0] > x + w - 1) & (dx > 0.14 * min(m.shape))
    )[0]:
        similar = (abs(k - k[i]) < 0.055) & (
            np.abs(L[:, :, 0] - L[i, :, 0]).max(1) < 0.127 * dx[i]
        )
        if similar.sum() < 3:
            continue
        row = [[], []]
        for j in (0, 1):
            delta = L[:, 1 - j] - L[i, j]
            diff = (1 - 2 * j) * (np.arctan(k) - np.arctan(k[i]))
            good = (
                (diff > 0.20)
                & (dx > dx[i] * 0.32)
                & (np.linalg.norm(delta, axis=1) < 0.105 * dx[i])
            )
            for t in np.flatnonzero(good):
                shared = (b[t] - b[i]) / (k[i] - k[t])
                gap = max(abs(shared - L[i, j, 0]), abs(shared - L[t, 1 - j, 0]))
                if gap > dx[i] * 0.095:
                    continue
                row[j].append((t, shared, gap))
        if any(row):
            groups.append((i, row))
    pairs = []
    for i, up in groups:
        for j, down in groups:
            if (
                abs(k[i] - k[j]) > 0.055
                or np.max(abs(L[i, :, 0] - L[j, :, 0])) > dx[i] * 0.14
            ):
                continue
            mid = x + w * 0.5
            height = (k[j] - k[i]) * mid + b[j] - b[i]
            if not max(0.24 * dx[i], h * 0.82) < height < 1.6 * dx[i]:
                continue
            between = (
                (abs(k - k[i]) < 0.055)
                & (np.abs(L[:, :, 0] - L[i, :, 0]).max(1) < 0.127 * dx[i])
                & (k * mid + b > k[i] * mid + b[i] + 0.05 * height)
                & (k * mid + b < k[j] * mid + b[j] - 0.05 * height)
            )
            if between.sum() < 2:
                continue
            joined = []
            for side in (0, 1):
                matches = []
                for u, X, gu in up[side]:
                    for v, Y, gv in down[side]:
                        outer = side
                        shift = abs(L[u, outer, 0] - L[v, outer, 0])
                        if (
                            abs(k[u] - k[v]) > 0.12
                            or shift > 0.45 * height
                            or abs(X - Y) > 0.17 * height
                        ):
                            continue
                        if abs(dx[u] - dx[v]) > 0.28 * max(dx[u], dx[v]):
                            continue
                        cost = (gu + gv + 0.08 * shift + 1.6 * abs(X - Y)) / dx[i]
                        matches.append((cost, u, v, X, Y))
                if matches:
                    joined.append((side, min(matches)))
            if not joined:
                continue
            # Refine the endpoints by the seam intersections, not the mask boundary.
            top, base = L[i].copy(), L[j].copy()
            neighbours = []
            for side, (cost, u, v, X, Y) in joined:
                top[side] = [X, k[i] * X + b[i]]
                base[side] = [Y, k[j] * Y + b[j]]
                outer = side
                outerx = L[u, outer, 0]
                if abs(outerx - L[v, outer, 0]) > 0.15 * height:
                    along = (
                        (abs(k - k[u]) < 0.055)
                        & (abs(L[:, 1 - side, 0] - X) < 0.10 * height)
                        & (abs(L[:, side, 0] - L[v, outer, 0]) < 0.18 * height)
                    )
                    outerx = (
                        np.median(L[along, side, 0]) if along.any() else L[v, outer, 0]
                    )
                left = np.array(
                    [[outerx, k[u] * outerx + b[u]], top[side], base[side], L[v, outer]]
                )
                neighbours.append(left if side == 0 else left[[1, 0, 3, 2]])
            q = np.float32([*top, *base[::-1]])
            if not cv.isContourConvex(q) or np.any(q < 0) or np.any(q >= m.shape[::-1]):
                continue
            if np.max(abs(top[:, 0] - base[:, 0])) > 0.17 * height:
                continue
            if (np.abs(L[between, :, 0] - top[:, 0]).mean(0) > 0.15 * dx[i]).any():
                continue
            domain = np.zeros(m.shape, "uint8")
            cv.fillConvexPoly(domain, np.rint(q).astype("int32"), 1)
            if not domain[m].all():
                continue
            score = (
                len(joined)
                - 3
                * np.mean(abs(top[:, 0] - np.median(L[between, :, 0], axis=0)))
                / dx[i]
                + 0.02 * between.sum()
                + 0.13 * height / dx[i]
                - 4 * np.mean(abs(top[:, 0] - base[:, 0])) / height
                - sum(z[0] for _, z in joined)
            )
            pairs.append((float(score), q, np.float32(neighbours)))
    require(pairs, "No closed wall with repeated rails and shared seams")
    return sorted(pairs, key=lambda t: -t[0])


def plan(m, q):
    y, x = np.argwhere(m)[0]
    spec = dict(
        size=list(m.shape[::-1]),
        faces=[
            dict(
                id="wall",
                corners=q.tolist(),
                routes=[dict(at=[int(x), int(y)], primary=dict(kind="mirror_x"))],
            )
        ],
    )
    return prepare(spec, m, None)


def detect(safe, m):
    require(cv.connectedComponents(np.uint8(m))[0] == 2, "One wall gap required")
    pairs = rails(safe, m)
    score, q, adj = pairs[0]
    plans, owner, area = plan(m, q)
    p = plans[0]
    return dict(
        corners=q.tolist(),
        neighbours=adj.tolist(),
        estimated_fraction=p["estimated_fraction"],
        area=area,
        score=score,
        alternatives=len(pairs),
    )
