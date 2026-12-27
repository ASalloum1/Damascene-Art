"""Automatic angular calibration and protected placement of the frozen Designed Center v1."""

import json
from pathlib import Path
import cv2 as cv
import numpy as np
from auto_face import polygon
from auto_hybrid import export_hybrid
from central_design_02 import design as v1

CONFIG = Path(__file__).with_name("auto_center.json")


def polar_grid(P, n, bins, outer):
    degrees = np.arange(n * bins) * 2 * np.pi / (n * bins)
    radii = np.arange(0, outer + 0.5, 0.5)
    pts = np.dstack((np.outer(radii, np.cos(degrees)), np.outer(radii, np.sin(degrees))))
    return cv.perspectiveTransform(np.float32(pts), np.array(P)), radii


def design_only_geometry(photo, mask, rr):
    """For a short visible ring, consider an aesthetic proposal only; never authorize retrieval."""
    from auto_symmetry import prepare, features, centers

    sym = rr["symmetry"]
    if sym.get("reason") != "insufficient_repetition" or rr["face"]["status"] != "detected":
        return None
    options = [
        p
        for p in sym["candidates"]
        if p["order"] in v1.CFG["orders"]
        and min(p["fit"], p["check"]) >= 0.46
        and p["check"] - p["nearby_angle"] >= 0.18
        and p["angular_sectors"] >= 0.65 * p["order"]
        and p["sample_pairs"] >= 850
    ]
    if len(options) != 1:
        return None
    p = options[0]
    im, ok, T = prepare(photo, mask, rr["face"])
    ft, valid = features(im, ok, 1.3)
    mid, score = centers(ft, valid, 81)
    if score < 0.32:
        mid, score = centers(ft, valid, 135)
    if abs(score - sym["center_score"]) > 0.001:
        return None
    uv = np.eye(3)
    uv[:2, :2] = p["basis"]
    uv[:2, 2] = mid
    P = np.linalg.inv(T) @ uv
    P /= P[2, 2]
    xy = P[:2, 2]
    if not np.isfinite(P).all() or np.any(xy < 0) or np.any(np.rint(xy) >= mask.shape[::-1]):
        return None
    return dict(
        rr,
        symmetry=dict(
            status="detected",
            order=p["order"],
            plane_px=P.tolist(),
            radial_support=p["radii"],
            center_xy=xy.tolist(),
            scope="aesthetic_only",
        ),
    )


