"""Preserve v2.14 and handle a rectangular box showing lid and two walls."""

import tempfile
from pathlib import Path
import cv2 as cv
import numpy as np
from engine2140 import pipeline as prior
from engine2140.pipeline import (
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

VERSION = "2.18-cuboid"
MODE = "cuboid_corner"


def examine(image, mask, old, physical, synthetic, painted):
    gate = dict(old, version=VERSION, delegate=old["version"])
    if not retry(old, physical, synthetic):
        return gate, None
    a, m, s = inputs(image, mask)
    r = recover(a, m)[0] if painted else m.copy()
    if not 3 <= cv.connectedComponents(np.uint8(m))[0] <= 13:
        return gate, None
    require(
        not (m & ~r).any() and int(r.sum()) == gate["effective_pixels"], "Mask mismatch"
    )
    from .margins import assess_cuboid

    try:
        log, owner, r, origin = assess_cuboid(a, m, r, painted)
        s[r] = 127
    except (ValueError, cv.error, np.linalg.LinAlgError) as err:
        return dict(gate, corner_error=str(err)), None
    for key in (
        "calibration_error",
        "wall_error",
        "pair_error",
        "band_error",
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
        effective_pixels=int(r.sum()),
        added_ink_pixels=int((r & ~m).sum()),
        previous_reason=old["area"]["reason"],
        manual_calibration=False,
    )
    return gate, (a, m, r, s, owner, origin)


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
    from engine2150.transfer import render_face

    a, m, r, s, owner, origin = state
    i = None
    info = {}
    try:
        out = a.copy()
        source = np.zeros(r.shape, "uint16")
        for i, q in enumerate(np.float32(gate["registration"]["corners"]), 1):
            take = owner == i
            if not take.any():
                continue
            val, ids, log = render_face(s, r, q, take, i == 1)
            info[str(i)] = log
            if log["missing"]:
                return dict(
                    gate,
                    status="needs_review",
                    reason="Unresolved repeated area",
                    failed_surface=i,
                    missing_samples=log["missing"],
                    sampling=info,
                )
            out[take] = val
            source[take] = ids
        require(
            np.array_equal(source > 0, r) and np.array_equal(owner > 0, r),
            "Ownership mismatch",
        )
    except (ValueError, cv.error, np.linalg.LinAlgError) as err:
        return dict(
            gate,
            status="needs_review",
            reason=str(err),
            failed_surface=i,
            sampling=info,
        )
    verify(a, r, out)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        d = Path(tmp) / "result"
        d.mkdir()
        for name, value in [
            ("restored", out),
            ("effective_mask", 255 * np.uint8(r)),
            ("recovered_edge", 255 * np.uint8(r & ~m)),
            ("surface", owner),
            ("mask_origin", origin),
            ("restored_source", source),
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
            source_key="See sampling per face, surface 1 lid, 2 left, 3 right",
            sampling=info,
        )
        dump(d / "report.json", report)
        d.rename(dest)
        return report
