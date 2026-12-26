"""One release binding shared by the desktop launcher, API, worker and CLI.

Keep imports here stdlib-only: the launcher and HTTP server use base Python.
"""

import hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VERSION = "2.21-rc"
MANIFEST = ROOT / "ACTIVE.sha256"


class ReleaseError(RuntimeError):
    pass


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


try:
    BUILD = digest(MANIFEST)
except OSError:
    BUILD = None


def identity():
    return {"version": VERSION, "build": BUILD}


def matches(info):
    return bool(
        BUILD
        and isinstance(info, dict)
        and all(info.get(k) == v for k, v in identity().items())
    )


def verify_release():
    """Detect stale processes and mixed files. Never pick an older installation."""
    try:
        if not BUILD or digest(MANIFEST) != BUILD:
            raise ReleaseError("Release changed or missing. Restart the service.")
        paths = set()
        for line in MANIFEST.read_text().splitlines():
            expected, name = line.split("  ", 1)
            if digest(ROOT / name) != expected:
                raise ReleaseError("Release mismatch: " + name)
            paths.add(name)
        if not {
            "active.py",
            "engine2210/pipeline.py",
            "engine2170/paint.py",
            "web_test/worker.py",
            "engine136/core.py",
        }.issubset(paths):
            raise ReleaseError("Incomplete release manifest")
    except (OSError, ValueError) as err:
        raise ReleaseError("Cannot verify the active release") from err


def load():
    verify_release()
    from engine2210 import pipeline
    from engine2170 import paint

    if (
        pipeline.VERSION != VERSION
        or Path(pipeline.__file__).resolve() != ROOT / "engine2210/pipeline.py"
        or Path(paint.__file__).resolve() != ROOT / "engine2170/paint.py"
    ):
        raise ReleaseError("Unexpected restoration engine")
    return pipeline, paint.get_mask


def rejection_code(r):
    area = r.get("area", {})
    if r.get("quality", {}).get("status") != "pass":
        return "quality"
    if area.get("status") != "eligible" or not 0 <= area.get("upper", 1) <= 0.40:
        if (
            area.get("status") == "outside_limit"
            or r.get("front_error") == "40 percent gate"
        ):
            code = "area_limit"
        elif "upper" in area:
            code = "uncertain_area"
        else:
            code = "geometry"
        return code
    # Diagnostics on a discarded candidate cannot veto an accepted final report.
    if (
        r.get("status") in ("complete", "partial")
        and r.get("restored_sha256")
        and r.get("coverage")
    ):
        return None
    if r.get("panel_stage") == "geometry":
        return "geometry"
    if r.get("reason") == "Incomplete boundary support":
        return "boundary"
    return "no_match"


def validate(report):
    if report.get("version") != VERSION:
        raise ReleaseError("Unexpected engine response")
    if report.get("restored_sha256"):
        area = report.get("area", {})
        if not (
            area.get("status") == "eligible"
            and 0 <= area.get("upper", 1) <= 0.40
            and report.get("quality", {}).get("status") == "pass"
            and report.get("outside_changed") == 0
            and report.get("manual_calibration") is False
        ):
            raise ValueError("Unverified restoration")
    return dict(report, build=BUILD)


def run(action, image, mask, dest=None, *, keep=False, **options):
    engine, _ = load()
    if action == "check":
        report = engine.check(image, mask, **options)
    elif action == "restore":
        report = engine.restore(image, mask, dest, keep=keep, **options)
    else:
        raise ValueError("Invalid action")
    verify_release()
    report = validate(report)
    if action == "restore":
        report["code"] = rejection_code(report)
    return report
