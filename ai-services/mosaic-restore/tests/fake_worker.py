"""A stand-in for app/worker.py: the same command line and the same files, no engine.

    python -I -B fake_worker.py <scenario.json> (--probe | <jobdir>)

The scenario file says what this run does, and `<scenario>.seen.json` records what the worker
was given, so a test can check both sides of the interface.
"""
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ENGINE = Path(__file__).resolve().parents[1] / "engine"
spec = importlib.util.spec_from_file_location("active", ENGINE / "active.py")
active = importlib.util.module_from_spec(spec)
spec.loader.exec_module(active)

# A process of the engine's own stages: it outlives the worker unless somebody stops it, and
# keeps writing into the job folder.
STAGE = """
import pathlib, sys, time
end = time.monotonic() + 60
while time.monotonic() < end:
    try:
        (pathlib.Path(sys.argv[1]) / f"stage-{time.monotonic_ns()}").write_text("x")
    except OSError:
        pass
    time.sleep(0.005)
"""


def main():
    scenario_file, argument = Path(sys.argv[1]), sys.argv[2]
    scenario = json.loads(scenario_file.read_text())
    identity = {**active.identity(), **scenario.get("identity", {})}
    if argument == "--probe":
        if scenario.get("probe_exit"):
            sys.exit(scenario["probe_exit"])
        print(json.dumps(identity))
        return

    job = Path(argument)
    seen = {
        "job": str(job),
        "files": sorted(entry.name for entry in job.iterdir()),
        "mode": oct(job.stat().st_mode & 0o777),
        "tempdir": tempfile.gettempdir(),
        "env": dict(os.environ),
        "corners": json.loads((job / "corners.json").read_text()) if (job / "corners.json").exists() else None,
    }
    if scenario.get("stage"):
        seen["stage_pid"] = subprocess.Popen([sys.executable, "-c", STAGE, str(job)]).pid
    seen["pid"] = os.getpid()
    seen_file = scenario_file.with_suffix(".seen.json")
    seen_file.with_suffix(".part").write_text(json.dumps(seen))
    seen_file.with_suffix(".part").rename(seen_file)

    time.sleep(scenario.get("sleep", 0))
    if scenario.get("exit"):
        sys.exit(scenario["exit"])

    from PIL import Image

    with Image.open(job / "photo") as photo:
        restored = Image.new("RGB", scenario.get("restored_size") or photo.size, (10, 200, 30))
        report = {"code": "ready", "detail": None, "coverage": 0.93, "damage_share": 0.11,
                  "width": photo.width, "height": photo.height, **identity, **scenario.get("report", {})}
    if report["code"] == "ready" and not scenario.get("no_picture"):
        restored.save(job / "restored.png")
    if not scenario.get("no_report"):
        (job / "response.json").write_text(scenario.get("raw_report") or json.dumps(report))


if __name__ == "__main__":
    main()
