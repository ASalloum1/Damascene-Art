import numpy as np, cv2 as cv
from scipy.spatial import cKDTree
from auto_rotation import xy, rot
from joins.cut import distance
from .stitch import stitch


def register(o, m, domain, H, scale):
    known = domain & ~m
    allowed = distance(known) > 2
    src = cv.cvtColor(o, 6)
    mat = np.linalg.inv(H)
    warp = cv.warpPerspective(src, H, m.shape[::-1])
    good = cv.warpPerspective(np.float32(allowed), H, m.shape[::-1]) > 0.999
    span = max(6, round(scale * 0.023))
    radius = round(1.6 * span)
    margin = radius + span
    border = distance(~m)
    usable = (
        (distance(known) > span * 1.35)
        & (border < 0.30 * scale)
        & (distance(good) > span)
    )
    usable[:margin] = False
    usable[-margin:] = False
    usable[:, :margin] = False
    usable[:, -margin:] = False
    features = cv.goodFeaturesToTrack(
        src, 1250, 0.008, span * 0.7, mask=usable.astype("uint8"), blockSize=9
    )
    if features is None:
        return
    points = []
    for x, y in features[:, 0].astype(int):
        tpl = src[y - span : y + span + 1, x - span : x + span + 1]
        rect = warp[y - margin : y + margin + 1, x - margin : x + margin + 1]
        score = cv.matchTemplate(rect, tpl, cv.TM_CCOEFF_NORMED)
        quality = cv.boxFilter(
            np.float32(good[y - margin : y + margin + 1, x - margin : x + margin + 1]),
            -1,
            (2 * span + 1,) * 2,
        )[span:-span, span:-span]
        score[quality < 0.999] = -1
        score -= np.float32(
            np.hypot(*np.ogrid[-radius : radius + 1, -radius : radius + 1])
        ) * (0.09 / radius)
        j, i = np.unravel_index(score.argmax(), score.shape)
        if score[j, i] < 0.61 or 0 in (i, j) or 2 * radius in (i, j):
            continue

        def peak(x, y, z):
            return 0.5 * (x - z) / min(x - 2 * y + z, -0.00001)

        points.append(
            [
                x,
                y,
                i - radius + peak(*score[j, i - 1 : i + 2]),
                j - radius + peak(*score[j - 1 : j + 2, i]),
                score[j, i],
            ]
        )
    if len(points) < 20:
        return
    pts = np.float64(points)
    train = pts[np.arange(len(pts)) % 4 != 0]
    val = pts[::4]
    delta = train[:, 2:4]
    tree = cKDTree(train[:, :2])
    d, k = tree.query(train[:, :2], k=7)
    consistent = (
        np.linalg.norm(delta - np.median(delta[k], axis=1), axis=1) < span * 0.68
    )
    train = train[consistent]
    if len(train) < 12:
        return
    tree = cKDTree(train[:, :2])

    def local(q):
        d, k = tree.query(q, k=10)
        w = (train[k, 4] ** 4) / ((d / span) ** 2 + 2) ** 1.55
        return (
            np.sum(w[:, :, None] * train[k, 2:4], axis=1) / np.sum(w, axis=1)[:, None]
        )

    error = np.linalg.norm(val[:, 2:4] - local(val[:, :2]), axis=1)
    passed = error < max(2.5, span * 0.46)
    if (
        passed.sum() < 6
        or passed.mean() < 0.47
        or cv.contourArea(cv.convexHull(np.float32(val[passed, :2])))
        < 0.07 * domain.sum()
    ):
        return
    y, x = np.where(m & domain)
    q = np.c_[x, y]
    shift = local(q)
    uv = np.zeros((*m.shape, 2), "f")
    uv[y, x] = xy(q + shift, mat)
    valid = np.zeros_like(m)
    valid[y, x] = cv.remap(np.float32(allowed), uv, None, 1)[y, x] > 0.999
    pred = np.zeros_like(o)
    pred[y, x] = cv.remap(o, uv, None, cv.INTER_CUBIC)[y, x]
    return (
        pred,
        valid,
        dict(
            inliers=len(train),
            checks=len(val),
            passed=passed.sum(),
            median=np.median(error),
            coverage=int(valid.sum()),
        ),
    )