def locate(photo, mask, pending, rr, cfg):
    sym = rr["symmetry"]
    if sym["status"] != "detected":
        return None, "symmetry_unconfirmed"
    n = sym["order"]
    if n not in v1.CFG["orders"]:
        return None, "unsupported_design_order"
    x, y = np.rint(sym["center_xy"]).astype(int)
    if not 0 <= x < mask.shape[1] or not 0 <= y < mask.shape[0]:
        return None, "center_outside_image"
    if not pending[y, x]:
        return None, "center_not_unresolved"
    face = polygon(mask.shape, rr["face"]["corners"])
    known = face & ~mask
    obs = photo.copy()
    obs[~known] = 127
    P = np.array(sym["plane_px"])
    bins = cfg["angular_bins"]
    low, high = sym["radial_support"]
    sample, r = polar_grid(P, n, bins, high * 1.12)
    visible = cv.remap(np.float32(known), sample, None, cv.INTER_LINEAR) > 0.99999
    gap = cv.remap(np.float32(pending), sample, None, cv.INTER_LINEAR) > 0.5
    radii = r[np.argmax(~gap, axis=0)]
    radii[gap.all(0)] = r[-1]
    core = float(np.percentile(radii, 3))
    if core < cfg["min_radius"] or np.mean(radii > core * 0.88) < 0.94:
        return None, "no_substantial_hidden_center"
    if np.mean(radii < core * 1.3) < cfg["min_gap_fraction"]:
        return None, "unbounded_center"
    # Fit converging, oppositely signed flanks in the aligned polar sectors. Only
    # native visible pixels participate. A partial rotation does not define the tip phase.
    g = cv.remap(cv.cvtColor(obs, cv.COLOR_BGR2GRAY), sample, None, cv.INTER_LINEAR)

    def fold(x):
        return x.reshape(len(r), n, bins)

    vis = fold(visible)
    signal = fold(g).astype(np.float32)
    count = vis.sum(1)
    profile = (signal * vis).sum(1) / np.maximum(count, 1)
    reliable = count >= max(3, int(np.ceil(0.40 * n)))
    candidates = []
    # Distances measured in the rectified coordinates of auto_symmetry.
    for tip in np.arange(core + 7, min(high * 1.07, core * 2.35) + 0.1, 1.0):
        for slope in (0.29, 0.43, 0.60, 0.82, 1.12):
            length = min(0.39 * tip, tip - core - 1, 0.38 * tip * 2 * np.pi / (n * slope))
            if length < 6:
                continue
            inward = np.linspace(1.5, length, 14)
            ii = np.rint(2 * (tip - inward)).astype(int)[:, None]
            off = np.arctan2(slope * inward, tip - inward) * bins * n / (2 * np.pi)
            shift = np.clip(np.rint(1.6 * bins * n / (2 * np.pi * (tip - inward))), 2, 9).astype(
                int
            )[:, None]
            j = np.arange(bins)[None, :]
            half = np.rint(off).astype(int)[:, None]
            a, b, c, d = [
                (j + v) % bins for v in (-half - shift, -half + shift, half - shift, half + shift)
            ]
            ok = reliable[ii, a] & reliable[ii, b] & reliable[ii, c] & reliable[ii, d]
            g1 = profile[ii, b] - profile[ii, a]
            g2 = profile[ii, c] - profile[ii, d]
            paired = (g1 + g2) * 0.5
            val = (paired * ok).sum(0) / np.maximum(1, ok.sum(0))
            score = np.abs(val) - 0.18 * (np.abs(g1 - g2) * ok).sum(0) / np.maximum(1, ok.sum(0))
            score[ok.sum(0) < 10] = -1
            j = int(score.argmax())
            if score[j] < cfg["min_axis_score"]:
                continue
            # Verify individual sector gradients, including the seam between sectors.
            raw = np.arange(n)[None, :] * bins + j
            indices = [
                (raw + v) % (n * bins)
                for v in (-half - shift, -half + shift, half - shift, half + shift)
            ]
            valid = np.logical_and.reduce([visible[ii, v] for v in indices])
            t1, t2, t3, t4 = [np.float32(g[ii, v]) for v in indices]
            flank = (t2 - t1 + t3 - t4) * 0.5 * np.sign(val[j])
            vote = (
                (flank * valid).sum(0) / np.maximum(1, valid.sum(0)) > cfg["min_axis_score"] * 0.65
            ) & (valid.sum(0) >= 9)
            # Favor long paired flanks over incidental short strokes.
            strength = score[j] * np.sqrt(length) * np.mean(vote)
            if (
                vote.sum() >= np.ceil(n * cfg["min_sector_fraction"])
                and min(vote[::2].sum(), vote[1::2].sum()) >= 2
            ):
                candidates.append(
                    (
                        strength,
                        dict(
                            tip_radius=float(tip),
                            phase_rad=float(2 * np.pi * j / (bins * n)),
                            sector_votes=int(vote.sum()),
                            flank_length=float(length),
                            flank_contrast=float(score[j]),
                            slope=float(slope),
                        ),
                    )
                )
    if not candidates:
        return None, "insufficient_visible_flanks"
    info = max(candidates, key=lambda x: x[0])[1]
    info.update(
        order=n,
        center_xy=sym["center_xy"],
        gap_radius=core,
        phase_deg=float(np.degrees(info["phase_rad"])),
        bounded_fraction=float(np.mean(radii < core * 1.3)),
    )
    return info, None


