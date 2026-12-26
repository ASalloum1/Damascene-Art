"""Offline v1.16. Prefer full colour correction with localized geometric safeguards."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import local
from material.pipeline import finish_material
from selection.pipeline import finish_selection
from preference.pipeline import finish_preference
from face_v3.pipeline import finish_plane
from walls.pipeline import finish_walls
from pathlib import Path
import tempfile, json, argparse
from local import ROOT, load, write_image, sha, export_center
from multiscale.pipeline import finish
from center_v2.pipeline import finish_v2
from face_v2.pipeline import extend, record
from center_v3.pipeline import finish_v3
from joins.pipeline import finish_joins


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path)
    parser.add_argument("mask", type=Path)
    args = parser.parse_args()
    photo = load(Path.cwd(), args.image)
    mask = load(Path.cwd(), args.mask, True)
    if photo.shape[:2] != mask.shape or not mask.any():
        parser.error("Use a matching, nonempty binary mask")
    results = ROOT / "results"
    results.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=results) as temp:
        output16 = Path(temp) / "output"
        chosen = output16 / "baseline_1_15"
        result = chosen / "baseline_1_14"
        release = result / "baseline_1_13"
        whole = release / "baseline_1_12"
        root = whole / "baseline_1_11"
        output = root / "baseline_1_10"
        dest = output / "baseline_1_9"
        base = dest / "baseline_1_8"
        mid = base / "baseline_1_7"
        earlier = mid / "baseline_1_6"
        earlier.mkdir(parents=True)
        hashes = dict(image_sha256=sha(args.image), mask_sha256=sha(args.mask))

        def save(d, row):
            row.update(**hashes, restored_sha256=sha(d / "restored.png"))
            record(d, "report.json", row)

        save(earlier, export_center(photo, mask, earlier, write_image))
        old = finish(photo, mask, earlier, mid, write_image)
        save(mid, old)
        pre = finish_v2(photo, mask, mid, base, write_image)
        pre["baseline_sha256"] = old["restored_sha256"]
        save(base, pre)
        r = extend(photo, mask, base, dest, write_image)
        r["baseline_sha256"] = pre["restored_sha256"]
        save(dest, r)
        new = finish_v3(photo, mask, dest, output, write_image)
        new["baseline_sha256"] = r["restored_sha256"]
        save(output, new)
        report = finish_joins(photo, mask, output, dest, root, write_image)
        report["baseline_sha256"] = new["restored_sha256"]
        save(root, report)
        final = finish_walls(photo, mask, root, dest, whole, write_image)
        final["baseline_sha256"] = report["restored_sha256"]
        save(whole, final)
        r13 = finish_plane(photo, mask, whole, dest, release, write_image)
        r13["baseline_sha256"] = final["restored_sha256"]
        save(release, r13)
        final = finish_material(photo, mask, release, dest, result, write_image)
        final["baseline_sha256"] = r13["restored_sha256"]
        save(result, final)
        selected = finish_selection(photo, mask, release, result, chosen, write_image)
        selected["baseline_sha256"] = final["restored_sha256"]
        selected["v13_sha256"] = r13["restored_sha256"]
        save(chosen, selected)
        final = finish_preference(photo, mask, release, result, output16, write_image)
        final["baseline_sha256"] = selected["restored_sha256"]
        final["v13_sha256"] = r13["restored_sha256"]
        final["v14_sha256"] = selected["baseline_sha256"]
        save(output16, final)
        path = results / ("prefer-" + Path(temp).name[3:])
        output16.rename(path)
    print("Results:", path)
    print(final["mode"], final["status"], f"Mask coverage {final['coverage']:.2%}")
    print(
        "Color-adjusted pixels:",
        final["changed_pixels"],
        "Remaining:",
        final["unresolved_pixels"],
    )
    print(
        "Whole-box eligibility unknown. Reconstructed patterns may be aesthetic proposals."
    )
    print("Result:", path / "restored.png")
    return 2 if final["status"] == "needs_review" else 0


if __name__ == "__main__":
    raise SystemExit(main())
