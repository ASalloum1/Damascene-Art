"""Small bounded registration to the observed line endpoints. No texture synthesis."""

from .score import sample, profile, deriv, cv, np


def register(sc, im, done):
    if sc.n < 8:
        return
    # Find normal displacements on early samples, with signed polarity.
    grid = sc.xy[:, 0]
    dx, dy = deriv(im)
    gx, gy = sample(dx, grid), sample(dy, grid)
    g = gx * sc.nrm[:, 0, None] + gy * sc.nrm[:, 1, None]
    off = np.arange(27)[None, :] - sc.z[:, None]
    strength = np.clip(g / sc.amp[:, None], 0, 1.35)
    probability = (
        strength
        * np.exp(-0.5 * (off / 3.2) ** 2)
        * (sample(np.float32(done), grid) > 0.99)
    )
    idx = probability.argmax(1)
    shift = off[np.arange(len(idx)), idx]
    ok = (probability.max(1) > 0.32) & (abs(shift) <= 4)
    if ok.sum() < 6 or (abs(shift[ok]) > 0).sum() < 3:
        return
    p = grid[ok, 13]
    normal = sc.nrm[ok]
    delta = shift[ok]
    # Kernel regression on normal components constrains perpendicular lines independently.
    spread = 20
    D = np.sum((p[:, None] - p[None]) ** 2, axis=2)
    M = np.exp(-D / (2 * spread**2)) * (normal @ normal.T)
    coeff = np.linalg.solve(M + 0.27 * np.eye(len(p)), delta)
    Y, X = np.mgrid[0 : im.shape[0] + 5 : 5, 0 : im.shape[1] + 5 : 5]
    xy = np.stack([X, Y], axis=-1).reshape(-1, 2).astype("f")
    vec = np.zeros_like(xy)
    for i in range(0, len(p), 50):
        sl = slice(i, i + 50)
        u = p[sl].astype("f")
        dist = np.maximum(0, (xy**2).sum(1)[:, None] + (u**2).sum(1) - 2 * (xy @ u.T))
        vec += np.exp(-dist / (2 * spread**2)) @ (coeff[sl, None] * normal[sl])
    vec *= np.minimum(
        1, 3.8 / np.maximum(np.linalg.norm(vec, axis=1, keepdims=True), 0.01)
    )
    y, x = np.indices(sc.t.shape, dtype="f")
    d = cv.remap(vec.reshape(*X.shape, 2), x / 5, y / 5, cv.INTER_LINEAR)
    dist = cv.distanceTransform(np.uint8(done), cv.DIST_L2, 5)
    delta = d * np.minimum(1, dist[:, :, None] / 5.0)
    loc = np.stack([x, y], axis=-1) + delta
    safe = sample(np.float32(done), loc) > 0.9999
    use = safe & done & (np.linalg.norm(delta, axis=2) > 0.12)
    if use.sum() < 100:
        return
    raw = cv.remap(im, loc, None, cv.INTER_CUBIC)
    edge = use & (sample(dist, loc) < 3)
    raw[edge] = sample(im, loc)[edge]
    return (
        raw,
        use,
        dict(anchors=len(p), max_offset=float(np.linalg.norm(delta, axis=2).max())),
    )
