import os, sys, tempfile, argparse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from local import ROOT, load, sha
from face_v2.pipeline import record
from dual_face.pipeline import run
import cv2 as cv

if __name__ == "__main__":
    p = argparse.ArgumentParser(description="Offline two-face wood mosaic restoration")
    p.add_argument("image", type=Path)
    p.add_argument("mask", type=Path)
    args = p.parse_args()
    cv.setNumThreads(2)
    cv.setRNGSeed(0)
    root = ROOT / "results"
    root.mkdir(exist_ok=True)
    d = Path(tempfile.mkdtemp(prefix="dual-", dir=root))
    print("Results:", d, flush=True)
    a = load(Path.cwd(), args.image)
    m = load(Path.cwd(), args.mask, True)
    r = run(a, m, d)
    r.update(
        image_sha256=sha(args.image),
        mask_sha256=sha(args.mask),
        restored_sha256=sha(d / "restored.png"),
    )
    record(d, "report.json", r)
    print(r["status"], r["coverage"], r["sources"])
