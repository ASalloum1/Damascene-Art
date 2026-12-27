"""Non-destructive aesthetic completion of a central hole after Face v2."""

import json
import numpy as np
import cv2 as cv
from .geometry import locate
from .inlay import marquetry, hexagon
from .paired import pair
from .finish import collar

CODES = {"eight_point_medallion": 10, "hexagonal_inlay": 11, "paired_wings": 12}


def propose(photo, mask, old, src, face, pose):
    region, why = locate(mask, src, face, pose)
    if region is None:
        return None, dict(reason=why)
    use, H, uv, mid, ext, inner, r, axis = region
    known = face & ~mask
    raw = photo.copy()
    raw[~known] = 127
    n = pose["order"]
    if n == 2:
        colors, info = pair(raw, known, H, uv, axis, ext)
    elif n == 6:
        colors, info = hexagon(raw, known, H, uv, mid, inner, r)
    else:
        colors, info = marquetry(raw, known, H, uv, mid, inner, r)
    info.update(
        order=n, center_xy=pose["center_xy"], plane_center_offset=mid.tolist(), extent=ext.tolist()
    )
    if colors is None:
        return None, info
    return (use, collar(old, use, colors, info["mode"])), info


def finish_v3(photo, mask, base, dest, write):
    prev = json.loads((base / "report.json").read_text())
    old = cv.imread(str(base / "restored.png"))
    labels = cv.imread(str(base / "restored_source.png"), -1)
    left = cv.imread(str(base / "unresolved_final.png"), 0) > 0
    if (
        prev["version"] != "1.9"
        or mask.dtype != bool
        or not mask.any()
        or mask.shape != photo.shape[:2]
        or old is None
        or old.shape != photo.shape
        or labels is None
        or labels.shape != mask.shape
        or not np.isin(labels, range(10)).all()
        or labels[~mask].any()
        or not np.array_equal(old[~mask], photo[~mask])
        or not np.array_equal(left, mask & (labels == 0))
        or not np.all(old[left] == 127)
    ):
        raise ValueError("Invalid input, mask or 1.9 result")
    result = old.copy()
    src = labels.copy()
    info = dict(reason="already_filled" if not left.any() else "no_verified_face")
    if prev["face"] == "detected":
        face = cv.imread(str(base / "face.png"), 0) > 0
        if face.shape != mask.shape or labels[~face].any():
            raise ValueError("Invalid face")
        if left.any():
            parent = base / ("recovery" if prev["new_plane"] else "baseline_1_8")
            pose = json.loads((parent / "baseline_1_7/baseline_1_6/rotation.json").read_text())[
                "symmetry"
            ]
            attempt, info = propose(photo, mask, old, labels, face, pose)
            if attempt is not None:
                use, colors = attempt
                if (use & (~left | ~face)).any():
                    raise ValueError("Invalid design support")
                result[use] = colors
                src[use] = CODES[info["mode"]]
    added = src >= 10
    if (
        not np.array_equal(old[~added], result[~added])
        or (added & ~left).any()
        or not np.array_equal(src[~added], labels[~added])
    ):
        raise ValueError("Changed a protected pixel")
    dest.mkdir(exist_ok=True, parents=True)
    unresolved = mask & (src == 0)
    for name, value in [
        ("restored", result),
        ("restored_source", src),
        ("designed_v3", np.uint8(added) * 255),
        ("unresolved_final", np.uint8(unresolved) * 255),
    ]:
        write(dest / (name + ".png"), value)
    covered = int((src > 0).sum())
    return dict(
        version="1.10",
        stage="Designed Center v3",
        status=("partial" if unresolved.any() else "complete") if added.any() else prev["status"],
        mode=info.get("mode", "preserved_1.9"),
        design=info,
        proposal_only=bool(added.any()),
        added_pixels=int(added.sum()),
        coverage=covered / int(mask.sum()),
        covered_pixels=covered,
        mask_pixels=int(mask.sum()),
        unresolved_pixels=int(unresolved.sum()),
        previous_coverage=prev["coverage"],
        outside_changed=0,
        previous_changes=0,
        whole_box_eligibility="unknown",
        source_legend={
            **prev["source_legend"],
            "10": "Aesthetic eight-point medallion",
            "11": "Repositioned sixfold motif, aesthetic",
            "12": "Locally mirrored wings, proposed join",
        },
    )
