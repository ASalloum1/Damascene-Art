"""Preserve v2.11 decisions and add a verified rectangular two-face route."""

from pathlib import Path
import tempfile
import numpy as np
import cv2 as cv
from engine2110 import pipeline as prior
from engine2110.pipeline import (
    inputs,
    verify,
    sha,
    dump,
    require,
    write_image,
    eligible,
    needs_wall,
)
from .geometry import detect, estimate

VERSION = "2.12-rc"


def plan(image, mask, physical, synthetic, painted):
    with tempfile.TemporaryDirectory() as work:
        gate, a, m, r, s, _ = prior.prepare(
            image, mask, physical, synthetic, painted, Path(work)
        )
    gate = dict(gate, version=VERSION)
    if not needs_wall(gate, physical, synthetic) or not valid_pair(r):
        return gate, None
    try:
        geo, owner, validation = detect(s, r)
        area = estimate(geo, owner)
    except (ValueError, cv.error, np.linalg.LinAlgError) as err:
        return dict(gate, pair_error=str(err)), None
    gate = {
        k: v
        for k, v in gate.items()
        if k not in ("calibration_error", "wall_error", "front_error", "message_ar")
    }
    gate.update(
        status=area["status"],
        mode="rectangular_pair",
        area=area,
        manual_calibration=False,
        outline={k: q.tolist() for k, q in geo.items()},
        evidence=validation,
    )
    return gate, (a, m, r, s, geo, owner)


def valid_pair(r):
    return cv.connectedComponents(np.uint8(r))[0] >= 3


def check(image, mask, physical=None, synthetic=False, painted=False):
    return plan(image, mask, physical, synthetic, painted)[0]


def restore(
    image, mask, dest, physical=None, synthetic=False, keep=False, painted=False
):
    require(not dest.exists(), "Choose a new directory")
    before = sha(image), sha(mask)
    gate, state = plan(image, mask, physical, synthetic, painted)
    if (
        gate["status"] != "eligible"
        or not eligible(gate["area"])
        or gate["quality"]["status"] != "pass"
    ):
        return gate
    if state is None:
        old = prior.restore(image, mask, dest, physical, synthetic, keep, painted)
        report = dict(old, version=VERSION, delegate=old["version"])
        if "restored_sha256" in old:
            require(
                eligible(old["area"]) and before == (sha(image), sha(mask)),
                "Invalid baseline",
            )
            dump(dest / "report.json", report)
        return report
    require(synthetic and physical is None, "Unverified surface inventory")
    from .transfer import render

    a, m, r, s, geo, owner = state
    try:
        out, ids, log = render(s, r, geo, owner)
    except (ValueError, cv.error, np.linalg.LinAlgError) as e:
        return dict(gate, status="needs_review", reason=str(e))
    require(
        np.array_equal(ids > 0, r) and np.array_equal(owner > 0, r),
        "Incomplete assignment",
    )
    verify(a, r, out)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        d = Path(tmp) / "result"
        d.mkdir()
        for key, b in [
            ("restored", out),
            ("restored_source", ids),
            ("surface", owner),
            ("effective_mask", np.uint8(r) * 255),
            ("recovered_edge", np.uint8(r & ~m) * 255),
            ("unresolved_final", np.zeros(r.shape, "uint8")),
        ]:
            p = d / (key + ".png")
            write_image(p, b)
            require(np.array_equal(b, cv.imread(str(p), -1)), "Write mismatch")
        verify(a, r, cv.imread(str(d / "restored.png")))
        require(before == (sha(image), sha(mask)), "Changed inputs")
        report = dict(
            gate,
            status="complete",
            selected="rectangular_pair",
            coverage=1.0,
            unresolved_pixels=0,
            outside_changed=0,
            changed_outside_initial=int(np.any(out[~m] != a[~m], 1).sum()),
            image_sha256=before[0],
            mask_sha256=before[1],
            effective_mask_sha256=sha(d / "effective_mask.png"),
            restored_sha256=sha(d / "restored.png"),
            aesthetic_only=True,
            requires_visual_review=True,
            source_key="6 validated reflection, 1201 front reflection, 1202 strip completion, 1203 converging bands",
            selection=log,
        )
        dump(d / "report.json", report)
        d.rename(dest)
        return report
