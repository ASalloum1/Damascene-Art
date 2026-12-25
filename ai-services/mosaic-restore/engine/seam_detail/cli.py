import sys, subprocess, tempfile, argparse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import cv2 as cv
from local import ROOT
from seam_detail.pipeline import finish, preflight
import json


def main():
    parser = argparse.ArgumentParser(
        description="Offline wooden mosaic restoration with physical area check and seam repair"
    )
    parser.add_argument("image", type=Path)
    parser.add_argument("mask", type=Path)
    group = parser.add_mutually_exclusive_group()
    group.add_argument(
        "--inventory",
        type=Path,
        help="Physical area bounds for all unique faces in a common unit",
    )
    group.add_argument(
        "--synthetic-single-face",
        action="store_true",
        help="Benchmark only. Certify synthetic loss on one face of a previously intact box.",
    )
    args = parser.parse_args()
    image, mask = args.image.resolve(), args.mask.resolve()
    cv.setNumThreads(2)
    cv.setRNGSeed(0)
    try:
        opts = dict(
            physical=json.loads(args.inventory.read_text()) if args.inventory else None,
            synthetic=args.synthetic_single_face,
        )
        _, _, area, _ = preflight(image, mask, **opts)
    except (
        OSError,
        ValueError,
        TypeError,
        KeyError,
        OverflowError,
        ZeroDivisionError,
        AttributeError,
    ) as e:
        parser.error(str(e))
    print(json.dumps(area), flush=True)
    if area["status"] != "eligible":
        return 2
    flags = (
        ["--synthetic-single-face"]
        if args.synthetic_single_face
        else ["--inventory", str(args.inventory.resolve())]
    )
    p = subprocess.run(
        [
            sys.executable,
            str(ROOT / "partial_fill/cli.py"),
            str(image),
            str(mask),
            *flags,
        ],
        capture_output=True,
        text=True,
    )
    if p.returncode not in (0, 2) or "Results: " not in p.stdout:
        raise RuntimeError(p.stderr or p.stdout)
    baseline = Path(p.stdout.split("Results: ")[1].splitlines()[0])
    if baseline.parent != ROOT / "results" or not baseline.name.startswith("partial-"):
        raise ValueError("Unexpected baseline path")
    d = Path(tempfile.mkdtemp(prefix="seams-", dir=ROOT / "results"))
    print("Results:", d, flush=True)
    baseline.rename(d / "baseline_1_34")
    r = finish(image, mask, d / "baseline_1_34", d, **opts)
    print(r["status"], r["decision"], r["coverage"], "Check visual quality before use.")
    return 2 if r["status"] == "needs_review" else 0


if __name__ == "__main__":
    sys.exit(main())
