"""Preserve existing repairs, rescue only fully unresolved synthetic panel losses."""

import tempfile
from pathlib import Path
import cv2 as cv
import numpy as np
from engine2150 import pipeline as prior
from engine2150.pipeline import (
    inputs,
    verify,
    sha,
    dump,
    require,
    write_image,
    eligible,
)
from inlay.limit import assess

VERSION = "2.16-rc"
MODE = "repeated_panel"


def versioned(old):
    return dict(old, version=VERSION, delegate=old["version"])


def check(image, mask, physical=None, synthetic=False, painted=False):
    return versioned(prior.check(image, mask, physical, synthetic, painted))


def retry(old, physical, synthetic):
    area = old.get("area", {})
    return bool(
        synthetic
        and physical is None
        and old.get("synthetic")
        and not old.get("manual_calibration", True)
        and old.get("quality", {}).get("status") == "pass"
        and old.get("status") == "partial"
        and old.get("coverage") == 0
        and old.get("effective_pixels", 0) > 0
        and old.get("unresolved_pixels") == old.get("effective_pixels")
        and old.get("outside_changed") == 0
        and old.get("restored_sha256")
        and area.get("basis") == "synthetic_only_one_surface"
        and area.get("side_count") == 4
        and area.get("other_loss_assumed_zero")
        and area.get("status") == "eligible"
        and 0 <= area.get("upper", 1) <= 0.40
    )


def rescue(image, mask, prev, old, work):
    a, m, _ = inputs(image, mask)
    effective = prev / "effective_mask.png"
    require(sha(effective) == old["effective_mask_sha256"], "Invalid effective mask")
    _, r, s = inputs(image, effective)
    require(
        not (m & ~r).any() and int(r.sum()) == old["effective_pixels"], "Invalid paint"
    )
    require(
        cv.connectedComponents(np.uint8(r))[0] == 2, "One connected panel loss required"
    )
    require(
        np.array_equal(cv.imread(str(prev / "unresolved_final.png"), 0) > 0, r),
        "Prior result already contains a repair",
    )
    area, face = assess(a, r, synthetic=True)
    require(
        face
        and face.get("status") == "detected"
        and eligible(area)
        and area == old["area"],
        "Could not reproduce panel evidence",
    )
    from .panel import predict

    out, sources, info = predict(s, r, face)
    verify(a, r, out)
    require(
        np.isfinite(sources).all() and len(sources) == int(r.sum()),
        "Invalid source map",
    )
    work.mkdir()
    for name, value in [
        ("restored", out),
        ("effective_mask", 255 * np.uint8(r)),
        ("recovered_edge", 255 * np.uint8(r & ~m)),
        ("restored_source", 1601 * np.uint16(r)),
        ("unresolved_final", np.zeros(r.shape, "uint8")),
    ]:
        p = work / (name + ".png")
        write_image(p, value)
        require(np.array_equal(cv.imread(str(p), -1), value), "Invalid image output")
    np.save(work / "source_xy.npy", sources, allow_pickle=False)
    dump(work / "baseline_report.json", old)
    report = versioned(old)
    for key in ("reason", "baseline_sha256", "trials", "message_ar"):
        report.pop(key, None)
    report.update(
        status="complete",
        selected=MODE,
        mode=MODE,
        coverage=1.0,
        unresolved_pixels=0,
        restored_sha256=sha(work / "restored.png"),
        effective_mask_sha256=sha(work / "effective_mask.png"),
        previous_output_sha256=old["restored_sha256"],
        outside_changed=0,
        changed_outside_initial=int(np.any(out[~m] != a[~m], axis=1).sum()),
        source_key="1601 visible repeat on the same panel. source_xy.npy in effective mask row-major order",
        source_xy_sha256=sha(work / "source_xy.npy"),
        registration=info,
        face_corners=face["corners"],
        requires_visual_review=True,
        aesthetic_only=True,
    )
    dump(work / "report.json", report)
    return report


def restore(
    image, mask, dest, physical=None, synthetic=False, keep=False, painted=False
):
    dest = Path(dest)
    require(not dest.exists(), "Choose a new destination")
    before = sha(image), sha(mask)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        base = Path(tmp) / "previous"
        old = prior.restore(image, mask, base, physical, synthetic, keep, painted)
        report = versioned(old)
        if "restored_sha256" not in old:
            return report
        require(
            eligible(old["area"])
            and before == (old["image_sha256"], old["mask_sha256"])
            and sha(base / "restored.png") == old["restored_sha256"],
            "Invalid previous result",
        )
        chosen = base
        if retry(old, physical, synthetic):
            work = Path(tmp) / "panel"
            try:
                report = rescue(image, mask, base, old, work)
            except (ValueError, cv.error, np.linalg.LinAlgError) as err:
                report["panel_error"] = str(err)
            else:
                chosen = work
                if keep:
                    base.rename(work / "previous")
        require(
            before == (sha(image), sha(mask))
            and sha(chosen / "restored.png") == report["restored_sha256"],
            "Input or output changed",
        )
        dump(chosen / "report.json", report)
        chosen.rename(dest)
        return report
