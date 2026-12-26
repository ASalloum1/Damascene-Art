import sys, json, argparse, uuid
from pathlib import Path
import cv2 as cv, numpy as np

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from engine2150.pipeline import check, restore


def main():
    ap = argparse.ArgumentParser(
        prog="./mosaic2150",
        description="Offline regional mosaic calibration. For manual calibration run ./mosaic200.",
    )
    ap.add_argument("action", choices=["check", "restore"])
    ap.add_argument("image", type=Path)
    ap.add_argument("mask", type=Path)
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--inventory", type=Path)
    g.add_argument(
        "--synthetic-box",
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
    dest = a.out or root / "results" / ("v2150-" + uuid.uuid4().hex[:12])
    if a.action == "check":
        r = check(a.image, a.mask, **opts)
    else:
        r = restore(a.image, a.mask, dest, keep=a.keep_stages, **opts)
    if "restored_sha256" in r:
        print(
            json.dumps(
                dict(
                    output=str(dest.absolute()),
                    **{
                        k: r.get(k)
                        for k in [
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
        TypeError,
        KeyError,
        AttributeError,
        ValueError,
        OSError,
        cv.error,
        np.linalg.LinAlgError,
    ) as e:
        sys.exit("Input or restoration error: " + str(e))
