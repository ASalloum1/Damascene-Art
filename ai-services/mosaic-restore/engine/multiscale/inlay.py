"""Alternative center. All texture sampling is from measured unmasked pixels."""

import numpy as np
import cv2 as cv
from auto_center import toned_textures, v1, polygon
from multiscale.rings import CFG


def motif(uv, pose, tex):
    n = pose["order"]
    r = np.linalg.norm(uv, axis=1)
    theta = np.arctan2(uv[:, 1], uv[:, 0])
    step = 2 * np.pi / n
    a = (theta + step / 2) % step - step / 2
    j = np.rint(theta / step).astype(int)
    # Folded, outlined facets between the inner star and the outer band of inlay.
    x = r * np.cos(a)
    y = r * np.abs(np.sin(a))
    outer = x + y / np.tan(np.pi / n) * 0.47
    z = np.where((a > 0) ^ (j % 2 == 0), 3, 4)
    line = np.abs(outer - 1.11)
    z = np.where(outer > 1.11, 1, z)
    z = np.where(line < 0.045, 0, z)
    z = np.where(line < 0.021, 5, z)
    z = np.where(y < 0.012, 1, z)
    # Fine alternating outlines separate the nested lozenges at the foot of the rays.
    b = step / 2 - np.abs(a)
    along = r * np.cos(b)
    cross = r * np.sin(b)
    facet = np.abs(along - 1.24) / 0.49 + cross / (0.93 * np.sin(np.pi / n))
    z = np.where(facet < 1.11, 0, z)
    z = np.where(facet < 1.05, 5, z)
    z = np.where(facet < 0.97, 0, z)
    z = np.where(facet < 0.90, 3, z)
    z = np.where(facet < 0.85, 1, z)
    z = np.where(facet < 0.73, np.where((cross * 1.35 < abs(along - 1.24)), 4, 2), z)
    z = np.where(facet < 0.28, 0, z)
    pieces = np.empty((len(uv), 3))

    def mirror(v):
        return 8 - np.abs(v % 16 - 8)

    xy = np.column_stack([mirror(x * 120), mirror(y * 120)])
    for k, t in enumerate(tex):
        sel = z == k
        if sel.any():
            pieces[sel] = v1.sample(np.float32(t), xy[sel])
    core, alpha = v1.medallion(
        uv,
        n,
        0.95,
        [
            tex[0],
            tex[1],
            0.50 * tex[0] + 0.50 * tex[2],
            tex[3],
            0.60 * tex[4] + 0.40 * tex[5],
            tex[5],
        ],
    )
    return pieces * (1 - alpha[:, None]) + core * alpha[:, None], alpha


def consensus(photo, visible, plane, xy, n):
    # A proposal estimates one periodic texture, never an individual unverified donor patch.
    # Require two or more observations at a given radius and angle.
    import warnings

    vals = []
    for i in range(1, n):
        uv = v1.rotate(xy, i * 2 * np.pi / n)
        q = cv.perspectiveTransform(np.float32(uv[:, None]), plane)[:, 0]
        ok = v1.sample(visible, q) > 0.99999
        v = v1.sample(photo, q)
        v[~ok] = np.nan
        vals.append(v)
    vals = np.stack(vals)
    count = np.isfinite(vals[:, :, 0]).sum(0)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        median = np.nanmedian(vals, axis=0)
        mad = np.nanmedian(np.abs(vals - median[None]).mean(2), axis=0)
    return np.nan_to_num(median), count, np.nan_to_num(mad, nan=255)


def synthesize(photo, mask, pending, rr, pose):
    n = pose["order"]
    P = np.array(pose["plane_px"])
    inv = np.linalg.inv(P)
    gap = pose["gap_radius"]
    face = polygon(mask.shape, rr["face"]["corners"])
    known = face & ~mask
    raw = photo.copy()
    raw[~known] = 0
    side = 601
    scale = 175 / gap
    T = np.array([[scale, 0, 300], [0, scale, 300], [0, 0, 1.0]]) @ inv
    atlas = cv.warpPerspective(raw, T, (side, side))
    visible = cv.warpPerspective(np.float32(known), T, (side, side)) > 0.99999
    y, x = np.indices((side, side))
    rad = np.hypot(x - 300, y - 300) / 220
    ring = visible & (rad > 0.66) & (rad < 1.32)
    light = cv.cvtColor(atlas, cv.COLOR_BGR2GRAY)[ring]
    if (
        cv.erode(np.uint8(ring), np.ones((11, 11), np.uint8)).sum() < 300
        or np.ptp(np.percentile(light, [9, 97])) < 32
    ):
        return None, "weak_material_evidence"
    if any(
        not (np.abs(light.astype(float) - v) < 7).any()
        for v in np.percentile(light, [9, 30, 46, 66, 83, 97])
    ):
        return None, "sparse_palette"
    tex = toned_textures(atlas, visible, rad)
    if not all(t.shape == (9, 9, 3) and np.isfinite(t).all() for t in tex):
        return None, "bad_palette"
    cx, cy = np.rint(pose["center_xy"]).astype(int)
    _, labels = cv.connectedComponents(np.uint8(pending & face))
    if not labels[cy, cx]:
        return None, "outside_plane"
    component = labels == labels[cy, cx]

    def points(sel):
        return cv.perspectiveTransform(
            np.float32(np.column_stack(np.where(sel)[::-1]))[:, None], inv
        )[:, 0]

    use = component.copy()
    use[component] = np.linalg.norm(points(component), axis=1) <= gap * CFG["max_center_extent"]
    # Exclude masks that escape the motif even if a narrow spur biases the radial maximum.
    uv0 = points(component)
    if (np.linalg.norm(uv0, axis=1) > 1.55 * gap).mean() > 0.095:
        return None, "excess_outer_area"
    if use.sum() < CFG["min_component_fraction"] * component.sum():
        return None, "connected_to_remote_loss"
    uv = points(use)
    unit = v1.rotate(uv, -pose["phase_rad"]) / gap
    proposal, alpha = motif(unit, pose, tex)
    radial = np.linalg.norm(unit, axis=1)
    # Synthesize the outside of the design from robust repeated colour observations.
    idx = np.flatnonzero(radial > 0.91)
    count = 0
    if len(idx):
        med, c, mad = consensus(np.float32(raw), np.float32(known), P, uv[idx], n)
        w = np.clip((radial[idx] - 0.99) / 0.07, 0, 1) * (c >= 2)
        w *= np.clip((100 - mad) / 42, 0, 1)
        # At larger radii a different frame order may be supported.
        frame = pose.get("frame_order")
        if frame and frame != n and n % frame == 0:
            alt, ac, ad = consensus(np.float32(raw), np.float32(known), P, uv[idx], frame)
            prefer = (radial[idx] > 1.24) & (ac >= 2) & (ad < 40)
            med[prefer] = alt[prefer]
            w[prefer] = 1.0
        proposal[idx] = proposal[idx] * (1 - w[:, None]) + med * w[:, None]
        count = int((w > 0.5).sum())
    temp = photo.copy()
    temp[use] = np.uint8(np.clip(np.rint(proposal), 0, 255))
    # Do not let an unfilled masked pixel contribute to antialiasing.
    inside = cv.erode(np.uint8(use), np.ones((5, 5), np.uint8)) > 0
    temp[inside] = cv.GaussianBlur(temp, (5, 5), 0.62)[inside]
    return (use, temp[use], alpha > 0.5, dict(consensus_pixels=count)), None
