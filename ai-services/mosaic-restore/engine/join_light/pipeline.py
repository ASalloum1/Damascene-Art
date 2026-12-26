"""Local v1.33 refinement of the separately preserved v1.32 alternative."""

import json
import numpy as np
import cv2 as cv
from local import sha, verify, write_image
from inlay.pipeline import preflight
from translation.pipeline import seam
from .repair import propose


def finish(image, mask_file, prev, dest, *, synthetic=False, physical=None):
    photo, mask, area, face = preflight(
        image, mask_file, synthetic=synthetic, physical=physical
    )
    if area["status"] != "eligible":
        raise ValueError("Area outside scope or uncertain")
    old = json.loads((prev / "report.json").read_text())
    if (
        old["version"] != "1.32"
        or old["area"] != area
        or sha(image) != old["image_sha256"]
        or sha(mask_file) != old["mask_sha256"]
        or sha(prev / "restored.png") != old["restored_sha256"]
    ):
        raise ValueError("Baseline mismatch")
    before = cv.imread(str(prev / "restored.png"))
    route = cv.imread(str(prev / "route.png"), 0)
    src = cv.imread(str(prev / "restored_source.png"), -1)
    active = route == 132
    pending = mask & (route == 0)
    verify(photo, mask, before)
    if (
        not np.array_equal(src == 38, active)
        or not np.array_equal(src > 0, route > 0)
        or route[~mask].any()
        or pending.sum() != old["unresolved_pixels"]
        or active.sum() != old["added"]
    ):
        raise ValueError("Invalid route")
    info = {}
    out = before
    decision = "unchanged"
    revised = np.zeros_like(mask)
    if active.any() and face and old["decision"] == "aesthetic_inlay":
        proposal = propose(photo, mask, before, active, old["inlay"], info)
        verify(before, active, proposal)
        info.update(join_old=seam(before, active), join_new=seam(proposal, active))
        if info["join_new"] < 0.92 * info["join_old"]:
            out = proposal
            decision = "refined_aesthetic_inlay"
            revised = active
        else:
            decision = "retain_prior"
    verify(photo, mask, out)
    route[revised] = 133
    src[revised] = 39
    for name, val in [
        ("restored", out),
        ("route", route),
        ("restored_source", src),
        ("revised", np.uint8(revised) * 255),
        ("unresolved_final", np.uint8(pending) * 255),
    ]:
        write_image(dest / (name + ".png"), val)
    verify(photo, mask, cv.imread(str(dest / "restored.png")))
    report = dict(old)
    report.update(
        version="1.33",
        decision=decision,
        previous_coverage=old["coverage"],
        baseline_sha256=old["restored_sha256"],
        restored_sha256=sha(dest / "restored.png"),
        added=0,
        previous_changed=int(np.any(out != before, axis=2).sum()),
        outside_changed=0,
        join_light=info,
        source_key="133/39 refined aesthetic inlay, 132/38 inherited aesthetic inlay. Earlier codes unchanged.",
    )
    (dest / "report.json").write_text(json.dumps(report, indent=2, allow_nan=False))
    return report