def smooth_collar(view, valid, q, n, A, core):
    """Continue each facet toward the centre along lines passing through its apex.
    Prefer the adjacent visible edge. Use a rotated sector only for a missing apex."""
    phi = np.arctan2(q[:, 1], q[:, 0])
    unit = 2 * np.pi / n
    angle = np.rint(phi / unit) * unit
    tip = np.column_stack([np.cos(angle), np.sin(angle)])
    size = float(np.linalg.norm(A[0]))
    r = np.linalg.norm(q, axis=1)
    needed = (r > core * 0.77) & (r < 1.38)
    color = np.zeros((len(q), 3))
    ok = np.zeros(len(q), bool)
    visible = np.float32(valid)
    im = view.astype(np.float32)
    # Distance along the estimated sides is measured on the rectified plane.
    direction = tip - q
    direction /= np.maximum(np.linalg.norm(direction, axis=1, keepdims=True), 0.0001)
    # When a whole apex is hidden, continuing its side all the way to a distant
    # edge creates a streak. Transport an adjacent intact facet instead.
    tip_visible = v1.sample(visible, tip @ A[:2] + A[2]) > 0.99999
    for k in sorted(range(n), key=lambda j: min(j, n - j)):
        left = np.flatnonzero(needed & ~ok & (tip_visible if k == 0 else True))
        if not len(left):
            break
        base = v1.rotate(q[left], k * unit) @ A[:2] + A[2]
        delta = v1.rotate(direction[left], k * unit) @ A[:2] / size
        limit = np.linalg.norm(tip[left] - q[left], axis=1) * size
        # A reliable counterpart near the original radius takes precedence over
        # an arbitrarily distant part of an occluded sector.
        if k:
            valid_apex = v1.sample(visible, v1.rotate(tip[left], k * unit) @ A[:2] + A[2]) > 0.99999
            limit[~valid_apex] = 0
        # Always follow the original sector outward first, preserving its light and edge phase.
        remain = np.arange(len(left))
        for step in np.arange(0, size * 0.68, 0.67):
            if not len(remain):
                break
            xy = base[remain] + step * delta[remain]
            chosen = v1.sample(visible, xy) > 0.99999
            if chosen.any():
                hit = remain[chosen]
                idx = left[hit]
                color[idx] = v1.sample(im, xy[chosen])
                ok[idx] = True
            remain = remain[(~chosen) & (limit[remain] > step)]
    return color, ok


def toned_textures(view, valid, radius):
    # Preserve the frozen six material levels but avoid sampling an entire contrasting
    # outline as the grain of a single tiny veneer piece.
    textures = v1.surface_materials(view, valid, radius)
    near = valid & (radius > 0.66) & (radius < 1.32)
    lum = cv.cvtColor(view, cv.COLOR_BGR2GRAY)
    levels = np.percentile(lum[near], [9, 30, 46, 66, 83, 97])
    out = []
    for level, tex in zip(levels, textures):
        patch = tex.astype(float)
        base = np.median(patch, axis=(0, 1))
        values = view[near & (np.abs(lum.astype(float) - level) < 7)]
        if len(values) < 10:
            values = view[near]
        tone = np.median(values, axis=0)
        variation = patch - base
        strength = min(1.0, 6.0 / max(1.0, float(variation.std())))
        out.append(np.clip(tone + np.clip(strength * variation, -13, 13), 0, 255))
    return out


