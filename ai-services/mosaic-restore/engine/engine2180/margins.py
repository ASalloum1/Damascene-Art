"""Geometry first. Never trim a primary loss to make it fit a proposed face."""

import cv2 as cv
import numpy as np
from engine2140.pipeline import require, eligible
from engine2150.corner import detect
from engine2150.margins import ink
from engine2120.geometry import estimate


def additions(a, core, initial, faces, owner):
    require(
        np.array_equal(owner > 0, core) and np.all(owner <= 3),
        "Invalid primary ownership",
    )
    require(not (core & ~initial).any(), "Initial mask dropped primary loss")
    values = a.max(axis=2)
    pure = values == 0
    candidates = ink(a, core, initial) & ~core
    # Use connected evidence within two pixels. A painted black PNG has no
    # reason to absorb a darker wood grain just because the next pixel is bright.
    k = np.ones((3, 3), "uint8")
    near = cv.dilate(np.uint8(core & pure), k, iterations=2) > 0
    proposed = candidates | (near & pure & ~core)
    overlaps = np.zeros_like(owner)
    zones = np.zeros_like(owner)
    for i, face in enumerate(faces, 1):
        field = cv.fillConvexPoly(np.zeros_like(owner), np.int32(np.rint(face)), 1)
        overlaps += field
        zones[field > 0] = i
        require(
            not ((owner == i) & (field == 0)).any(), "Primary loss outside its face"
        )
    resolved = owner.copy()
    for i in range(1, 4):
        base = owner == i
        if not base.any():
            continue
        valid = proposed & (zones == i) & (overlaps == 1)
        solid = np.mean(pure[base]) >= 0.995
        evidence = pure if solid else pure | (candidates & (values <= 16))
        connected = base & (values <= 16)
        for _ in range(2):
            connected |= valid & evidence & (cv.dilate(np.uint8(connected), k) > 0)
        resolved[connected & valid] = i
    accepted = (resolved > 0) & ~core
    origin = np.uint8(core)
    origin[accepted & pure] = 2
    origin[accepted & ~pure] = 3
    stats = dict(
        core_pixels=int(core.sum()),
        legacy_proposed=int(candidates.sum()),
        proposed=int(proposed.sum()),
        outside=int((proposed & (overlaps == 0)).sum()),
        ambiguous=int((proposed & (overlaps > 1)).sum()),
        insufficient_evidence=int((proposed & (overlaps == 1) & ~accepted).sum()),
        retained=int(accepted.sum()),
        pure=int((origin == 2).sum()),
        mixed=int((origin == 3).sum()),
    )
    return resolved, origin, stats


def assess_cuboid(a, core, initial, painted):
    safe = a.copy()
    safe[core] = 127
    log, owner = detect(safe, core)
    require(np.array_equal(owner > 0, core), "Unassigned primary loss")
    if not painted or not eligible(log["area"]):
        return log, owner, core.copy(), np.uint8(core)
    faces = np.float32(log["corners"])
    require(faces.shape == (3, 4, 2), "Expected three faces")
    resolved, origin, stats = additions(a, core, initial, faces, owner)
    effective = origin > 0
    require(
        np.array_equal(resolved[core], owner[core])
        and np.array_equal(effective, resolved > 0),
        "Ownership changed",
    )
    area = estimate(dict(zip(("lid", "left", "right"), faces)), resolved)
    area["basis"] = "synthetic_closed_cuboid_three_adjacent_faces"
    require(
        area["upper"] + 1e-12 >= log["area"]["upper"], "Area decreased after expansion"
    )
    return (
        dict(log, core_area=log["area"], area=area, margins=stats),
        resolved,
        effective,
        origin,
    )
