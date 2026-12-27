"""Conservative multiscale extension of v1.6, operating on residual loss only."""

import json
from pathlib import Path
import cv2 as cv
import numpy as np
from auto_rotation import restore, xy
from auto_face import polygon
from multiscale.rings import analyze
from multiscale.design import propose


def frame_turn(photo, mask, pending, rr, det):
    frame = det.get("frame")
    if not frame or not pending.any() or rr["symmetry"].get("center_occluded", True):
        return None
    n = frame["order"]
    if n not in (2, 4, 6, 8) or min(frame["fit"], frame["check"]) < 0.46:
        return None
    # Require corroboration beyond one window. Use the same guarded sparse
    # matches, separate check points and native colour alignment as rotation 1.6.
    bands = [
        b
        for b in det["bands"]
        if b["order"] == n and b["lo"] >= 96 and min(b["fit"], b["check"]) >= 0.4
    ]
    if not any(abs(b["lo"] - frame["lo"]) >= 12 for b in bands):
        return None
    sym = dict(
        rr["symmetry"], order=n, angle_deg=360 / n, radial_support=[frame["lo"], frame["hi"]]
    )
    rotated, ids, log = restore(photo, mask, rr["face"], sym)
    take = pending & (ids > 0)
    for code in np.unique(ids[take]):
        p = log["proposals"][int(code) - 1]
        z = take & (ids == code)
        if not any(r["passed"] for r in p["regions"]) or not p.get("checks_passed"):
            take[z] = False
            continue
        coords = np.column_stack(np.where(z)[::-1])
        radius = np.linalg.norm(xy(coords, np.linalg.inv(sym["plane_px"])), axis=1)
        take[z] = radius <= p["verified_radius"]
    if not take.any():
        return None
    return (
        take,
        rotated,
        dict(order=n, selected=log["selected"], proposals=log["proposals"], pixels=int(take.sum())),
        np.where(take, ids, 0).astype(np.uint16),
    )


def finish(photo, mask, base, dest, write):
    read = lambda name: json.loads((base / name).read_text())
    rr = read("rotation.json")
    old = read("report.json")
    prior = cv.imread(str(base / "restored.png"))
    labels = cv.imread(str(base / "restored_source.png"), -1)
    if (
        prior is None
        or labels is None
        or prior.shape != photo.shape
        or mask.shape != prior.shape[:2]
        or mask.dtype != bool
        or not mask.any()
        or labels.shape != mask.shape
        or labels[~mask].any()
        or not np.isin(labels, range(6)).all()
        or not np.array_equal(prior[~mask], photo[~mask])
    ):
        raise ValueError("Invalid baseline or mask")
    pending = mask & (labels == 0)
    if not np.all(prior[pending] == 127):
        raise ValueError("Bad residual mask")
    restored = prior.copy()
    src = labels.copy()
    det = analyze(photo, mask, pending, rr)
    report = dict(
        version="1.7",
        prior_coverage=old["coverage"],
        prior_center=old["center"],
        frame_transfer=None,
        design=None,
        whole_box_eligibility="unknown",
        source_legend={
            **old["source_legend"],
            "6": "verified outer rotation",
            "7": "aesthetic band",
            "8": "multiscale Designed Center v1",
        },
    )
    rotation = frame_turn(photo, mask, pending, rr, det)
    if rotation is not None:
        take, im, info, donor = rotation
        restored[take] = im[take]
        src[take] = 6
        report["frame_transfer"] = info
        write(dest / "frame_donor.png", donor)
    candidate, reason = propose(photo, mask, mask & (src == 0), rr, det)
    if candidate is not None:
        pose, (use, colors, med, info) = candidate
        if not np.all(pending[use]) or src[use].any():
            raise ValueError("Overlap with a repaired area")
        restored[use] = colors
        src[use] = np.where(med, 8, 7)
        report["design"] = dict(
            type="alternative_design", pose=pose, render=info, pixels=int(use.sum())
        )
    left = mask & (src == 0)
    added = src >= 6
    if (
        not np.array_equal(restored[~pending], prior[~pending])
        or not np.array_equal(restored[~mask], photo[~mask])
        or np.any(added & ~pending)
    ):
        raise ValueError("Prior repairs or original changed")
    if added.any() and (added & ~polygon(mask.shape, rr["face"]["corners"])).any():
        raise ValueError("Changes outside face")
    write(dest / "restored.png", restored)
    write(dest / "restored_source.png", src)
    write(dest / "unresolved_final.png", np.uint8(left) * 255)
    write(dest / "added.png", np.uint8(added) * 255)
    (dest / "rings.json").write_text(json.dumps(det, indent=2))
    report.update(
        status=("partial" if left.any() else "complete") if src.any() else "needs_review",
        center_reason=reason,
        added_pixels=int(added.sum()),
        coverage=float((src > 0).sum() / mask.sum()),
        unresolved_pixels=int(left.sum()),
        outside_changed=0,
        previous_changed=0,
    )
    return report
