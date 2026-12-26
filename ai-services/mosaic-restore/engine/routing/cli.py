import sys, subprocess, tempfile, argparse, json
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import cv2 as cv, numpy as np
from local import ROOT, load
from routing.pipeline import finish


def branch(module, image, mask, folder, prefix):
    p = subprocess.run(
        [sys.executable, str(ROOT / module / "cli.py"), str(image), str(mask)],
        capture_output=True,
        text=True,
    )
    (folder.parent / (module + ".log")).write_text(p.stdout + "\n" + p.stderr)
    if p.returncode not in (0, 2) or "Results: " not in p.stdout:
        raise RuntimeError(p.stderr or p.stdout)
    d = Path(p.stdout.split("Results: ")[1].splitlines()[0])
    if d.parent != ROOT / "results" or not d.name.startswith(prefix):
        raise ValueError("Unexpected output")
    d.rename(folder)


def main():
    parser = argparse.ArgumentParser(
        description="Offline wooden mosaic restoration with automatic routing"
    )
    parser.add_argument("image", type=Path)
    parser.add_argument("mask", type=Path)
    args = parser.parse_args()
    image = args.image.resolve()
    mask = args.mask.resolve()
    a = load(Path.cwd(), image)
    m = load(Path.cwd(), mask, True)
    if not m.any() or a.shape[:2] != m.shape or min(m.shape) < 96:
        parser.error(
            "Expected an aligned nonempty binary mask and image at least 96 px per side"
        )
    cv.setNumThreads(2)
    cv.setRNGSeed(0)
    results = ROOT / "results"
    results.mkdir(exist_ok=True)
    d = Path(tempfile.mkdtemp(prefix="routing-", dir=results))
    print("Results:", d, flush=True)
    branch("opposed", image, mask, d / "baseline_1_24", "opposed-")
    branch("dual_face", image, mask, d / "baseline_1_25", "dual-")
    r = finish(image, mask, d / "baseline_1_24", d / "baseline_1_25", d)
    (d / "report.json").write_text(json.dumps(r, indent=2, allow_nan=False))
    print(
        r["status"],
        r["mask_pixels"] - r["unresolved_pixels"],
        "/",
        r["mask_pixels"],
        "pixels. Whole box eligibility unknown.",
    )
    return 2 if r["status"] == "needs_review" else 0


if __name__ == "__main__":
    sys.exit(main())
