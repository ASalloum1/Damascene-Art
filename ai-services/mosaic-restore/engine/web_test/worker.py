"""One isolated restoration. The only job input is the masked photo."""

import sys
import json
from pathlib import Path
import cv2 as cv
import numpy as np

MODEL = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(MODEL))
import active


def process(job):
    engine, get_mask = active.load()
    cv.setNumThreads(2)
    src = job / "photo"
    image = cv.imread(str(src))
    if image is None:
        return dict(status="failed", code="invalid_image")
    mask = get_mask(image)
    if not mask.any():
        return dict(status="rejected", code="missing_mask")
    if mask.all():
        return dict(status="rejected", code="quality")
    path = job / "mask.png"
    if not cv.imwrite(str(path), mask):
        raise OSError("mask write")
    (job / "running").touch()
    dest = job / "result"
    r = active.run("restore", src, path, dest, synthetic=True, painted=True)
    if r.get("mode") == "cuboid_corner" or r.get("corner_error") or r.get("boundary"):
        # Temporary local diagnostics only. Never return coordinates to the API.
        keys = (
            "version",
            "status",
            "mode",
            "area",
            "registration",
            "manual_calibration",
            "effective_pixels",
            "corner_error",
            "reason",
            "failed_surfaces",
            "missing_samples",
            "sampling",
            "boundary",
        )
        try:
            (job / "decision.json").write_text(
                json.dumps(
                    {k: r[k] for k in keys if k in r},
                    default=lambda x: np.asarray(x).tolist(),
                )
            )
        except (OSError, ValueError, TypeError):
            print("Local diagnostics unavailable", file=sys.stderr)
    if r.get("code"):
        return dict(status="rejected", code=r["code"])
    area = r["area"]
    result = dest / "restored.png"
    original, effective, _ = engine.inputs(src, dest / "effective_mask.png")
    engine.verify(original, effective, cv.imread(str(result)))
    if (
        r["restored_sha256"] != engine.sha(result)
        or r["manual_calibration"]
        or r["outside_changed"]
    ):
        raise ValueError("Invalid result")
    return dict(
        status=r["status"],
        version=r["version"],
        coverage=r["coverage"],
        area_upper=area["upper"],
        outside_changed=0,
        sha256=r["restored_sha256"],
        width=image.shape[1],
        height=image.shape[0],
    )


if __name__ == "__main__":
    if sys.argv[1:] == ["--probe"]:
        active.load()
        print(json.dumps(active.identity()))
        sys.exit(0)
    job = Path(sys.argv[1])
    try:
        report = process(job)
    except active.ReleaseError as err:
        print(str(err), file=sys.stderr)
        report = dict(status="failed", code="engine_mismatch")
    except (cv.error, ValueError, np.linalg.LinAlgError) as err:
        print(type(err).__name__, str(err)[:300], file=sys.stderr)
        report = dict(status="failed", code="processing")
    report.setdefault("version", active.VERSION)
    report["build"] = active.BUILD
    (job / "response.json").write_text(json.dumps(report))
