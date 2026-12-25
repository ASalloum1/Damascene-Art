"""Replace only labelled artistic centers, never the upstream retrieval."""

import json
import cv2 as cv
import numpy as np
from auto_face import polygon
from .render import draw


def finish_v2(photo, mask, base, dest, write):
    read = lambda f: json.loads((base / f).read_text())
    old = read("report.json")
    im = cv.imread(str(base / "restored.png"))
    labels = cv.imread(str(base / "restored_source.png"), -1)
    if (
        old["version"] != "1.7"
        or im is None
        or labels is None
        or labels.shape != mask.shape
        or im.shape != photo.shape
        or mask.shape != im.shape[:2]
        or mask.dtype != bool
        or not mask.any()
        or labels[~mask].any()
        or not np.isin(labels, range(9)).all()
        or not np.array_equal(im[~mask], photo[~mask])
    ):
        raise ValueError("Invalid 1.7 baseline, source map or mask")
    result = im.copy()
    src = labels.copy()
    use = np.isin(labels, [7, 8])
    pose = (old.get("design") or {}).get("pose")
    if not use.any() and (labels == 5).any():
        pose = read("baseline_1_6/report.json").get("pose")
        use = labels == 5
    info = None
    reason = "no_aesthetic_center"
    if use.any() and pose:
        rr = read("baseline_1_6/rotation.json")
        if rr["face"]["status"] != "detected":
            raise ValueError("Unverified face")
        face = polygon(mask.shape, rr["face"]["corners"])
        if (use & ~face).any():
            raise ValueError("Unverified design region")
        attempt, reason = draw(photo, face & ~mask, use, im, pose)
        if attempt is not None:
            colors, info = attempt
            result[use] = colors
            src[use & np.any(result != im, axis=2)] = 9
    changed = np.any(result != im, axis=2)
    if (
        (changed & ~use).any()
        or not np.array_equal(result[~mask], photo[~mask])
        or not np.array_equal(src == 0, labels == 0)
    ):
        raise ValueError("Protected pixels changed")
    write(dest / "restored.png", result)
    write(dest / "restored_source.png", src)
    write(dest / "revised.png", np.uint8(changed) * 255)
    write(dest / "unresolved_final.png", np.uint8(mask & (src == 0)) * 255)
    return dict(
        version="1.8",
        status=old["status"],
        coverage=old["coverage"],
        unresolved_pixels=old["unresolved_pixels"],
        branch="alternative_design" if info else "preserved_1.7",
        render=info,
        reason=reason,
        changed_pixels=int(changed.sum()),
        outside_changed=0,
        retrieval_changed=0,
        source_legend={**old["source_legend"], "9": "Designed Center v2 aesthetic proposal"},
        whole_box_eligibility="unknown",
    )
