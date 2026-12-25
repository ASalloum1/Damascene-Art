"""Run the unchanged offline v1.19 chain, then check crossing order."""

import sys, subprocess, tempfile, json, argparse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from local import ROOT, load, write_image, sha
from topology.pipeline import export
from face_v2.pipeline import record
import cv2 as cv


def run(image, mask, base, dest, geometry=None):
    cv.setNumThreads(2)
    r = json.loads((base / "report.json").read_text())
    if (
        r["image_sha256"] != sha(image)
        or r["mask_sha256"] != sha(mask)
        or r["restored_sha256"] != sha(base / "restored.png")
    ):
        raise ValueError("Input digest mismatch")
    region, face = geometry or (
        base / "baseline_1_18",
        base / "baseline_1_18" / "baseline_1_17",
    )
    t, f = [json.loads((d / "report.json").read_text()) for d in (region, face)]
    for prev, cur in [(f, t), (t, r)]:
        if (
            any(prev[key] != cur[key] for key in ("image_sha256", "mask_sha256"))
            or prev["restored_sha256"] != cur["baseline_sha256"]
        ):
            raise ValueError("Inconsistent calibration")
    out = export(
        load(Path.cwd(), image),
        load(Path.cwd(), mask, True),
        base,
        dest,
        write_image,
        r,
        t,
        f,
    )
    out.update(
        image_sha256=sha(image),
        mask_sha256=sha(mask),
        restored_sha256=sha(dest / "restored.png"),
    )
    record(dest, "report.json", out)
    return out


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("image", type=Path)
    p.add_argument("mask", type=Path)
    args = p.parse_args()
    proc = subprocess.run(
        [
            sys.executable,
            str(ROOT / "connectivity/cli.py"),
            str(args.image),
            str(args.mask),
        ],
        capture_output=True,
        text=True,
    )
    if proc.returncode not in (0, 2) or "Results: " not in proc.stdout:
        sys.exit(proc.stderr or proc.stdout)
    base = Path(proc.stdout.split("Results: ")[1].splitlines()[0])
    with tempfile.TemporaryDirectory(dir=ROOT / "results") as tmp:
        dest = Path(tmp) / "output"
        out = run(args.image, args.mask, base, dest)
        path = ROOT / "results" / ("topology-" + Path(tmp).name[3:])
        dest.rename(path)
        base.rename(path / "baseline_1_19")
    print("Results:", path)
    print(out["mode"], out["status"], f"Mask coverage {out['coverage']:.2%}")
    print("Whole box eligibility unknown")
    sys.exit(2 if out["status"] == "needs_review" else 0)
