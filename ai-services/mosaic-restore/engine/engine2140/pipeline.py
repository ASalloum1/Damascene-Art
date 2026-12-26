"""Preserve v2.13 and handle multiple gaps in a repeating front band."""

import tempfile
from pathlib import Path
import cv2 as cv
import numpy as np
from engine2130 import pipeline as prior
from engine2130.pipeline import (
    inputs,
    verify,
    sha,
    dump,
    require,
    write_image,
    eligible,
    retry,
)
from engine2110.edges import recover

VERSION = "2.14-rc"
MODE = "repeated_front_band"


def examine(image, mask, old, physical, synthetic, painted):
    gate = dict(old, version=VERSION, delegate=old["version"])
    if not retry(old, physical, synthetic):
        return gate, None
    a, m, s = inputs(image, mask)
    r = recover(a, m)[0] if painted else m.copy()
    if not 3 <= cv.connectedComponents(np.uint8(r))[0] <= 13:
        return gate, None
    require(
        not (m & ~r).any() and int(r.sum()) == gate["effective_pixels"], "Mask mismatch"
    )
    s[r] = 127
    from .band import register

    try:
        log = register(s, r)
    except (ValueError, cv.error, np.linalg.LinAlgError) as err:
        return dict(gate, band_error=str(err)), None
    for key in (
        "calibration_error",
        "wall_error",
        "pair_error",
        "front_error",
        "message_ar",
        "delegate",
    ):
        gate.pop(key, None)
    area = log["area"]
    gate.update(
        status=area["status"],
        mode=MODE,
        area=area,
        registration=log,
        previous_reason=old["area"]["reason"],
        manual_calibration=False,
    )
    return gate, (a, m, r, s)


def check(image, mask, physical=None, synthetic=False, painted=False):
    old = prior.check(image, mask, physical, synthetic, painted)
    return examine(image, mask, old, physical, synthetic, painted)[0]


def restore(
    image, mask, dest, physical=None, synthetic=False, keep=False, painted=False
):
    before = sha(image), sha(mask)
    old = prior.restore(image, mask, dest, physical, synthetic, keep, painted)
    gate, state = examine(image, mask, old, physical, synthetic, painted)
    if state is None:
        if "restored_sha256" in old:
            require(
                eligible(old["area"])
                and before == (sha(image), sha(mask))
                and sha(dest / "restored.png") == old["restored_sha256"],
                "Invalid delegated result",
            )
            dump(dest / "report.json", gate)
        return gate
    if not eligible(gate["area"]) or gate["quality"]["status"] != "pass":
        return gate
    require(physical is None and synthetic and not dest.exists(), "Unsafe fallback")
    from .band import render

    a, m, r, s = state
    try:
        out, info, spill = render(s, r, gate["registration"])
    except (ValueError, cv.error, np.linalg.LinAlgError) as err:
        return dict(gate, status="needs_review", reason=str(err))
    verify(a, r, out)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        d = Path(tmp) / "result"
        d.mkdir()
        for name, value in [
            ("restored", out),
            ("effective_mask", 255 * np.uint8(r)),
            ("recovered_edge", 255 * np.uint8(r & ~m)),
            ("surface", np.uint8(r & ~spill)),
            ("restored_source", 1401 * np.uint16(r) + np.uint16(spill)),
            ("unresolved_final", np.zeros(r.shape, "uint8")),
        ]:
            p = d / (name + ".png")
            write_image(p, value)
            require(np.array_equal(value, cv.imread(str(p), -1)), "Write mismatch")
        verify(a, r, cv.imread(str(d / "restored.png")))
        require(before == (sha(image), sha(mask)), "Input changed")
        report = dict(
            gate,
            status="complete",
            selected=MODE,
            coverage=1.0,
            unresolved_pixels=0,
            image_sha256=before[0],
            mask_sha256=before[1],
            effective_mask_sha256=sha(d / "effective_mask.png"),
            restored_sha256=sha(d / "restored.png"),
            outside_changed=0,
            changed_outside_initial=int(np.any(out[~m] != a[~m], 1).sum()),
            requires_visual_review=True,
            aesthetic_only=True,
            source_key="1401 periodic front, 1402 adjacent background",
            sampling=info,
        )
        dump(d / "report.json", report)
        d.rename(dest)
        return report
