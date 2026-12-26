"""Preserve v2.14 and handle a rectangular box showing lid and two walls."""

import tempfile
from pathlib import Path
import cv2 as cv
import numpy as np
from engine2140 import pipeline as prior
from engine2140.pipeline import (
    verify,
    sha,
    dump,
    require,
    write_image,
    eligible,
)
from engine2180.cuboid import examine, check, MODE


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
    from .complete import run

    a, m, r, s, owner, origin = state
    out, source, gaps, info = run(
        s, r, owner, np.float32(gate["registration"]["corners"])
    )
    require(
        np.array_equal(owner > 0, r) and not (source[~r] > 0).any(),
        "Ownership mismatch",
    )
    missing = r & (source == 0)
    if missing.any():
        return dict(
            gate,
            status="needs_review",
            reason="Unresolved repeated area",
            failed_surfaces=[k for k, v in info.items() if v["unresolved"]],
            missing_samples=int(missing.sum()),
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
            ("initial_gaps", gaps),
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