def render(photo, mask, pending, rr, pose, cfg):
    """Reuse the frozen v1 faceted star, material sampler and inward collar in a local atlas."""
    face = polygon(mask.shape, rr["face"]["corners"])
    known = face & ~mask
    obs = photo.copy()
    obs[~known] = 125
    t = pose["tip_radius"]
    gap = pose["gap_radius"]
    n = pose["order"]
    scale = cfg["tip_radius_px"] / t
    mid = round(cfg["tip_radius_px"] * 1.39)
    size = 2 * mid + 1
    plane = np.array(rr["symmetry"]["plane_px"])
    H = np.array([[scale, 0, mid], [0, scale, mid], [0, 0, 1.0]]) @ np.linalg.inv(plane)
    view = cv.warpPerspective(obs, H, (size, size))
    valid = cv.warpPerspective(np.float32(known), H, (size, size)) > 0.99999
    view[~valid] = 125
    phase = pose["phase_rad"]
    c, s = np.cos(phase), np.sin(phase)
    A = np.float64([[c, s], [-s, c]]) * cfg["tip_radius_px"]
    A = np.vstack([A, [mid, mid]])
    yy, xx = np.indices(valid.shape)
    coords = (np.dstack([xx, yy]) - A[2]) @ np.linalg.inv(A[:2])
    radius = np.linalg.norm(coords, axis=2)
    near = valid & (radius > 0.66) & (radius < 1.32)
    strong = cv.erode(np.uint8(near), np.ones((11, 11), np.uint8)) > 0
    if strong.sum() < 300:
        return None, "too_few_material_samples"
    gray = cv.cvtColor(view, cv.COLOR_BGR2GRAY)
    lo, hi = np.percentile(gray[near], [9, 97])
    if hi - lo < cfg["min_color_span"]:
        return None, "flat_material_palette"
    # A percentile between disjoint colour bands can be absent on a quantized image.
    levels = np.percentile(gray[near], [9, 30, 46, 66, 83, 97])
    if any(not (np.abs(gray[near].astype(float) - level) < 7).any() for level in levels):
        return None, "sparse_material_palette"
    textures = toned_textures(view, valid, radius)
    if not all(im.shape == (9, 9, 3) and np.isfinite(im).all() for im in textures):
        return None, "invalid_textures"
    # Keep authored centre inside the fully missing disc. The rendering is a design hypothesis.
    core = min(gap / t, float(radius[valid].min())) * v1.CFG["core_radius_fraction"]
    if core <= 0:
        return None, "no_hidden_disk"
    q = coords[~valid]
    base, ok = smooth_collar(view, valid, q, n, A, core)
    star, mix = v1.medallion(q, n, core, textures)
    atlas = view.copy()
    atlas[~valid] = (
        np.rint(star * mix[:, None] + base * (1 - mix[:, None])).clip(0, 255).astype(np.uint8)
    )
    central = np.zeros_like(valid)
    central[~valid] = mix > 0.05
    atlas[central] = cv.GaussianBlur(atlas, (3, 3), 0.65)[central]
    supported = valid.copy()
    supported[~valid] = ok | (mix >= 0.9999)
    # Native compositing is restricted to pending pixels connected to the centre.
    x, y = np.rint(pose["center_xy"]).astype(int)
    px, py = np.where(pending & face)[::-1]
    native = cv.perspectiveTransform(np.float32(np.column_stack([px, py]))[:, None], H)[:, 0]
    dist = np.linalg.norm(native - mid, axis=1) / scale
    inside = dist <= gap * cfg["max_gap_multiple"]
    region = np.zeros_like(mask)
    region[py[inside], px[inside]] = True
    _, labels = cv.connectedComponents(np.uint8(region))
    if labels[y, x] == 0:
        return None, "no_connected_center"
    use = labels == labels[y, x]
    # Extend the alternative to the photographed boundary only in a narrow inner annulus.
    # Older, already filled pixels are kept intact in a separate protected output.
    inner = cv.distanceTransform(np.uint8(~use), cv.DIST_L2, 5)
    margin = max(2.0, float(np.sqrt(use.sum() / np.pi)) * 0.14)
    close = mask & face & (inner <= margin) & ~pending
    y2, x2 = np.where(close)
    if len(x2):
        pts = cv.perspectiveTransform(np.float32(np.column_stack([x2, y2]))[:, None], H)[:, 0]
        close[y2, x2] = np.linalg.norm(pts - mid, axis=1) < gap * scale * 1.14
    use |= close
    px, py = np.where(use)[::-1]
    native = cv.perspectiveTransform(np.float32(np.column_stack([px, py]))[:, None], H)[:, 0]
    good = v1.sample(np.float32(supported), native) > 0.99999
    if 1 - good.mean() > cfg["max_rim_fallback"]:
        return None, "incomplete_transition"
    if not good.all():
        from scipy.ndimage import distance_transform_edt

        nearest = distance_transform_edt(~supported, return_distances=False, return_indices=True)
        atlas[~supported] = atlas[tuple(nearest[:, ~supported])]
    sample = np.rint(v1.sample(atlas.astype(np.float32), native)).clip(0, 255).astype(np.uint8)
    med = v1.sample(np.float32(central), native) > 0.5
    info = dict(
        design_core_fraction=core,
        transition_fallback_px=int((~good).sum()),
        atlas_transform=H.tolist(),
        palette_bgr=[np.rint(np.median(tex, axis=(0, 1))).astype(int).tolist() for tex in textures],
    )
    return (use, sample, med, info), None


