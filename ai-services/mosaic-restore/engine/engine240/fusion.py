"""Constrain the aesthetic insert independently of the size of the connected loss."""

import cv2 as cv
import numpy as np
from engine230.regional import center, radius, finish_design, align, C
from joins.cut import distance
from engine230.regional import auto_center
import json
from .guard import guard


def fuse(obs, m, domain, z, rr, prior, ids, old, labels, p, record, probe, log):
    design = {}
    pack = center(obs, m, domain, z, rr, design)
    log["design"] = design
    if pack is None or probe.n < C["min_lines"]:
        log["decision"] = "no_supported_core"
        return
    draw, use, star = pack
    pose = design["pose"]
    x, y = np.rint(pose["center_xy"]).astype(int)
    # A complete medallion needs evidence around the entire field. Do not cut
    # a star at an intact pixel, nor trust an inferred outline without flank votes.
    if (
        not star[y, x]
        or (
            cv.dilate(star.astype("uint8"), np.ones((3, 3), "uint8")).astype(bool)
            & ~use
        ).any()
        or pose["sector_votes"] * 2 < pose["order"]
        or (use & ~domain).any()
    ):
        log["decision"] = "insufficient_flanks_or_clipped_star"
        return
    original_draw = draw.copy()
    current = record["selected"]
    accepted = current.startswith("designed_")
    # Use only the long connected extensions of the mask. Short lobes framing
    # the centre are not a reason to interrupt the original designed collar.
    r = radius(z, rr["symmetry"]) / pose["tip_radius"]
    _, parts = cv.connectedComponents(np.uint8(z & (r > 0.625)))
    extending = np.unique(parts[z & (r > 0.825)])
    far = np.isin(parts, extending[extending > 0])
    take = np.zeros_like(z)
    staged = obs.copy()
    if far.any() and (p / "hybrid_source.png").exists():
        stage = cv.imread(str(p / "hybrid_source.png"), -1)
        supported = far & (stage > 0) & domain & ~star
        if supported.sum() > 0.75 * far.sum():
            staged[supported] = cv.imread(str(p / "hybrid.png"))[supported]
            # When v2.3 has already aligned a recovered outer band, keep its
            # entire visible-side interface, including its local subpixel warp.
            if current == "boundary_only":
                staged[supported] = old[supported]
            # The pose, palette and star are locked from original observations.
            # Synthetic peripheral pixels are only an interface for the collar.
            cfg = json.loads(auto_center.CONFIG.read_text())
            cfg["max_gap_multiple"] = min(
                C["max_tip_fraction"] * pose["tip_radius"] / pose["gap_radius"], 2.15
            )
            link, why = auto_center.render(
                staged, m & ~supported, z & ~supported, rr, pose, cfg
            )
            log["transition_status"] = why
            if link is not None:
                inner, pixels, _, _ = link
                alternate = obs.copy()
                alternate[inner] = pixels
                take = supported & use
                draw[take] = staged[take]
                join = inner & use & ~star & (distance(~star) > 1)
                draw[join] = alternate[join]
    if (
        not accepted
        and (use.sum() < C["min_support"] * z.sum())
        and (not take.any() or ((z & ~use) & (labels == 0)).any())
    ):
        log["decision"] = "unsupported_outer_extension"
        return
    sharp, hybrid = finish_design(draw, use, obs, prior, ids, star, probe)
    raw = hybrid if "hybrid" in current else sharp
    if current == "designed_v1":
        raw = draw
    designed = old.copy()
    no_warp = old.copy()
    no_warp[use] = raw[use]
    if accepted:
        no_warp[star] = old[star]
    no_warp[take] = staged[take]
    if not accepted or take.any():
        designed = no_warp.copy()
        tuned = align(designed, z, (domain & ~m) | use, probe)
        if tuned is not None:
            movable = use & ~star
            if current == "boundary_only":
                movable &= ~take
            designed[movable] = tuned[0][movable]
    elif not current.endswith("_joined"):
        no_warp = designed.copy()
    protected, log["design_alignment"] = guard(no_warp, designed, probe, use & ~star)
    fusion = designed.copy()
    both = protected.copy()
    # Endpoint vetoes apply to displacement, not to the underlying new
    # medallion. Mixing incompatible old and new artwork breaks the flanks.
    log.update(
        decision="preserve_design" if accepted else "independent_design",
        supported_fraction=float(use.sum() / z.sum()),
        core=int(star.sum()),
        hybrid_support=int(take.sum()),
        rim=int(take.sum()),
        new_coverage=int((use & (labels == 0)).sum()),
    )
    if not np.array_equal(both[star], designed[star]):
        raise ValueError("Core changed during alignment")
    if accepted and not np.array_equal(both[star], old[star]):
        raise ValueError("Previously selected heart changed")
    guard_only = old
    if accepted:
        if not take.any():
            guard_only = protected
        elif current.endswith("_joined"):
            original = original_draw
            options = finish_design(original, use, obs, prior, ids, star, probe)
            unaligned = old.copy()
            unaligned[use & ~star] = options[int("hybrid" in current)][use & ~star]
            guard_only, log["prior_alignment"] = guard(
                unaligned, old, probe, use & ~star
            )
    return guard_only, fusion, both, use, star, take
