"""Run the unchanged offline v1.22 chain, then attempt a guarded recovery."""

import sys, subprocess, tempfile, json, argparse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from local import ROOT, load, write_image, sha
from wood_join.pipeline import finish
from face_v2.pipeline import record
import cv2 as cv


def run(image, mask, base, dest, legacy=None):
    cv.setNumThreads(2)
    r = json.loads((base / "report.json").read_text())
    if (
        r["image_sha256"] != sha(image)
        or r["mask_sha256"] != sha(mask)
        or r["restored_sha256"] != sha(base / "restored.png")
    ):
        raise ValueError("Input digest mismatch")
    out = finish(
        load(Path.cwd(), image),
        load(Path.cwd(), mask, True),
        base,
        dest,
        write_image,
        legacy,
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
            str(ROOT / "face_v5/cli.py"),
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
        path = ROOT / "results" / ("woodjoin-" + Path(tmp).name[3:])
        dest.rename(path)
        base.rename(path / "baseline_1_22")
    print("Results:", path)
    pct = "<100%" if 0.99995 <= out["coverage"] < 1 else f"{out['coverage']:.2%}"
    print(
        out["mode"],
        out["status"],
        "Mask coverage",
        pct,
        "Unresolved pixels",
        out["unresolved_pixels"],
    )
    print("Whole box eligibility unknown")
    sys.exit(2 if out["status"] == "needs_review" else 0)
