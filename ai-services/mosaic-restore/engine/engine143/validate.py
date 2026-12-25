"""Refine using a farther ring and check on the unseen near ring.
Only the convex support of matching texture samples can be transferred.
"""

from .search import C, cv, np, project, hom, shift


def corr(u, v):
    u = u - u.mean()
    v = v - v.mean()
    return float((u @ v) / max(1.0, np.linalg.norm(u) * np.linalg.norm(v)))


def refine(hp, ok, loss, K, info):
    x, y, w, h = cv.boundingRect(np.uint8(loss))
    x = max(0, x - 39)
    y = max(0, y - 39)
    s = np.s_[y : y + h + 78, x : x + w + 78]
    T = shift(x, y)
    dst = hp[s]
    size = dst.shape[::-1]

    def pull(b, L):
        return cv.warpAffine(
            b, (L @ T)[:2], size, flags=cv.INTER_LINEAR | cv.WARP_INVERSE_MAP
        )

    dist = cv.distanceTransform(np.uint8(~loss[s]), cv.DIST_L2, 5)
    train = (dist >= 12) & (dist <= 32) & ok[s]
    valid = pull(np.float32(ok), K) > 0.999
    use = train & valid
    if use.sum() < 200:
        return
    src = pull(hp, K)
    # Fit on outer-ring feature centers. The validation centers are disjoint,
    # though neighboring descriptors and filters can share image context.
    g = lambda q: np.clip(q * 48 + 128, 0, 255).astype("uint8")
    a, b = g(dst), g(src)
    pts = cv.goodFeaturesToTrack(a, 320, 0.012, 4, mask=np.uint8(use), blockSize=5)
    if pts is None or len(pts) < 8:
        return
    kw = dict(winSize=(11, 11), maxLevel=0, criteria=(3, 14, 0.01))
    q, ok1, err = cv.calcOpticalFlowPyrLK(a, b, pts, None, **kw)
    back, ok2, _ = cv.calcOpticalFlowPyrLK(b, a, q, None, **kw)
    good = (
        (ok1 * ok2 > 0)
        & (err < 36)
        & (np.linalg.norm(pts - q, axis=2) < 5)
        & (np.linalg.norm(pts - back, axis=2) < 0.9)
    )
    p = pts[good]
    q = q[good]
    if len(p) < 7:
        return
    A, flag = cv.estimateAffine2D(
        p, q, ransacReprojThreshold=1.65, maxIters=600, confidence=0.99
    )
    if A is None or flag.sum() < 6:
        return
    p = p[flag.ravel() > 0]
    if np.linalg.norm(A[:, :2] - np.eye(2)) > 0.15:
        return
    hull = cv.convexHull(p)
    if cv.contourArea(hull) < 0.22 * loss.sum():
        return
    L = K @ T @ hom(A) @ np.linalg.inv(T)
    raw = pull(hp, L)
    valid = pull(np.float32(ok), L) > 0.999
    check = (dist >= 3) & (dist < 8) & ok[s] & valid
    if check.sum() < 120:
        return

    # Assign each point a local correlation and require broad spatial
    # agreement around the missing region, not merely a coincident line.
    def sums(u):
        return cv.boxFilter(u * np.float32(check), -1, (25, 25), normalize=False)

    xx = sums(dst * dst)
    yy = sums(raw * raw)
    loc = sums(dst * raw) / np.maximum(1, np.sqrt(np.maximum(0, xx * yy)))
    high = check & (loc >= C["check"]) & (xx > 18) & (yy > 18)
    if high.sum() < 100:
        return
    sy, sx = np.where(loss[s])
    cy, cx = np.mean(sy), np.mean(sx)

    def angles(x, y):
        return (
            np.int32((np.arctan2((y - cy) / h, (x - cx) / w) + np.pi) * 6 / np.pi) % 12
        )

    ry, rx = np.where(high)
    bins = np.bincount(angles(rx, ry), minlength=12)
    strong = np.count_nonzero(bins >= 12)
    if strong < 3:
        return
    confidence = corr(dst[high], raw[high])
    support = cv.fillConvexPoly(np.zeros_like(dst, "uint8"), np.int32(hull), 1)
    # Bound propagation by the distribution of agreements on the validation rim.
    confirmed = cv.fillConvexPoly(
        np.zeros_like(support), cv.convexHull(np.int32(np.column_stack([rx, ry]))), 1
    )
    support &= cv.dilate(confirmed, np.ones((13, 13), "uint8"))
    support &= np.uint8(valid)
    inside = loss[s] & np.bool_(support)
    share = float(inside.sum() / loss.sum())
    if share < 0.08:
        return
    # For a partial band the validation set is restricted to the convex
    # support of its training matches, never chosen by validation residual.
    footprint = cv.fillConvexPoly(np.zeros_like(support), np.int32(hull), 1)
    local = check & (footprint > 0)
    if local.sum() < 120:
        return
    v = corr(dst[local], raw[local])
    if v < 0.30:
        return
    info.update(
        matrix_rect=L.tolist(),
        fit=len(p),
        sectors=int(strong),
        check_pixels=int(local.sum()),
        agreement=int(high.sum()),
        correlation=v,
        local_correlation=confidence,
        supported=share,
    )
    mask = np.zeros_like(loss, "uint8")
    mask[s] = support
    return L, mask, info
