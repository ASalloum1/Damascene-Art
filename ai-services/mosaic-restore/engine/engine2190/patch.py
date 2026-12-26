"""Small enclosed voids only. Match on the rim, read pixels on intact wood."""

import cv2 as cv
import numpy as np
from engine2140.band import sample
from engine2150.symmetry import atlas, xy, require, group


def patch(s, r, q, mask, context, log):
    M, _, _ = atlas(s, r, q, True)
    y, x = np.where(mask)
    uv = xy(M, np.c_[x, y])
    lo = np.floor(uv.min(0)).astype(int)
    hi = np.ceil(uv.max(0)).astype(int)
    span = max(hi - lo) + 1
    require(span <= 100 and len(y) > 0, "Void is not compact")
    rim = max(6, round(0.20 * span))
    lo -= rim + 2
    hi += rim + 3
    require(lo.min() >= 0 and hi.max() < 1000, "Unbounded void")
    w, h = hi - lo
    roi = np.s_[lo[1] : hi[1], lo[0] : hi[0]]
    face = cv.fillConvexPoly(np.zeros(r.shape, "uint8"), np.int32(np.rint(q)), 1) > 0
    safe = cv.distanceTransform(np.uint8(face & ~r), cv.DIST_L2, 5)
    size = (1000, 1000)
    target = cv.warpPerspective(np.float32(mask), M, size)[roi] > 0.001
    dist = cv.distanceTransform(np.uint8(~target), 2, 5)
    ring = (dist >= 2) & (dist <= rim)
    require(ring.sum() > 60, "Insufficient rim")
    ref = cv.warpPerspective(context, M, size)[roi]
    gray = cv.cvtColor(ref, cv.COLOR_BGR2GRAY).astype("f")
    raw = cv.cvtColor(s, cv.COLOR_BGR2GRAY).astype("f")
    inv = np.linalg.inv(M)
    best = None
    for name, G in dict(identity=np.eye(3), **group(size, True)).items():
        A = G @ M
        live = cv.warpPerspective(safe, A, size) > 4
        donor = cv.warpPerspective(raw, A, size)
        footprint = cv.erode(
            live.astype("uint8"), np.ones((h, w), "uint8"), anchor=(0, 0)
        )[: 1001 - h, : 1001 - w]
        err = cv.matchTemplate(donor, gray, cv.TM_SQDIFF, mask=np.uint8(ring))
        err[footprint == 0] = np.inf
        idx = int(np.argmin(err))
        j, i = np.unravel_index(idx, err.shape)
        if not np.isfinite(err[j, i]):
            continue
        loss = float(np.sqrt(max(0.0, err[j, i]) / ring.sum()))
        if best is not None and best[0] <= loss:
            continue
        coords = xy(np.linalg.inv(A), uv - lo + [i, j])
        if not (sample(safe, coords) > 3.6).all():
            continue
        candidate = cv.warpPerspective(s, A, size)[j : j + h, i : i + w]
        bias = np.clip(
            np.median(ref[ring].astype("f") - candidate[ring], axis=0), -18, 18
        )
        best = (loss, name, coords, bias)
    require(best is not None, "No intact patch")
    err, name, coords, bias = best
    log.update(rim_rmse=err, orientation=name, span=int(span), method="rim_exemplar")
    require(
        err < max(28.0, float(gray[ring].std()) * 0.98), "Unsupported patch boundary"
    )
    return (
        np.clip(sample(s, coords, cv.INTER_CUBIC) + bias, 0, 255).astype("uint8"),
        coords,
    )


def quilt(s, r, q, mask, context, log):
    """Bounded patch synthesis for a small void without a single matching tile."""
    M, _, _ = atlas(s, r, q, True)
    y, x = np.where(mask)
    uv = xy(M, np.c_[x, y])
    lo = np.floor(uv.min(0)).astype(int)
    hi = np.ceil(uv.max(0)).astype(int)
    span = max(hi - lo) + 1
    require(
        span <= 100 and len(y) > 0 and lo.min() > 20 and hi.max() < 979,
        "Unbounded void",
    )
    face = cv.fillConvexPoly(np.zeros(r.shape, "uint8"), np.int32(np.rint(q)), 1) > 0
    safe = cv.distanceTransform(np.uint8(face & ~r), cv.DIST_L2, 5)
    size = (1000, 1000)
    live = cv.warpPerspective(safe, M, size) > 4
    src = cv.warpPerspective(s, M, size)
    gray = cv.cvtColor(src, cv.COLOR_BGR2GRAY).astype("f")
    work = cv.warpPerspective(context, M, size)
    gap = cv.warpPerspective(np.float32(mask), M, size) > 0.001
    gap[np.rint(uv[:, 1]).astype(int), np.rint(uv[:, 0]).astype(int)] = True
    gap = cv.dilate(np.uint8(gap), np.ones((3, 3), "uint8")) > 0
    radius = max(5, min(11, int(np.ceil(span / 6))))
    n = 2 * radius + 1
    footprint = cv.erode(live.astype("uint8"), np.ones((n, n), "uint8"), anchor=(0, 0))[
        : 1001 - n, : 1001 - n
    ]
    require(footprint.any(), "No patch support")
    errors = []
    # Restrict the search to intact input samples, including for all later tiles.
    for _ in range(96):
        if not gap.any():
            break
        count = cv.boxFilter(np.float32(~gap), -1, (n, n), normalize=False)
        j, i = np.unravel_index(np.argmax(np.where(gap, count, -1)), gap.shape)
        box = np.s_[j - radius : j + radius + 1, i - radius : i + radius + 1]
        keep = ~gap[box]
        pattern = cv.cvtColor(work[box], cv.COLOR_BGR2GRAY).astype("f")
        cost = cv.matchTemplate(gray, pattern, cv.TM_SQDIFF, mask=np.uint8(keep))
        cost[footprint == 0] = np.inf
        b, a = np.unravel_index(cost.argmin(), cost.shape)
        loss = float(np.sqrt(max(0.0, cost[b, a]) / keep.sum()))
        require(
            loss < max(35.0, float(pattern[keep].std()) * 1.05), "Weak patch boundary"
        )
        errors.append(loss)
        block = src[b : b + n, a : a + n]
        bias = np.clip(
            np.median(work[box][keep].astype("f") - block[keep], axis=0), -12, 12
        )
        work[box][~keep] = np.clip(block[~keep] + bias, 0, 255).astype("uint8")
        gap[box] = False
    require(not gap.any(), "Incomplete patches")
    log.update(method="small_patch_quilt", tiles=len(errors), worst_rmse=max(errors))
    return sample(work, uv)
