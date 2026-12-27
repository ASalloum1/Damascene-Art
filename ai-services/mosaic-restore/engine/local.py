"""Local mosaic restoration using the project's reviewed algorithms."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent
ENGINE = ROOT / "hybrid_mosaic"
EXAMPLES = ROOT / "examples"
sys.path.insert(0, str(ENGINE))

from faces import homography
from face_output import export_detection
from symmetry_output import export_symmetry
from auto_rotation import export_rotation
from auto_apf import export_apf
from auto_hybrid import export_hybrid
from auto_center import export_center
from refine_rotation import CONFIG, rotation_variants
from reviewed_routes import designed_center
from session import load, run


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write_image(path, image):
    if not cv2.imwrite(str(path), image):
        raise OSError(f"Cannot save {path}")
    if not np.array_equal(cv2.imread(str(path), -1), image):
        raise ValueError(f"PNG mismatch after saving {path}")


def verify(image, mask, result):
    if result is None or result.shape != image.shape or mask.shape != image.shape[:2]:
        raise ValueError("Check input, output and mask dimensions")
    if not np.array_equal(result[~mask], image[~mask]):
        raise ValueError("Pixels changed outside the mask")


def demo(index, work):
    recipe = json.loads((EXAMPLES / "recipes.json").read_text())[index]
    source = EXAMPLES / index
    if sha(source / "observed.jpg") != recipe["input_sha256"]:
        raise ValueError("Example input changed. Use restore for new photos.")
    # Only the observed photo and the recipe code are staged for a fresh run.
    with tempfile.TemporaryDirectory(dir=work) as folder:
        stage = Path(folder)
        for name in ["observed.jpg", *recipe["steps"]]:
            (stage / name).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source / name, stage / name)
        for name in recipe["steps"]:
            subprocess.run([sys.executable, str(stage / name)], cwd=stage, check=True,
                           env={**os.environ, "PYTHONPATH": str(ENGINE)}, stdout=subprocess.DEVNULL)
        photo = load(stage, "observed.jpg")
        mask = load(stage, "mask.png", True)
        result = load(stage, recipe["output"])
        verify(photo, mask, result)
        shutil.copyfile(stage / recipe["output"], work / "restored.png")
        shutil.copyfile(stage / "mask.png", work / "mask.png")
    exact = sha(work / "restored.png") == recipe["sha256"]
    return dict(example=index, matches_saved_png=exact, outside_changed=0,
                scope="calibrated example, single image", status="reproduced" if exact else "review")


def preview(args, work):
    photo = load(Path.cwd(), args.image)
    mask = load(Path.cwd(), args.mask, True)
    if mask.shape != photo.shape[:2] or not mask.any():
        raise ValueError("Supply a nonempty binary mask matching the image")
    corners = np.float32(args.corners).reshape(4, 2)
    if not np.isfinite(corners).all():
        raise ValueError("Invalid corners")
    H = homography(corners, (600, 600), photo.shape)
    face = cv2.fillConvexPoly(np.zeros_like(mask, np.uint8), corners.round().astype(np.int32), 1) > 0
    if np.any(mask & ~face):
        raise ValueError("The mask extends outside the face. Check corner order and mask.")
    if not (face & ~mask).any():
        raise ValueError("No visible donor area")
    if bool(args.center) != bool(args.tips):
        raise ValueError("Supply --center X Y and --tips together")
    core = np.zeros_like(mask)
    masked = photo.copy()
    masked[mask] = 127
    result = masked.copy()
    origin = np.zeros_like(mask, np.uint8)
    if args.center:
        x, y = args.center
        if not (0 <= x < mask.shape[1] and 0 <= y < mask.shape[0] and mask[y, x]):
            raise ValueError("Centre point must lie in the separate missing centre")
        _, components = cv2.connectedComponents(mask.astype(np.uint8))
        core = components == components[y, x]
        tips = np.float32(args.tips).reshape(7, 2)
        proposed = designed_center(masked, mask, dict(corners=corners, tips=tips))
        result[core] = proposed[core]
        origin[core] = 5
    decisions = []
    if (mask & ~core).any():
        turns = [2, 1, 3] if args.quarter_turns else [2]
        transforms = [cv2.getPerspectiveTransform(corners, np.roll(corners, k, axis=0)) for k in turns]
        variants, support, decisions = rotation_variants(
            masked, mask, face, transforms, json.loads(CONFIG.read_text()))
        use = mask & ~core & support
        result[use] = variants["guarded"][use]
        origin[use] = 1
    pending = mask & (origin == 0)
    origin[pending] = 6
    result[pending] = photo[pending]
    verify(photo, mask, result)
    write_image(work / "preview.png", result)
    write_image(work / "provenance.png", origin)
    write_image(work / "mask.png", mask.astype(np.uint8) * 255)
    fraction = cv2.warpPerspective(mask.astype(np.uint8), H, (600, 600), flags=cv2.INTER_NEAREST).mean()
    return dict(status="preview", whole_box_eligibility="unknown", face_fraction=float(fraction),
                corners=corners.tolist(), center=args.center, tips=args.tips, quarter_turns=args.quarter_turns,
                image_sha256=sha(args.image), mask_sha256=sha(args.mask), outside_changed=0,
                unresolved_pixels=int(pending.sum()), legend={0:"original",1:"rotation",5:"design",6:"unresolved"},
                diagnostics=decisions)


def session(args, work):
    spec = json.loads(args.manifest.read_text())
    if not any("reviewed_routes" in view for face in spec["faces"] for view in face["views"]):
        raise ValueError("Provide reviewed_routes for the calibrated session or use preview")
    return run(args.manifest, work / "session", json.loads((ENGINE / "config.json").read_text()),
               synthetic_lid_trial=args.synthetic_lid_trial)


def main():
    parser = argparse.ArgumentParser(prog="mosaic", description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    examples = commands.add_parser("demo", help="Recompute a calibrated example")
    examples.add_argument("index", choices=["1", "2", "3"])
    commands.add_parser("check", help="Run component checks and compare all three saved examples")
    detection = commands.add_parser("detect", help="Locate a decorated face from an image and binary mask")
    detection.add_argument("image", type=Path)
    detection.add_argument("mask", type=Path, help="Binary PNG matching the photo, white = damage")
    symmetry = commands.add_parser("symmetry", help="Detect the face and estimate the principal rotational pattern")
    symmetry.add_argument("image", type=Path)
    symmetry.add_argument("mask", type=Path, help="Binary PNG matching the photo, white = damage")
    rotate = commands.add_parser("rotate", help="Restore only regions supported by verified rotations")
    rotate.add_argument("image", type=Path)
    rotate.add_argument("mask", type=Path, help="Binary PNG matching the photo, white = damage")
    apf = commands.add_parser("apf", help="Run automatic rotation and validate an adaptive periodic field")
    apf.add_argument("image", type=Path)
    apf.add_argument("mask", type=Path, help="Binary PNG matching the photo, white = damage")
    hybrid = commands.add_parser("hybrid", help="Align native inlay detail with automatic APF and rotation")
    hybrid.add_argument("image", type=Path)
    hybrid.add_argument("mask", type=Path, help="Binary PNG matching the photo, white = damage")
    center = commands.add_parser("center", help="Run Hybrid and propose an aesthetic Designed Center v1 on supported central losses")
    center.add_argument("image", type=Path)
    center.add_argument("mask", type=Path, help="Binary PNG matching the photo, white = damage")
    new = commands.add_parser("preview", help="Preview a rectangular face with confirmed rotational symmetry")
    new.add_argument("image", type=Path)
    new.add_argument("mask", type=Path, help="Binary PNG, white = damage")
    new.add_argument("--corners", type=float, nargs=8, required=True, metavar="XY",
                     help="Top left, top right, bottom right, bottom left, each as x y")
    new.add_argument("--quarter-turns", action="store_true", help="Also allow 90 and 270 degrees for square motifs")
    new.add_argument("--center", type=int, nargs=2, metavar=("X","Y"), help="Point inside the separate central hole")
    new.add_argument("--tips", type=float, nargs=14, metavar="XY", help="Seven consecutive visible tips for Designed Center")
    calibrated = commands.add_parser("session", help="Run a calibrated multi-view session including APF or Hybrid 12")
    calibrated.add_argument("manifest", type=Path)
    calibrated.add_argument("--synthetic-lid-trial", action="store_true", help="Only for the synthetic one-face benchmark")
    args = parser.parse_args()
    outputs = ROOT / "results"
    outputs.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=outputs) as tmp:
        work = Path(tmp) / "output"
        work.mkdir()
        if args.command == "check":
            subprocess.run([sys.executable, "-m", "unittest", "discover", "-s", str(ENGINE),
                            "-p", "test*.py", "-q"], cwd=ROOT, check=True)
            report = {}
            for index in ("1","2","3"):
                print(f"Recomputing example {index} ...", flush=True)
                dest = work / index
                dest.mkdir()
                report[index] = demo(index, dest)
        elif args.command in ("detect", "symmetry","rotate","apf","hybrid","center"):
            photo = load(Path.cwd(), args.image)
            mask = load(Path.cwd(), args.mask, True)
            export = {"detect":export_detection,"symmetry":export_symmetry,"rotate":export_rotation,"apf":export_apf,"hybrid":export_hybrid,"center":export_center}[args.command]
            report = export(photo, mask, work, write_image)
            report.update(image_sha256=sha(args.image), mask_sha256=sha(args.mask))
        elif args.command == "demo":
            report = demo(args.index, work)
        elif args.command == "session":
            report = session(args, work)
        else:
            report = preview(args, work)
        (work / "report.json").write_text(json.dumps(report, indent=2))
        dest = outputs / f"{args.command}-{Path(tmp).name[3:]}"
        work.rename(dest)
    print(f"Results: {dest}")
    if args.command == "check":
        for key, row in report.items():
            print(f"Example {key}: {row['status']}, outside changed: {row['outside_changed']}")
        return int(not all(row["matches_saved_png"] for row in report.values()))
    print(report["status"])
    if args.command == "center":
        if report['center']=='alternative_design':
            print("Aesthetic alternative, not a verified original. Angular evidence:", report['pose']['support'])
            print(f"Order {report['pose']['order']}. Prior rim pixels adjusted: {report['prior_rim_changed']}.")
        else:
            print("Center skipped:",report['reason'])
        print(f"Mask coverage {report['prior_coverage']:.1%} -> {report['coverage']:.1%}. Unresolved: {report['unresolved_pixels']}. Whole-box coverage unknown.")
        print(f"Result: {dest / 'restored.png'}")
        print(f"Preserve all previous repairs: {dest / 'protected.png'}")
        return 2 if report['status']=='needs_review' else 0
    if args.command == "hybrid":
        print(f"Native detail updated {report['detail_pixels']} pixels within the APF area.")
        print(f"Coverage {report['coverage']:.1%}. Unresolved: {report['unresolved_pixels']}. Whole-box coverage unknown.")
        print(f"Hybrid result: {dest / 'hybrid.png'}")
        print(f"Previous combination: {dest / 'combined.png'}")
        return 2 if report['status']=='needs_review' else 0
    if args.command == "apf":
        print(f"Coverage {report['rotation_coverage']:.1%} -> {report['coverage']:.1%}. APF added {report['extended']} and replaced {report['replaced']} pixels.")
        print(f"Unresolved: {report['unresolved_pixels']}. Whole-box coverage unknown.")
        print(f"Combined result: {dest / 'combined.png'}")
        if report['training']['status']=='skipped':
            print("APF skipped:", report['training']['reason'])
        return 2 if report['status']=='needs_review' else 0
    if args.command == "rotate":
        print(f"Rotated {report['coverage']:.1%} of mask. Unresolved pixels: {report['unresolved_pixels']}.")
        if report['status']=='needs_review':
            print(report['reason'])
            return 2
        print(f"Rotation result: {dest / 'rotation.png'}")
        return 0
    if args.command == "symmetry":
        if report["status"] != "detected":
            print(report["reason"], report["face"].get("reason",""))
            return 2
        x,y = report["center_xy"]
        print(f"Center ({x:.1f}, {y:.1f}) px. Order {report['order']}, interval {report['angle_deg']:g} degrees.")
        print(f"Symmetry overlay: {dest / 'symmetry.png'}")
        return 0
    if args.command == "detect":
        if report["status"] != "detected":
            print(report["reason"])
            return 2
        print(f"Detected {report['side_count']} corners. Mask pixels outside face: {report['mask_outside_face']}.")
        print(f"Boundary overlay: {dest / 'overlay.png'}")
        return 0
    if args.command == "preview":
        print(f"Unresolved pixels: {report['unresolved_pixels']}. Whole-box coverage unknown.")
    return int(report["status"] in ("review","outside_limit","unknown"))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, KeyError, TypeError, IndexError, OSError, cv2.error, subprocess.CalledProcessError) as error:
        sys.exit(f"mosaic: {error}")
