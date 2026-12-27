"""Preserve existing repairs, rescue only fully unresolved synthetic panel losses."""

import tempfile
from pathlib import Path
import cv2 as cv
import numpy as np
from . import cuboid as prior
from engine2150.pipeline import (
    inputs,
    verify,
    sha,
    dump,
    require,
    eligible,
)
from engine2170.pipeline import rescue
from engine2160.pipeline import retry

VERSION = "2.20-rc"


def versioned(old):
    return dict(old, version=VERSION, delegate=old["version"])


def check(image, mask, physical=None, synthetic=False, painted=False):
    return versioned(prior.check(image, mask, physical, synthetic, painted))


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
                report = versioned(rescue(image, mask, base, old, work))
            except (ValueError, cv.error, np.linalg.LinAlgError) as err:
                report["panel_error"] = str(err)
                report["panel_stage"] = (
                    "geometry"
                    if str(err)
                    in {
                        "Inconsistent panel evidence",
                        "Panel geometry changed",
                        "Geometry input changed",
                    }
                    else "panel"
                )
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
