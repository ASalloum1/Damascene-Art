"""v2.10. Delegate known cases unchanged. Rescue ambiguous simulated wall-only masks."""

import tempfile
from pathlib import Path
import cv2 as cv
import numpy as np
from engine290 import pipeline as previous
from engine210.pipeline import inputs, sha, write_image, verify, dump, require
from .wall_geometry import detect
from .restore import render

VERSION = "2.10-rc"
MODE = "adjacent_wall"


def eligible(area):
    return area["status"] == "eligible" and 0 <= area["upper"] <= 0.40


def needs_wall(gate, physical, synthetic):
    return (
        synthetic
        and physical is None
        and gate["status"] == "unknown"
        and gate["quality"]["status"] == "pass"
        and gate["area"].get("reason") == "cannot_confirm_single_surface"
    )


def check(image, mask, physical=None, synthetic=False):
    old = previous.check(image, mask, physical, synthetic)
    if not needs_wall(old, physical, synthetic):
        return old
    _, m, s = inputs(image, mask)
    try:
        g = detect(s, m)
    except (ValueError, cv.error, np.linalg.LinAlgError) as e:
        return dict(old, wall_error=str(e))
    return dict(
        version=VERSION,
        status=g["area"]["status"],
        mode=MODE,
        synthetic=True,
        area=g["area"],
        quality=old["quality"],
        manual_calibration=False,
        geometry=g,
        previous_reason=old["area"]["reason"],
    )


def restore(image, mask, dest, physical=None, synthetic=False, keep=False):
    require(not dest.exists(), "Choose a new directory")
    hashes = sha(image), sha(mask)
    gate = check(image, mask, physical, synthetic)
    if gate.get("mode") != MODE:
        if gate["status"] != "eligible":
            return gate
        return previous.restore(image, mask, dest, physical, synthetic, keep)
    if not eligible(gate["area"]):
        return gate
    require(
        synthetic and physical is None and gate["quality"]["status"] == "pass",
        "Unsafe wall case",
    )
    a, m, s = inputs(image, mask)
    geo = gate["geometry"]
    try:
        out, ids, log = render(s, m, geo)
    except (ValueError, cv.error, np.linalg.LinAlgError) as e:
        return dict(gate, status="needs_review", reason=str(e))
    complete = ids > 0
    require(
        not complete[~m].any() and np.array_equal(out[~complete], s[~complete]),
        "Source mismatch",
    )
    missing = m & ~complete
    verify(a, m, out)
    view = s.copy()
    for q in geo["neighbours"]:
        cv.polylines(view, [np.int32(np.rint(q))], True, (211, 150, 22), 2, 16)
    for q, col in (
        (geo["corners"], (0, 200, 255)),
        (log["selected"]["source"], (30, 218, 50)),
        (log["selected"]["destination"], (220, 60, 205)),
    ):
        cv.polylines(view, [np.int32(np.rint(q))], True, col, 2, 16)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        d = Path(tmp) / "result"
        d.mkdir()
        for name, value in [
            ("restored", out),
            ("restored_source", ids),
            ("detection", view),
            ("unresolved_final", np.uint8(missing) * 255),
        ]:
            file = d / (name + ".png")
            write_image(file, value)
            require(np.array_equal(cv.imread(str(file), -1), value), "Write mismatch")
        verify(a, m, cv.imread(str(d / "restored.png")))
        require(hashes == (sha(image), sha(mask)), "Input changed")
        dump(d / "geometry.json", geo)
        dump(d / "selection.json", log)
        result = dict(
            gate,
            status="partial" if missing.any() else "complete",
            selected="adjacent_panel",
            reason="validated_visible_frame",
            trials=len(log["candidates"]),
            image_sha256=hashes[0],
            mask_sha256=hashes[1],
            restored_sha256=sha(d / "restored.png"),
            coverage=float(complete[m].mean()),
            unresolved_pixels=int(missing.sum()),
            outside_changed=0,
            source_pixels=dict(
                adjacent=int((ids == 1001).sum()), mirror=int((ids == 6).sum())
            ),
            source_key="1001 perspective registered panel, 6 local reflection",
            requires_visual_review=True,
            aesthetic_only=True,
        )
        dump(d / "report.json", result)
        d.rename(dest)
    return result
