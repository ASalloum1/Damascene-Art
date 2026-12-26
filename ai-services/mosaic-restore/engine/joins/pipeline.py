"""Offline v1.11. Keep the prior intact, export the intervention and source maps separately."""

import cv2 as cv
import json
import numpy as np
from .repair import attempt, joins
from .bridge import bridge


def finish_joins(photo, mask, base, first, dest, write):
    def read(d, n):
        return json.loads((d / n).read_text())

    prior = read(base, "report.json")
    earlier = read(first, "report.json")
    old = cv.imread(str(base / "restored.png"))
    labels = cv.imread(str(base / "restored_source.png"), -1)
    left = cv.imread(str(base / "unresolved_final.png"), 0) > 0
    if (
        prior["version"] != "1.10"
        or earlier["version"] != "1.9"
        or mask.dtype != bool
        or not mask.any()
        or mask.shape != photo.shape[:2]
        or old is None
        or old.shape != photo.shape
        or labels is None
        or labels.shape != mask.shape
        or not np.isin(labels, range(13)).all()
        or labels[~mask].any()
        or not np.array_equal(old[~mask], photo[~mask])
        or not np.array_equal(left, mask & (labels == 0))
        or not np.all(old[left] == 127)
    ):
        raise ValueError("Invalid 1.10 baseline or mask")
    src = labels.copy()
    result = old.copy()
    changes = np.zeros_like(labels)
    seam = np.zeros_like(mask)
    count = 0
    log = dict(status="preserved", reason="no_complete_plane")
    if earlier["face"] == "detected" and not left.any():
        face = cv.imread(str(first / "face.png"), 0) > 0
        if face.shape != mask.shape or labels[~face].any():
            raise ValueError("Invalid plane")
        p = (
            first
            / ("recovery" if earlier["new_plane"] else "baseline_1_8")
            / "baseline_1_7/baseline_1_6"
        )
        ids = cv.imread(str(p / "donor_id.png"), -1)
        if ids is None or ids.shape != labels.shape:
            raise ValueError("Missing rotation provenance")
        seam = joins(labels, ids)
        result, changes, log = attempt(
            photo, mask, old, labels, ids, face, read(p, "rotation.json")
        )
        # This second pass checks original algorithm interfaces independently of donor IDs.
        result, short, count = bridge(result, labels)
        changes[short] = 15
    changed = np.any(result != old, axis=2)
    changes[~changed] = 0
    if (
        not np.array_equal(changes > 0, changed)
        or (changed & ~np.isin(labels, [1, 2, 3, 6])).any()
        or (changed & ~mask).any()
        or not np.array_equal(photo[~mask], result[~mask])
    ):
        raise ValueError("Attempted to change protected pixels")
    src[changed] = changes[changed]
    dest.mkdir(parents=True, exist_ok=True)
    for name, value in [
        ("restored", result),
        ("restored_source", src),
        ("join_method", changes),
        ("join_changes", np.uint8(changed) * 255),
        ("joins_before", np.uint8(seam) * 255),
        ("unresolved_final", np.uint8(left) * 255),
    ]:
        write(dest / (name + ".png"), value)
    return dict(
        version="1.11",
        stage="Geometric joins",
        status=prior["status"],
        mode="join_repair" if changed.any() else "preserved_1.10",
        coverage=prior["coverage"],
        unresolved_pixels=int(left.sum()),
        changed_pixels=int(changed.sum()),
        protected_changed=0,
        outside_changed=0,
        short_bridges=count,
        rotation_join=log,
        whole_box_eligibility="unknown",
        source_legend={
            **prior["source_legend"],
            "13": "Re-registered visible inlay",
            "14": "Narrow interpolated transition",
            "15": "Short collinear stripe continuation",
        },
    )
