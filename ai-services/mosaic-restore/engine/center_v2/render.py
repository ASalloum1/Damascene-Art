"""Designed Center v2. Restricted to declared aesthetic pixels of a prior design."""

import cv2 as cv, numpy as np
from .ornament import CFG, detect
from .join import offsets, contact
from .color import balance
from .facets import atlas, palette


def sample(atlas, H, xy, scale):
    # Area integration of the geometry in the native camera plane.
    num = 3 if scale > 110 else 4
    grid = (np.arange(num) + 0.5) / num - 0.5
    values = np.zeros((len(xy), 3), np.float32)
    for x in grid:
        for y in grid:
            uv = cv.perspectiveTransform((xy + np.float32([x, y]))[:, None], H)
            values += cv.remap(atlas, uv, None, cv.INTER_LINEAR, borderMode=cv.BORDER_REFLECT_101)[
                :, 0
            ]
    return values / (num * num)


def draw(photo, known, use, prior, p):
    n = p["order"]
    if n not in (8, 10, 12, 16) or not use.any() or (known & use).any():
        return None, "invalid_support"
    H = np.array(p["plane_px"]) @ np.diag([p["gap_radius"], p["gap_radius"], 1.0])
    if not np.isfinite(H).all() or abs(np.linalg.det(H)) < 1e-8:
        return None, "invalid_pose"
    jac = H[:2, :2] - np.outer(H[:2, 2], H[2, :2])
    scale = float(np.sqrt(abs(np.linalg.det(jac))))
    if scale * 2 * np.pi / n < CFG["min_ray_spacing_px"]:
        return None, "insufficient_resolution"
    raw = photo.copy()
    raw[~known] = 0
    tones = palette(raw, known, H)
    if tones is None:
        return None, "insufficient_palette"
    angle = p["phase_rad"] - np.pi / n
    fit = detect(raw, known, H, n, angle, scale)
    ids, A, mode = atlas(n, angle, fit, scale)
    rng = np.random.default_rng(CFG["seed"])
    side = ids.shape[0]
    # Slight anisotropic grain in design space, without blurring the inlay outlines.
    noise = np.zeros(ids.shape, np.float32)
    for ratio, amp in [(1.0, 2.0), (0.32, 3.8), (0.09, 3.2)]:
        k = max(10, round(ratio * scale * 4))
        noise += amp * cv.resize(
            rng.standard_normal((k, max(k // 4, 9)), dtype=np.float32),
            (side, side),
            interpolation=cv.INTER_CUBIC,
        )
    paint = np.uint8(np.clip(tones[ids] + noise[:, :, None], 0, 255))
    xy = np.float32(np.column_stack(np.where(use)[::-1]))
    inv = np.linalg.inv(H)
    uv = cv.perspectiveTransform(xy[:, None], inv)[:, 0]
    radii = np.linalg.norm(uv, axis=1)
    if not np.isfinite(uv).all() or radii.max() > 2.02:
        return None, "invalid_extent"
    registered = 0
    if mode != "compact_facets":
        delta, registered = offsets(raw, known, use, paint, A @ inv, scale)
        xy += delta
    samples = np.vstack(
        [sample(paint, A @ inv, b, scale) for b in np.array_split(xy, 1 + len(xy) // 28000)]
    )
    # Keep the existing exterior beyond the fitted ornament. Only the transition is cross-faded.
    if mode == "fitted_lozenges":
        t = np.arctan2(uv[:, 1], uv[:, 0]) - fit["angle"]
        d = (t + np.pi / n) % (2 * np.pi / n) - np.pi / n
        edge = (fit["center"] + fit["radius"] * 1.04) / (np.cos(d) + np.abs(np.sin(d)))
        outer = np.maximum(fit["center"] * 1.10, edge)
    elif mode == "compact_facets":
        outer = 1.12
    else:
        outer = 1.56
    blend = np.clip((radii - outer + 0.012) / 0.053, 0, 1)
    samples, calibration = balance(samples, raw, known, H, CFG)
    samples += blend[:, None] * (prior[use] - samples)
    samples, contact_count = contact(raw, known, use, samples, scale)
    return (
        np.uint8(np.rint(samples).clip(0, 255)),
        dict(
            mode=mode,
            calibration=calibration,
            registered=registered,
            contact_pixels=contact_count,
            scale_px=scale,
            order=n,
            fit=fit,
            tones_bgr=tones.tolist(),
            geometry_pixels=int((blend < 1).sum()),
        ),
    ), None
