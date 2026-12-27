import sys, json, argparse, uuid
from pathlib import Path
import cv2 as cv, numpy as np

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
import active
import tempfile


def main():
    active.load()
    cv.setNumThreads(2)
    ap = argparse.ArgumentParser(
        prog="mosaic",
        description="Offline regional mosaic calibration. For manual calibration run ./mosaic200.",
    )
    ap.add_argument(
        "--version",
        action="version",
        version="%(prog)s " + active.VERSION + " " + active.BUILD,
    )
    ap.add_argument("action", choices=["check", "restore"])
    ap.add_argument("image", type=Path)
    ap.add_argument(
        "mask",
        nargs="?",
        type=Path,
        help="PNG mask. Omit for black marks with --synthetic-box",
    )
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--inventory", type=Path)
    g.add_argument(
        "--synthetic-box",
        "--synthetic-single-face",
        action="store_true",
        help="Only simulated loss on a previously intact box",
    )
    ap.add_argument(
        "--painted-black",
        action="store_true",
        help="Recover antialiased margins on black synthetic marks only.",
    )
    ap.add_argument("--keep-stages", action="store_true")
    ap.add_argument("--out", type=Path)
    a = ap.parse_args()
    opts = dict(
        painted=a.painted_black,
        physical=json.loads(a.inventory.read_text()) if a.inventory else None,
        synthetic=a.synthetic_box,
    )
    if a.inventory and not isinstance(opts["physical"], dict):
        ap.error("Invalid inventory")
    dest = a.out or root / "results" / ("v2210-" + uuid.uuid4().hex[:12])
    with tempfile.TemporaryDirectory() as work:
        if a.mask is None:
            if not a.synthetic_box:
                ap.error("A separate mask is required with --inventory")
            _, get_mask = active.load()
            image = cv.imread(str(a.image))
            if image is None:
                ap.error("Invalid image")
            mark = get_mask(image)
            if not mark.any() or mark.all():
                ap.error("Missing or unusable black mask")
            a.mask = Path(work) / "mask.png"
            if not cv.imwrite(str(a.mask), mark):
                raise OSError("Cannot write mask")
            opts["painted"] = True
        r = active.run(a.action, a.image, a.mask, dest, keep=a.keep_stages, **opts)
    if "restored_sha256" in r and not r.get("code"):
        print(
            json.dumps(
                dict(
                    output=str(dest.absolute()),
                    **{
                        k: r.get(k)
                        for k in [
                            "version",
                            "build",
                            "status",
                            "selected",
                            "reason",
                            "trials",
                            "coverage",
                            "unresolved_pixels",
                            "outside_changed",
                        ]
                    }
                ),
                indent=2,
            )
        )
        return 0 if r["coverage"] else 2
    print(json.dumps(r, ensure_ascii=False, indent=2))
    return 0 if r["status"] == "eligible" else 3


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (
        active.ReleaseError,
        TypeError,
        KeyError,
        AttributeError,
        ValueError,
        OSError,
        cv.error,
        np.linalg.LinAlgError,
    ) as e:
        sys.exit("Input or restoration error: " + str(e))
