"""Opt-in v1.32 alternative for large unresolved lozenges on eligible boxes."""

import json
import numpy as np
import cv2 as cv
from local import sha, verify, write_image, load
from translation.pipeline import seam
from .limit import assess
from .shape import geom, refine
from .paint import compose, library


def preflight(image, mask_file, **opts):
    photo = load(image.parent, image.name)
    mask = load(mask_file.parent, mask_file.name, True)
    area, face = assess(photo, mask, **opts)
    return photo, mask, area, face


def propose(photo, mask, before, pending, face, info):
    def reject(reason):
        info["decision"] = reason
        return before, np.zeros_like(mask)

    if not face or face.get("mask_outside_face", 1) != 0:
        return reject("no_single_face")
    if (
        pending.sum() < 0.55 * mask.sum()
        or cv.connectedComponents(np.uint8(mask))[0] != 2
    ):
        return reject("keep_existing")
    H = np.array(face["image_to_face"])
    size = tuple(face["rectified_size"])
    n = face["side_count"]
    if np.prod(size) > 4500000 or min(size) < 180:
        return reject("unsupported_scale")
    photo = photo.copy()
    photo[mask] = 127

    def warp(a):
        return cv.warpPerspective(a, H, size)

    m = warp(mask.astype("f")) > 0.001
    if m.mean() < 0.15:
        return reject("small_loss")
    im = warp(photo)
    d = geom(im, m, n, info)
    if d is None:
        return reject("no_panel")
    d = refine(im, m, d, info)
    if d is None:
        return reject("inconsistent_pose")
    info.update(
        panel=d.tolist(), side_count=n, image_to_face=H.tolist(), rectified_size=size
    )
    cx, cy, rx, ry, s = d
    left = warp(pending.astype("f")) > 0.001
    if not left[round(cy), round(cx)]:
        return reject("center_not_missing")
    # Allow interpolation margins only in the intermediate canvas.
    left = cv.dilate(np.uint8(left), np.ones((3, 3), np.uint8)) > 0
    base = warp(before)
    base[left] = 127
    # The pictures of ornaments that it borrows are not in the repository.
    if not (library / "index.json").exists():
        return reject("no_library")
    image = compose(im, m, base, left, d, n, info)
    if info["residual_px"] > 0.012 * left.sum():
        return reject("unsupported_surround")
    proj = cv.warpPerspective(
        image, np.linalg.inv(H), mask.shape[::-1], flags=cv.INTER_CUBIC
    )
    out = before.copy()
    out[pending] = proj[pending]
    if np.all(out[pending] == 127, axis=1).mean() > 0.002:
        return reject("unfilled")
    info.update(
        decision="aesthetic_inlay",
        join_old=seam(before, pending),
        join_new=seam(out, pending),
    )
    return out, pending


def finish(image, mask_file, prev, dest, *, synthetic=False, physical=None):
    photo, mask, area, face = preflight(
        image, mask_file, synthetic=synthetic, physical=physical
    )
    if area["status"] != "eligible":
        raise ValueError("No restoration permitted: " + str(area))

    old = json.loads((prev / "report.json").read_text())
    if (
        old["version"] != "1.31"
        or old["image_sha256"] != sha(image)
        or old["mask_sha256"] != sha(mask_file)
        or sha(prev / "restored.png") != old["restored_sha256"]
    ):
        raise ValueError("baseline/input mismatch")
    before = cv.imread(str(prev / "restored.png"))
    verify(photo, mask, before)
    route = cv.imread(str(prev / "route.png"), 0)
    source = cv.imread(str(prev / "restored_source.png"), -1)
    pending = mask & (route == 0)
    if (
        pending.sum() != old["unresolved_pixels"]
        or not np.array_equal(source > 0, route > 0)
        or route[~mask].any()
    ):
        raise ValueError("invalid baseline route")
    if not mask.any():
        raise ValueError("empty mask")
    meta = {}
    out, region = propose(photo, mask, before, pending, face, meta)
    if (region & ~pending).any():
        raise ValueError("Out of scope revision")
    verify(photo, mask, out)
    verify(before, region, out)
    route[region] = 132
    source[region] = 38
    left = mask & (route == 0)
    for name, val in [
        ("restored", out),
        ("restored_source", source),
        ("route", route),
        ("revised", region.astype("uint8") * 255),
        ("unresolved_final", left.astype("uint8") * 255),
    ]:
        write_image(dest / (name + ".png"), val)
    verify(photo, mask, cv.imread(str(dest / "restored.png")))
    data = dict(
        version="1.32",
        image_sha256=sha(image),
        mask_sha256=sha(mask_file),
        baseline_sha256=old["restored_sha256"],
        restored_sha256=sha(dest / "restored.png"),
        mask_pixels=int(mask.sum()),
        unresolved_pixels=int(left.sum()),
        coverage=1 - float(left.sum() / mask.sum()),
        previous_coverage=old["coverage"],
        added=int(pending.sum() - left.sum()),
        previous_changed=int(np.sum((mask & ~pending) & np.any(out != before, axis=2))),
        outside_changed=0,
        whole_box_eligibility=area["status"],
        area=area,
        requires_visual_review=bool(region.any()),
        source_key="route 132, source 38 = aesthetic proposal including borrowed design, texture, inferred surround",
        decision=meta["decision"],
        status=(
            "complete"
            if not left.any()
            else ("partial" if route.any() else "needs_review")
        ),
        inlay=meta,
    )
    (dest / "report.json").write_text(json.dumps(data, indent=2, allow_nan=False))
    return data