def finish_center(photo, mask, hybrid, geometry, dest, write):
    cfg = json.loads(CONFIG.read_text())
    original = cv.imread(str(hybrid / "hybrid.png"))
    labels = cv.imread(str(hybrid / "hybrid_source.png"), -1)
    rr = json.loads((geometry / "rotation.json").read_text())
    if (
        original is None
        or labels is None
        or original.shape != photo.shape
        or mask.shape != photo.shape[:2]
        or labels.shape != mask.shape
        or mask.dtype != bool
        or not mask.any()
        or not np.isin(labels, [0, 1, 2, 3]).all()
        or labels[~mask].any()
        or not np.array_equal(original[~mask], photo[~mask])
    ):
        raise ValueError("Invalid input, mask or hybrid source map")
    pending = mask & (labels == 0)
    if not np.all(original[pending] == 127):
        raise ValueError("Unexpected unresolved content")
    result = original.copy()
    source = labels.copy()
    weak = rr["symmetry"]["status"] != "detected"
    if weak:
        proposal = design_only_geometry(photo, mask, rr)
        if proposal is not None:
            rr = proposal
    pose, reason = locate(photo, mask, pending, rr, cfg)
    if pose is not None:
        pose["support"] = "short_ring_aesthetic_only" if weak else "verified_symmetry"
        pose["plane_px"] = rr["symmetry"]["plane_px"]
    protected = original.copy()
    info = {}
    if pose is not None:
        data, reason = render(photo, mask, pending, rr, pose, cfg)
        if data is not None:
            use, colors, med, info = data
            result[use] = colors
            protected[pending] = result[pending]
            # Taper only where the new transition meets a previous repair.
            retained = (labels > 0) & ~use
            if retained.any():
                dist = cv.distanceTransform(np.uint8(~retained), cv.DIST_L2, 5)
                band = use & (labels > 0) & (dist < 5)
                alpha = (dist[band, None] / 5).clip(0, 1)
                result[band] = np.rint(alpha * result[band] + (1 - alpha) * original[band]).astype(
                    np.uint8
                )
            source[use] = np.where(med, 5, 4)
    placed = source >= 4
    left = mask & (source == 0)
    if (
        (placed & ~mask).any()
        or not np.array_equal(protected[~pending], original[~pending])
        or not np.array_equal(result[~placed], original[~placed])
        or not np.array_equal(result[~mask], photo[~mask])
    ):
        raise ValueError("Design overwrote existing restoration")
    write(dest / "protected.png", protected)
    write(dest / "restored.png", result)
    write(dest / "designed.png", np.uint8(placed) * 255)
    write(dest / "restored_source.png", source)
    write(dest / "unresolved_final.png", np.uint8(left) * 255)
    return dict(
        status=("partial" if left.any() else "complete") if source.any() else "needs_review",
        center="alternative_design" if placed.any() else "skipped",
        reason=reason,
        pose=pose,
        render=info,
        prior_coverage=float((labels > 0).sum() / mask.sum()),
        coverage=float((source > 0).sum() / mask.sum()),
        designed_pixels=int(placed.sum()),
        medallion_pixels=int((source == 5).sum()),
        unresolved_pixels=int(left.sum()),
        outside_changed=0,
        protected_previous_changed=0,
        prior_rim_changed=int(((labels > 0) & np.any(result != original, axis=2)).sum()),
        whole_box_eligibility="unknown",
        settings=cfg,
        source_legend={
            0: "untouched or unresolved",
            1: "rotation",
            2: "APF",
            3: "hybrid",
            4: "designed transition",
            5: "Designed Center v1",
        },
    )


def export_center(photo, mask, work, write):
    prior = export_hybrid(photo, mask, work, write)
    (work / "hybrid_report.json").write_text(json.dumps(prior, indent=2))
    return finish_center(photo, mask, work, work, work, write)
