"""Apply the preference rule to both frozen outputs, preserve all original source IDs and gaps."""

import json
import cv2 as cv
import numpy as np
from .choose import cfg, choose


def finish_preference(photo, mask, d13, d14, dest, write):
    if mask.dtype != np.bool_ or photo.shape[:2] != mask.shape or not mask.any():
        raise ValueError("Invalid binary mask")
    get = lambda d, n: cv.imread(str(d / (n + ".png")), -1)
    prior = json.loads((d14 / "report.json").read_text())
    a, b = get(d13, "restored"), get(d14, "restored")
    src = get(d14, "restored_source")
    left = get(d14, "unresolved_final")
    hint = get(d14, "material_hint")
    if (
        a is None
        or b is None
        or a.shape != photo.shape
        or b.shape != photo.shape
        or any(x is None or x.shape != mask.shape for x in (src, left, hint))
    ):
        raise ValueError("Mismatched geometry")
    if (
        src[~mask].any()
        or not np.array_equal(a[~mask], photo[~mask])
        or not np.array_equal(a[src == 0], b[src == 0])
        or not np.array_equal(left > 0, mask & (src == 0))
        or not np.array_equal(src, get(d13, "restored_source"))
        or not np.array_equal(left, get(d13, "unresolved_final"))
    ):
        raise ValueError("Mismatched baseline or changed protected pixels")
    out, alpha, decision = choose(a, b, mask, src > 0, hint, prior)
    if (
        not np.array_equal(out[src == 0], a[src == 0])
        or np.any(out < np.minimum(a, b))
        or np.any(out > np.maximum(a, b))
    ):
        raise RuntimeError("Selection moved or extrapolated pixels")
    diff = np.any(a != out, axis=2)
    dest.mkdir(exist_ok=True, parents=True)
    for name, pix in [
        ("restored", out),
        ("restored_source", src),
        ("unresolved_final", left),
        ("selection_weight", alpha),
        ("color_changes", np.uint8(diff) * 255),
    ]:
        write(dest / (name + ".png"), pix)
    return dict(
        version=cfg["version"],
        status=prior["status"],
        mode=decision["selected"],
        coverage=prior["coverage"],
        unresolved_pixels=prior["unresolved_pixels"],
        added_pixels=0,
        changed_pixels=int(diff.sum()),
        different_from_14=int(np.any(out != b, axis=2).sum()),
        outside_changed=0,
        whole_box_eligibility="unknown",
        source_legend=prior["source_legend"],
        decision=decision,
    )
