"""Reconstruct the foreground track from the lid's visible, oriented inlay profiles."""

from .crossings import direction
from .infer import sample
from . import CONFIG
import numpy as np
import cv2 as cv


def library(nodes, image, known, pitch):
    # Unit cell in the frame of the overpass. Make only the longitudinal axis periodic.
    table = {}
    t, u = np.mgrid[-0.64:0.641:65j, -0.50:0.501:64j]
    sources = []
    for n in nodes:
        if (
            not n["observed"]
            or n["trace"] in ("conflict", "ambiguous")
            or n["confidence"] < 0.18
        ):
            continue
        axis = n["pair"][n["order"]]
        tr = n["tracks"][n["order"]]
        if tr["amplitude"] < 0.105:
            continue
        cells = []
        for j in range(-2, 3):
            along = (j + u) * tr["pitch"] + tr["phase"]
            q = (
                tr["center"]
                + direction(tr["angle"]) * along[:, :, None]
                + direction(tr["angle"] + 90) * tr["width"] * t[:, :, None]
            )
            if sample(known, q).min() < 0.99999:
                continue
            cell = sample(image, q)
            level = cell[29:36, 27:37].mean() - cell[[16, 48], :].mean()
            if level < 106:
                continue
            cells.append(cell)
            sources.append(
                dict(
                    node=n["id"],
                    axis=axis,
                    cycle=j,
                    center=(
                        tr["center"]
                        + direction(tr["angle"]) * (j * tr["pitch"] + tr["phase"])
                    ).tolist(),
                )
            )
        if cells:
            table.setdefault(axis, []).extend(cells)
    learned = {}
    for axis, tiles in table.items():
        if len(tiles) < 5:
            continue
        stack = np.stack(tiles)
        # Register actual bright centres before combining cells. Limit aggregation to
        # high-contrast exemplars to avoid losing the corners of the square inlays.
        yy, xx = np.indices(stack.shape[1:3], dtype="f")
        mid = (abs(xx - 31.5) < 25) & (abs(yy - 32) < 14)
        ranked = []
        for cell in stack:
            g = cv.cvtColor(cell, cv.COLOR_BGR2GRAY)
            bright = np.maximum(g - 130, 0) * mid
            cx = float((bright * xx).sum() / max(1.0, bright.sum()))
            cy = float((bright * yy).sum() / max(1.0, bright.sum()))
            if abs(cx - 31.5) > 8 or abs(cy - 32) > 5:
                continue
            sharp = float(
                np.percentile(
                    cv.magnitude(cv.Sobel(g, -1, 1, 0), cv.Sobel(g, -1, 0, 1))[mid], 80
                )
            )
            ranked.append(
                (
                    sharp,
                    cv.remap(
                        cell,
                        xx + cx - 31.5,
                        yy + cy - 32,
                        None,
                        cv.INTER_CUBIC,
                        borderMode=cv.BORDER_REFLECT,
                    ),
                )
            )
        if len(ranked) < 3:
            continue
        aligned = np.stack([z for _, z in sorted(ranked, key=lambda v: -v[0])[:9]])
        motif = np.median(aligned, axis=0).astype("f")
        # Retain the empirical dark and bright colours while sharpening the boundary.
        dark = np.median(aligned[:, [16, 48]], axis=(0, 1, 2))
        light = np.median(aligned[:, 28:37, 27:37], axis=(0, 1, 2))
        p = np.clip((motif - dark) / np.maximum(light - dark, 60), 0, 1)
        p = p**2.05 / (p**2.05 + (1 - p) ** 2.05)
        motif = dark + (light - dark) * p
        learned[axis] = motif
    return learned, sources


def stamp(n, tiles, grid, pitch):
    # Top and bottom track coordinates are independent. The cut is normal to the top.
    top = n["order"]
    under = 1 - top
    tr = n["tracks"][top]
    axis = n["pair"][top]
    z = grid - tr["center"]
    length = z @ direction(tr["angle"])
    side = z @ direction(tr["angle"] + 90) / tr["width"]
    along = (length - tr["phase"]) / tr["pitch"]
    across = (grid - n["p"]) @ direction(n["angles"][under] + 90) / n["widths"][under]
    a = np.abs(side)
    b = np.abs(across)
    coord = np.dstack([((along + 0.5) % 1) * 63, (side + 0.64) * 50])
    fill = cv.remap(
        tiles[axis],
        np.float32(coord),
        None,
        cv.INTER_CUBIC,
        borderMode=cv.BORDER_REPLICATE,
    )
    # A narrow sliver of shell separates both rails only where the lower strip passes under.
    separation = np.exp(-0.5 * ((a - 0.552) / 0.054) ** 2) * np.clip(
        (0.65 - b) / 0.14, 0, 1
    )
    ink = np.clip((0.52 - a) / 0.085, 0, 1)
    rim = np.clip((0.69 - a) / 0.10, 0, 1)
    stay = np.clip((3.10 - np.abs(length / pitch)) / 0.95, 0, 1)
    return fill, ink * stay, separation * stay * rim, b


def render(base, source, mask, A, nn, tiles, light, pitch):
    y, x = np.where(mask & (source == 26))
    box = np.s_[y.min() : y.max() + 1, x.min() : x.max() + 1]
    uv = np.dstack(np.indices(base[box].shape[:2], dtype="f")[::-1]) + np.float32(
        [x.min(), y.min()]
    )
    q = cv.perspectiveTransform(uv, A)
    out = base.copy()
    alpha = np.zeros(uv.shape[:2], "f")
    ids = np.zeros_like(alpha, "i")
    for n in nn:
        n["pixels"] = 0
        if n["trace"] in ("conflict", "ambiguous"):
            continue
        if n["pair"][n["order"]] not in tiles:
            continue
        hit = (source[box] == 26) & (
            np.sum((q - n["p"]) ** 2, axis=2) < (3.55 * pitch) ** 2
        )
        if hit.sum() < 70:
            continue
        xx, yy, w, h = cv.boundingRect(np.uint8(hit))
        sl = np.s_[yy : yy + h, xx : xx + w]
        tr = n["tracks"][n["order"]]
        if (
            tr["amplitude"] < 0.095
            or n["confidence"] < 0.12
            and len(n["neighbors"]) < 1
        ):
            continue
        tex, ink, sep, across = stamp(n, tiles, q[sl], pitch)
        basepatch = np.float32(base[box][sl])
        mix = CONFIG["inlay_mix"] * ink
        # Promote a continuous dark ribbon while keeping genuine local variations.
        pred = basepatch + (tex - basepatch) * mix[:, :, None]
        pred += CONFIG["separation"] * sep[:, :, None] * np.maximum(0, light - pred)
        strength = (mix + sep) * hit[sl]
        use = (strength > alpha[sl]) & (strength > 0.012)
        if use.sum() < 28:
            continue
        out[box][sl][use] = np.uint8(np.clip(pred[use] + 0.5, 0, 255))
        alpha[sl][use] = strength[use]
        ids[sl][use] = n["id"] + 1
    for n in nn:
        n["pixels"] = int((ids == n["id"] + 1).sum())
    labels = np.zeros_like(source, "uint16")
    labels[box] = ids
    return out, labels
