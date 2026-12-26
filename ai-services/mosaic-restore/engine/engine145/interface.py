"""Align only a narrow overlap with an older accepted piece. Never sample its RGB as fill."""

import numpy as np, cv2 as cv


def seam_match(pic, valid, prior, old, use):
    # Compare like colours on the same side of each seam. One shift per
    # neighbourhood rather than an independent nearest colour per pixel.
    touch = (cv.dilate(np.uint8(use), np.ones((3, 3), "uint8")) > 0) & prior
    common = prior & valid
    if (touch & common).sum() < 10:
        return pic, valid, {}
    xy = np.stack(np.indices(valid.shape, dtype="f")[::-1], 2)

    def box(b):
        return cv.boxFilter(
            b.astype("f"), -1, (9, 9), normalize=False, borderType=cv.BORDER_CONSTANT
        )

    weights = box(common)
    best = np.full(prior.shape, 1e6, "f")
    shift = np.zeros_like(xy)
    for dx, dy in sorted(
        ((x, y) for y in range(-2, 3) for x in range(-2, 3)),
        key=lambda t: t[0] ** 2 + t[1] ** 2,
    ):
        rgb = np.roll(pic, (-dy, -dx), (0, 1))
        ok = common & np.roll(valid, (-dy, -dx), (0, 1))
        if dx > 0:
            ok[:, -dx:] = False
        if dx < 0:
            ok[:, :-dx] = False
        if dy > 0:
            ok[-dy:] = False
        if dy < 0:
            ok[:-dy] = False
        count = box(ok)
        cost = box(
            np.minimum(95, np.abs(rgb.astype("f") - old).mean(2)) * ok
        ) / np.maximum(count, 1) + 2 * np.hypot(dx, dy)
        take = (count >= 6) & (count >= weights * 0.8) & (cost < best)
        best[take] = cost[take]
        shift[take] = [dx, dy]
    anchors = touch & common & (best < 28)
    if anchors.sum() < 8:
        return pic, valid, {}

    def smooth(z):
        return cv.GaussianBlur(z, (19, 19), 3.0)

    w = smooth(anchors.astype("f"))
    disp = smooth(shift * anchors[:, :, None]) / np.maximum(w, 0.05)[:, :, None]
    safe = (
        cv.remap(valid.astype("f"), xy + disp, None, cv.INTER_LINEAR) > 0.99999
    ) & valid
    fixed = pic.copy()
    moved = safe & (np.max(np.abs(disp), axis=2) > 0.1)
    fixed[moved] = cv.remap(pic, xy + disp, None, cv.INTER_LINEAR)[moved]

    def err(b):
        return float(np.abs(b[touch & common].astype("f") - old[touch & common]).mean())

    pre = err(pic)
    post = err(fixed)
    log = dict(anchors=int(anchors.sum()), before=pre, after=post, used=post <= pre - 2)
    return (fixed if log["used"] else pic), valid, log


def seam_error(pic, valid, old, contact):
    """Keep the exact error in the cost while allowing small shifts at a high-contrast border."""
    y, x = np.where(contact)
    costs = np.zeros(valid.shape, np.float32)
    raw = np.abs(pic[y, x].astype("f") - old[y, x]).mean(1)
    best = np.where(valid[y, x], raw, 255)
    for dx in range(-2, 3):
        for dy in range(-2, 3):
            if dx * dx + dy * dy > 4:
                continue
            u = (x + dx).clip(0, valid.shape[1] - 1)
            v = (y + dy).clip(0, valid.shape[0] - 1)
            delta = np.abs(pic[v, u].astype("f") - old[y, x]).mean(1)
            best = np.minimum(
                best, np.where(valid[v, u], delta + 2 * np.hypot(dx, dy), 255)
            )
    costs[y, x] = np.where(valid[y, x], 0.35 * raw + 0.65 * best, 255)
    return costs
