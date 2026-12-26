"""v1.31. Only propose new mitres for a confirmed framed design and striped diamond ring."""

import json
import numpy as np
import cv2 as cv
from local import sha, verify, write_image
from translation.pipeline import seam
from .detect import cfg
from .extend import build
from .checks import alignment


def propose(photo, mask, before, source, meta, info):
    def reject(reason):
        info["decision"] = reason
        return before, np.zeros_like(mask), np.zeros_like(mask)

    if (
        meta.get("decision") != "framed"
        or meta.get("order") != cfg["order"]
        or meta.get("design", {}).get("mode") != "framed"
    ):
        return reject("no_matching_frame")
    H = np.array(meta.get("plane"), float)
    if H.shape != (3, 3) or not np.isfinite(H).all() or abs(H[2, 2]) < 1e-8:
        return reject("invalid_pose")
    H = H / H[2, 2]
    x, y = np.rint(H[:2, 2]).astype(int)
    if not (
        0 <= x < mask.shape[1]
        and 0 <= y < mask.shape[0]
        and mask[y, x]
        and source[y, x] == 36
    ):
        return reject("missing_center")
    scales = np.linalg.svd(H[:2, :2] - np.outer(H[:2, 2], H[2, :2]), compute_uv=False)
    if (
        scales.min() < cfg["min_pixels_per_unit"]
        or scales.max() > cfg["max_pixels_per_unit"]
        or np.linalg.norm(H[2, :2]) > 0.2
    ):
        return reject("projection_risk")
    _, components = cv.connectedComponents(np.uint8(mask))
    zone = components == components[y, x]
    if (
        zone.sum() > cfg["max_region_pixels"]
        or not np.isin(source[zone], [1, 2, 3, 4, 9, 10, 36]).all()
    ):
        return reject("ineligible_region")
    photo = photo.copy()
    photo[mask] = 127
    candidate = build(photo, mask, before, H, meta, info, zone)
    if candidate is None:
        return reject("insufficient_rails")
    out, region, stripes = candidate
    old = alignment(before, mask, H, meta, info)
    new = alignment(out, mask, H, meta, info)
    info.update(
        check_old=old,
        check_new=new,
        join_old=seam(before, region),
        join_new=seam(out, region),
    )
    if (
        new["tested"] < meta["order"]
        or new["passed"] < cfg["min_sector_fraction"] * new["tested"]
        or new["passed"] <= old["passed"]
    ):
        return reject("alignment_failed")
    if info["join_new"] > cfg["max_join_ratio"] * info["join_old"]:
        return reject("seam_failed")
    info["decision"] = "striped_mitres"
    return out, region, stripes


def finish(image, mask_file, prev, dest):
    old = json.loads((prev / "report.json").read_text())
    if (
        old["version"] != "1.30"
        or old["image_sha256"] != sha(image)
        or old["mask_sha256"] != sha(mask_file)
        or sha(prev / "restored.png") != old["restored_sha256"]
    ):
        raise ValueError("baseline/input mismatch")
    photo = cv.imread(str(image))
    mask = cv.imread(str(mask_file), 0) > 0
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
    out, region, stripes = propose(
        photo, mask, before, source, old.get("center", {}), meta
    )
    if (region & (~mask | pending)).any() or (stripes & ~region).any():
        raise ValueError("invalid band route")
    write_image(dest / "bands.png", stripes.astype("uint8") * 255)
    verify(photo, mask, out)
    verify(before, region, out)
    route[region] = 131
    source[region] = 37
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
        version="1.31",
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
        whole_box_eligibility="unknown",
        source_key="route 131, source 37 = inferred assembly of a framed design and striped mitres",
        decision=meta["decision"],
        status=(
            "complete"
            if not left.any()
            else ("partial" if route.any() else "needs_review")
        ),
        bands=meta,
    )
    (dest / "report.json").write_text(json.dumps(data, indent=2, allow_nan=False))
    return data
