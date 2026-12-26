import sys, json, argparse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from engine141.gate import restore, check


def main():
    parser = argparse.ArgumentParser(
        prog="./mosaic141",
        description="Offline wood mosaic repair. Real damage requires physical surface bounds.",
    )
    parser.add_argument("command", choices=["restore", "check"])
    parser.add_argument("image", type=Path)
    parser.add_argument("mask", type=Path, help="Binary PNG, white marks loss")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--inventory", type=Path)
    group.add_argument(
        "--synthetic-single-face",
        action="store_true",
        help="Only for simulated loss on a previously intact box",
    )
    group.add_argument(
        "--synthetic-box",
        action="store_true",
        help="Simulated damage on an intact box, including masks spanning several visible surfaces",
    )
    parser.add_argument("--keep-stages", action="store_true")
    a = parser.parse_args()
    try:
        if a.command == "check":
            r = check(
                a.image,
                a.mask,
                physical=json.loads(a.inventory.read_text()) if a.inventory else None,
                synthetic=a.synthetic_single_face,
                synthetic_box=a.synthetic_box,
            )
            print(json.dumps(r, ensure_ascii=False))
            return 0 if r["status"] == "eligible" else 2
        path, r = restore(
            a.image,
            a.mask,
            physical=json.loads(a.inventory.read_text()) if a.inventory else None,
            synthetic=a.synthetic_single_face,
            synthetic_box=a.synthetic_box,
            keep=a.keep_stages,
        )
    except (
        ValueError,
        TypeError,
        OSError,
        KeyError,
        AttributeError,
        ZeroDivisionError,
        OverflowError,
    ) as ex:
        parser.error(str(ex))
    if path is None:
        print(json.dumps(r, ensure_ascii=False))
        return 2
    print("Results:", path)
    print(r["status"], r["coverage"], "Review restored.png and report.json")
    return 2 if r["status"] == "needs_review" else 0


if __name__ == "__main__":
    sys.exit(main())