def combine(o, m, owner, raw, ids, geo, rr):
    log = {}
    H = np.array(geo["log"]["orientation"])
    scale = np.sqrt(abs(np.linalg.det(H[:2, :2])))
    domain = owner == 1
    zone = domain & m
    center = np.rint(H[:2, 2]).astype(int)
    n, cc = cv.connectedComponents(np.uint8(zone))
    central = cc[center[1], center[0]]
    goal = zone & (cc != central)
    out = raw.copy()
    labels = ids.copy()
    donors = []
    for ang in (270, 90, 180, 45, 315):
        if not any(
            t.get("checks_passed", 0) >= 9 and t["angle"] == ang
            for t in rr["proposals"]
        ):
            continue
        result = register(o, m, domain, H @ rot(ang) @ np.linalg.inv(H), scale)
        if result is None:
            continue
        a, valid, stats = result
        log[ang] = stats
        donors.append((ang, a, valid & goal))
    if not donors:
        return out, labels, log
    used = np.zeros_like(m)
    for ang, a, valid in donors:
        missing = valid & ~used
        if not missing.any():
            continue
        a, valid = register_overlap(out, a, used, valid, scale, goal)
        keep = stitch(out, a, used, valid) if used.any() else valid
        out[keep] = a[keep]
        labels[keep] = 100 + ang
        used |= keep
    log["remaining"] = int((goal & ~used).sum())
    return out, labels, log


def register_overlap(base, a, used, valid, scale, goal):
    shared = used & valid
    if shared.sum() < 0.03 * scale**2:
        return a, valid
    x, y, w, h = cv.boundingRect(np.uint8(shared))
    r = np.s_[y : y + h, x : x + w]
    left = cv.cvtColor(base[r], 6)
    right = cv.cvtColor(a[r], 6)
    left[~shared[r]] = right[~shared[r]] = 127
    flow = cv.calcOpticalFlowFarneback(left, right, None, 0.5, 4, 27, 6, 7, 1.5, 0)
    inv = cv.calcOpticalFlowFarneback(right, left, None, 0.5, 4, 27, 6, 7, 1.5, 0)
    grid = np.float32(np.indices((h, w))[::-1].transpose(1, 2, 0))
    check = flow + cv.remap(inv, grid + flow, None, 1)
    reliable = (
        (distance(shared[r]) > 10)
        & (np.linalg.norm(flow, axis=2) < 0.045 * scale)
        & (np.linalg.norm(check, axis=2) < 2)
    )
    if reliable.sum() < 200:
        return a, valid
    points = np.argwhere(reliable)[::16]
    tree = cKDTree(points)
    yy, xx = np.where(valid)
    d, i = tree.query(np.c_[yy - y, xx - x], k=5)
    field = flow[tuple(points.T)]
    offset = np.mean(field[i], axis=1) * np.exp(-((d[:, 0:1] / (0.19 * scale)) ** 2))
    disp = np.zeros((*used.shape, 2), "f")
    _, region = cv.connectedComponents(np.uint8(goal))
    depth = distance(goal)
    large = np.bincount(region.ravel(), weights=(depth > 0.16 * scale).ravel()) > 0
    ramp = np.where(
        large[region[yy, xx]], np.clip((depth[yy, xx] - 2) / (0.13 * scale), 0, 1), 1
    )
    disp[yy, xx] = offset * ramp[:, None]
    disp = cv.GaussianBlur(disp, (0, 0), 3)
    uv = np.float32(np.indices(used.shape)[::-1].transpose(1, 2, 0)) + disp
    accept = valid & (cv.remap(np.float32(valid), uv, None, 1) > 0.999)
    trial = cv.remap(a, uv, None, cv.INTER_CUBIC)
    if (
        np.abs(trial[shared].astype("f") - base[shared]).mean()
        < 0.9 * np.abs(a[shared].astype("f") - base[shared]).mean()
    ):
        a[accept] = trial[accept]
    return a, valid
