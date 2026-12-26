"""Generate planar proposals. Only accept pixels that intersect the original unresolved mask."""

import cv2 as cv, numpy as np
from .layout import *
from .panel import FRAME, rectify, detect, synth


def render(canvas, src, region, quad, tile, code, canonical=FRAME):
    if not region.any():
        return
    H = cv.getPerspectiveTransform(np.float32(quad), np.float32(canonical))
    xy = np.float32(np.column_stack(np.where(region)[::-1]))
    for pts in np.array_split(xy, 1 + len(xy) // 27000):
        q = project(H, pts)
        rgb = cv.remap(
            tile, q[:, None], None, cv.INTER_LINEAR, borderMode=cv.BORDER_REPLICATE
        )[:, 0]
        x, y = np.int32(pts).T
        canvas[y, x] = rgb
        src[y, x] = code


def wall_result(photo, mask, f, old, src, rotation):
    photo = photo.copy()
    photo[mask] = 127
    image = old.copy()
    labels = src.copy()
    layout, reason = find(photo, mask, f)
    if not layout:
        return image, labels, dict(reason=reason)
    q = layout["front"]
    p = layout["inner"]
    r = layout["ends"]
    wall, ok, H = rectify(photo, ~mask, q)
    info = detect(wall, ok)
    if not info:
        return image, labels, dict(reason="unverified_panel")
    res = synth(wall, ok, info)
    if res is None:
        return image, labels, dict(reason="uncertain_pitch")
    tile, valid = res
    if valid.mean() < CFG["min_wall_support"]:
        return image, labels, dict(reason="insufficient_material")
    tile = cv.inpaint(tile, np.uint8(~valid) * 255, 3, cv.INPAINT_NS)
    hole = mask & (labels == 0)
    front = polygon(mask.shape, q) & hole
    render(image, labels, front, q, tile, 16)
    # Geometric support ends before the outer silhouette. Keep out of the cloth.
    near = q[1]
    far = r[1]
    vd = q[2] - q[1]
    other = q[3] - q[0]
    # The far end recedes towards the vanishing point as the walls descend.
    shrink = np.linalg.norm(q[2] - q[3]) / np.linalg.norm(q[1] - q[0])
    offset = (vd + other) / 2
    far_bottom = far + offset * 0.83 + (far - q[:2].mean(0)) * (shrink - 1) * 0.92
    side = np.array([near, far, far_bottom, q[2]])

    if cv.isContourConvex(np.float32(side)) and cv.contourArea(
        np.float32(side)
    ) > 0.04 * cv.contourArea(np.float32(q)):
        # Protect a margin along the far wall edge; never use the fabric as a donor.
        support = side.copy()
        support[1] += CFG["side_end_margin"] * (near - far)
        support[2] += CFG["side_end_margin"] * (q[2] - far_bottom)
        support[2:] = (
            support[1::-1] + (support[2:] - support[1::-1]) * CFG["side_depth_fraction"]
        )
        use = polygon(mask.shape, support) & hole & (labels == 0)
        # The oblique projection strongly minifies wall depth. Prefilter to prevent aliasing.
        compressed = cv.GaussianBlur(tile, (3, 11), 0.65, sigmaY=2.2)
        side_tile = np.uint8(np.clip(compressed.astype("f") * 0.82 + 48, 0, 255))
        render(image, labels, use, side, side_tile, 17)
    from .rim import fill_lip

    info.update(fill_lip(photo, mask, image, labels, layout, rotation))
    info.update(
        front=q.tolist(),
        side=side.tolist(),
        flank_depths=layout["depths"],
        lip=layout["top"],
    )
    return image, labels, info
