"""Postprocess assigned pixels only. Read local 1.13 diagnostics without revising geometry."""

import json
from pathlib import Path
import cv2 as cv, numpy as np
from .evidence import bounds, lab, pearl_map, pairs
from .photometry import wood_field, sheen
from .rim import match_rim

cfg = json.loads(Path(__file__).with_name("config.json").read_text())


def correct(photo, mask, old, src, frame, face):
    x, y, X, Y, r = bounds(mask)
    zone = np.s_[y:Y, x:X]
    m = mask[zone]
    fill = src[zone] > 0
    out = old.copy()
    material = np.zeros_like(mask, np.uint8)
    if not fill.any() or r < 32:
        return out, material, dict(reason="insufficient_support")
    inside = np.zeros_like(mask, np.uint8)
    outline = frame if "corners" in frame else face
    if outline.get("status") != "detected" or "corners" not in outline:
        return out, material, dict(reason="unsupported_face")
    cv.fillConvexPoly(inside, np.rint(outline["corners"]).astype("int32"), 1)
    inside = inside[zone] > 0
    fill = fill & inside
    # Erase even unresolved pixels before extracting any light evidence.
    safe = photo.copy()
    safe[mask] = 127
    base = old[zone].copy()
    base[m & ~fill] = 127
    z = lab(cv.GaussianBlur(base, (3, 3), 0.75))
    pr = pearl_map(z, inside & (~m | fill), r, cfg)
    anchors = pairs(safe, mask, frame, z, m, fill, inside, [x, y], r, cfg)
    wood, wi = wood_field(z, fill, r, anchors, cfg)
    pearl, pi = sheen(z, pr, m, fill, r, cfg)
    # Smooth corrections, never the underlying texture.
    bias = wood * (1 - pr[:, :, None]) + pearl
    extra = match_rim(z, m, fill, inside, r, bias)
    bias += extra
    bias = (
        cv.GaussianBlur(bias, (0, 0), 1.35)
        / np.maximum(0.05, cv.GaussianBlur(np.float32(fill), (0, 0), 1.35))[:, :, None]
    )
    bias = np.clip(bias, [-21, -10, -10], [32, 10, 10]).astype(np.float32)
    use = fill & (np.max(np.abs(bias), 2) > 0.35)
    if use.any():
        q = lab(base)[use] + bias[use]
        q[:, 0] = np.clip(q[:, 0], 0, 100)
        changed = cv.cvtColor(q[:, None], cv.COLOR_LAB2BGR)[:, 0]
        out[zone][use] = np.uint8(np.rint(np.clip(changed, 0, 1) * 255))
        material[zone][use] = np.where(
            pr[use] > 0.35, 2, np.where(np.linalg.norm(wood[use], axis=1) > 0.25, 1, 3)
        )
    return out, material, dict(wood=wi, pearl=pi)


def finish_material(photo, mask, base, first, dest, write):
    read = lambda p: json.loads(p.read_text())
    if mask.dtype != np.bool_ or photo.shape[:2] != mask.shape or not mask.any():
        raise ValueError("Invalid mask")
    prior = read(base / "report.json")
    old = cv.imread(str(base / "restored.png"))
    src = cv.imread(str(base / "restored_source.png"), -1)
    left = cv.imread(str(base / "unresolved_final.png"), 0)
    if (
        old is None
        or old.shape != photo.shape
        or src is None
        or src.shape != mask.shape
        or src[~mask].any()
        or not np.array_equal(old[~mask], photo[~mask])
        or not np.array_equal(left > 0, mask & (src == 0))
    ):
        raise ValueError("Invalid baseline")
    frame = read(base / "frame.json")
    face = read(first / "face.json") if (first / "face.json").exists() else {}
    out, materials, info = correct(photo, mask, old, src, frame, face)
    diff = np.any(old != out, axis=2)
    if (diff & (~mask | (src == 0))).any():
        raise RuntimeError("Unassigned pixels changed")
    dest.mkdir(exist_ok=True, parents=True)
    for name, pix in [
        ("restored", out),
        ("restored_source", src),
        ("unresolved_final", left),
        ("material_hint", materials),
        ("color_changes", np.uint8(diff) * 255),
    ]:
        write(dest / (name + ".png"), pix)
    return dict(
        version=cfg["version"],
        status=prior["status"],
        mode="local_material_correction" if diff.any() else "preserved_1.13",
        coverage=prior["coverage"],
        unresolved_pixels=prior["unresolved_pixels"],
        added_pixels=0,
        changed_pixels=int(diff.sum()),
        wood_pixels=int((diff & (materials == 1)).sum()),
        pearl_pixels=int((diff & (materials == 2)).sum()),
        rim_or_transition_pixels=int((diff & (materials == 3)).sum()),
        outside_changed=0,
        whole_box_eligibility="unknown",
        source_legend=prior["source_legend"],
        photometry=info,
    )
