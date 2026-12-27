import sys, subprocess, tempfile, argparse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import cv2 as cv
from local import ROOT
from center_v4.pipeline import finish


def main():
    parser = argparse.ArgumentParser(
        description="Offline wooden mosaic restoration with Designed Center v4"
    )
    parser.add_argument("image", type=Path)
    parser.add_argument("mask", type=Path)
    args = parser.parse_args()
    image, mask = args.image.resolve(), args.mask.resolve()
    cv.setNumThreads(2)
    cv.setRNGSeed(0)
    p = subprocess.run(
        [sys.executable, str(ROOT / "translation/cli.py"), str(image), str(mask)],
        capture_output=True,
        text=True,
    )
    if p.returncode not in (0, 2) or "Results: " not in p.stdout:
        raise RuntimeError(p.stderr or p.stdout)
    baseline = Path(p.stdout.split("Results: ")[1].splitlines()[0])
    if baseline.parent != ROOT / "results" or not baseline.name.startswith(
        "translation-"
    ):
        raise ValueError("Unexpected baseline path")
    d = Path(tempfile.mkdtemp(prefix="center-v4-", dir=ROOT / "results"))
    print("Results:", d, flush=True)
    baseline.rename(d / "baseline_1_29")
    r = finish(image, mask, d / "baseline_1_29", d)
    print(r["status"], r["decision"], r["coverage"], "Whole box eligibility unknown.")
    return 2 if r["status"] == "needs_review" else 0


if __name__ == "__main__":
    sys.exit(main())
