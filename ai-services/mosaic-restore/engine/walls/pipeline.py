"""One-way extension of unassigned mask pixels. Prior restorations remain immutable."""

import json
import cv2 as cv
import numpy as np
from .compose import wall_result


def finish_walls(photo, mask, base, first, dest, write):
    if mask.dtype != np.bool_ or photo.shape[:2] != mask.shape or not mask.any():
        raise ValueError("Expected a non-empty matching binary mask")
    read = lambda p: json.loads(p.read_text())
    prior = read(base / "report.json")
    old = cv.imread(str(base / "restored.png"))
    src = cv.imread(str(base / "restored_source.png"), -1)
    if (
        old is None
        or src is None
        or old.shape != photo.shape
        or src.shape != mask.shape
        or np.any(src[~mask])
        or not np.array_equal(old[~mask], photo[~mask])
    ):
        raise ValueError("Incompatible baseline")
    unresolved = (src == 0) & mask
    image, labels, info = old, src, dict(reason="already_covered")
    if unresolved.any():
        face = read(first / "face.json") if (first / "face.json").is_file() else {}
        rot = first / "recovery/baseline_1_7/baseline_1_6/rotation.json"
        rotation = read(rot) if rot.is_file() else {}
        try:
            image, labels, info = wall_result(photo, mask, face, old, src, rotation)
        except (
            ValueError,
            cv.error,
            np.linalg.LinAlgError,
            KeyError,
            IndexError,
            ZeroDivisionError,
        ) as err:
            image, labels, info = (
                old,
                src,
                dict(reason="geometry_rejected", detail=str(err)),
            )
    left = (labels == 0) & mask
    add = unresolved & ~left
    if not (
        np.array_equal(image[~add], old[~add])
        and np.array_equal(labels[~add], src[~add])
        and np.isin(labels[add], [16, 17, 18, 19]).all()
    ):
        raise RuntimeError("Protected pixels or source labels changed")
    dest.mkdir(parents=True, exist_ok=True)
    for name, pixels in [
        ("restored", image),
        ("restored_source", labels),
        ("unresolved_final", np.uint8(left) * 255),
        ("added", np.uint8(add) * 255),
    ]:
        write(dest / (name + ".png"), pixels)
    return dict(
        version="1.12",
        mode="multi_plane_proposal" if add.any() else "preserved_1.11",
        status=(
            ("partial" if left.any() else "complete") if add.any() else prior["status"]
        ),
        coverage=float(1 - left.sum() / mask.sum()),
        previous_coverage=prior["coverage"],
        unresolved_pixels=int(left.sum()),
        added_pixels=int(add.sum()),
        protected_changed=0,
        outside_changed=0,
        counts={str(j): int((labels == j).sum()) for j in range(16, 20)},
        geometry=info,
        whole_box_eligibility="unknown",
        source_legend={
            **prior["source_legend"],
            "16": "Front panel, aesthetic repetition",
            "17": "Adjacent side, aesthetic projection",
            "18": "Rotated rim extension",
            "19": "Locally aligned symmetry proposal",
        },
    )
