import sys, json, argparse, tempfile, os
from pathlib import Path
import cv2 as cv, numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from engine145 import gate
from engine136.core import sha, load, verify, write_image
from engine138.quality import inspect
from engine200.geometry import prepare, require
from engine200.assisted import dump, restore
from auto_rotation import xy


def preview(obs, plans):
    a = obs.copy()
    for i, p in enumerate(plans, 1):

        def line(pts, col, width=1, closed=False):
            cv.polylines(
                a, [np.rint(pts).astype("int32")], closed, col, width, cv.LINE_AA
            )

        c = p["face"]["corners"]
        color = (80, 235, 255)
        line(c, color, 2, True)
        cv.putText(
            a, str(i), tuple(np.int32(c[0])), cv.FONT_HERSHEY_SIMPLEX, 0.7, color, 2
        )
        frame = p["frame"]
        line(xy([[-1, -1], [1, -1], [1, 1], [-1, 1]], frame), (255, 210, 40), 1, True)
        for _, _, route in p["routes"]:
            for op in [route.get("secondary", {}), route["primary"]]:
                if op.get("kind") in ["mirror_x", "mirror_y"]:
                    line(
                        xy(
                            (
                                [[0, -1], [0, 1]]
                                if op["kind"] == "mirror_x"
                                else [[-1, 0], [1, 0]]
                            ),
                            frame,
                        ),
                        (255, 220, 60),
                        2,
                    )
        s = p["sym"]
        if s:
            for t in np.arange(s["order"]) * 2 * np.pi / s["order"]:
                line(
                    xy(
                        [
                            [0, 0],
                            np.array([np.cos(t), np.sin(t)]) * s["radial_support"][1],
                        ],
                        np.array(s["plane_px"]),
                    ),
                    (100, 245, 140),
                )
            cv.drawMarker(
                a,
                tuple(np.rint(s["center_xy"]).astype(int)),
                (45, 90, 255),
                cv.MARKER_CROSS,
                16,
                2,
            )
    return a


def grid(obs):
    # A coordinate reference for authoring JSON. Never passed to reconstruction.
    h, w = obs.shape[:2]
    a = obs.copy()
    step = max(50, round(max(w, h) / 1200) * 100)
    for x in range(0, w, step):
        cv.line(a, (x, 0), (x, h - 1), (255, 255, 255))
    for y in range(0, h, step):
        cv.line(a, (0, y), (w - 1, y), (255, 255, 255))
    a = cv.addWeighted(a, 0.45, obs, 0.55, 0.0)
    for x in range(0, w, step):
        for y in range(0, h, step):
            if x and y and step < 100:
                continue
            text = f"{x},{y}"
            for color, thick in [((0, 0, 0), 3), ((170, 255, 250), 1)]:
                cv.putText(
                    a,
                    text,
                    (x + 2, y + 14),
                    cv.FONT_HERSHEY_SIMPLEX,
                    0.38,
                    color,
                    thick,
                    cv.LINE_AA,
                )
    return a


def main():
    parser = argparse.ArgumentParser(
        prog="./mosaic200",
        description="Calibrated restoration. Use ./mosaic200 auto check|restore ... for v1.45.",
    )
    parser.add_argument("command", choices=["grid", "check", "assist"])
    parser.add_argument("image", type=Path)
    parser.add_argument("mask", type=Path)
    parser.add_argument("--calibration", type=Path)
    g = parser.add_mutually_exclusive_group()
    g.add_argument(
        "--synthetic-box",
        action="store_true",
        help="Only simulated loss on a previously intact box",
    )
    g.add_argument("--inventory", type=Path)
    parser.add_argument("--out", type=Path)
    a = parser.parse_args()
    cv.setNumThreads(2)
    cv.setRNGSeed(0)
    if a.command == "grid":
        require(
            not (a.inventory or a.synthetic_box or a.calibration),
            "grid only needs image and mask",
        )
    else:
        require(
            a.calibration and (a.synthetic_box or a.inventory),
            "Provide calibration and either --inventory or --synthetic-box",
        )
    paths = [a.image, a.mask, a.calibration] + ([a.inventory] if a.inventory else [])
    hashes = [sha(p) for p in paths if p]
    image = load(a.image.parent, a.image.name)
    raw = cv.imread(str(a.mask), -1)
    require(
        a.mask.read_bytes()[:8] == b"\x89PNG\r\n\x1a\n"
        and raw is not None
        and raw.dtype == np.uint8
        and raw.shape == image.shape[:2]
        and np.isin(raw, [0, 1, 255]).all()
        and raw.any(),
        "Use a nonempty binary grayscale PNG matching the photo",
    )
    mask = raw > 0
    obs = image.copy()
    obs[mask] = 127
    if a.command == "grid":
        dest = a.out or ROOT / "results" / ("grid_" + os.urandom(5).hex())
        dest.mkdir(parents=True, exist_ok=False)
        write_image(dest / "grid.png", grid(obs))
        dump(
            dest / "template.json",
            dict(
                size=list(mask.shape[::-1]),
                faces=[
                    dict(
                        id="lid", corners=[], motif=dict(order=None, center=[], tip=[])
                    )
                ],
            ),
        )
        print(dest.absolute())
        return 0
    spec = json.loads(a.calibration.read_text())
    physical = json.loads(a.inventory.read_text()) if a.inventory else None
    require(a.synthetic_box or isinstance(physical, dict), "Invalid inventory")
    plans, owner, area = prepare(spec, mask, physical)
    quality = inspect(obs, mask)
    passed = area["status"] == "eligible" and quality["status"] == "pass"
    dest = a.out or ROOT / "results" / ("assisted_" + os.urandom(5).hex())
    dest = dest.absolute()
    require(not dest.exists(), "Choose a new output directory")
    dest.parent.mkdir(parents=True, exist_ok=True)
    report = dict(
        version="2.0-assisted.1",
        status="ready" if passed else "blocked",
        image_sha256=hashes[0],
        mask_sha256=hashes[1],
        calibration_sha256=hashes[2],
        area=area,
        quality=quality,
        mask_pixels=int(mask.sum()),
        manual_calibration=True,
        synthetic=a.synthetic_box,
    )
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        d = Path(tmp) / "run"
        d.mkdir()
        dump(d / "calibration.json", spec)
        if physical is not None:
            dump(d / "inventory.json", physical)
        write_image(d / "preview.png", preview(obs, plans))
        write_image(d / "surface.png", owner)
        if passed and a.command == "assist":
            report.update(restore(obs, mask, plans, d))
            verify(image, mask, cv.imread(str(d / "restored.png")))
            report.update(outside_changed=0, restored_sha256=sha(d / "restored.png"))
        report["faces"] = [
            {k: p[k] for k in ("id", "face", "frame", "sym", "estimated_fraction")}
            for p in plans
        ]
        require(hashes == [sha(p) for p in paths], "Input changed")
        dump(d / "report.json", report)
        d.rename(dest)
    print(
        json.dumps(
            dict(
                output=str(dest),
                status=report["status"],
                area=area,
                quality=quality["status"],
                coverage=report.get("coverage"),
                outside_changed=report.get("outside_changed"),
            ),
            indent=2,
        )
    )
    return 0 if passed else 3


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (
        ValueError,
        TypeError,
        KeyError,
        IndexError,
        AttributeError,
        OverflowError,
        OSError,
        cv.error,
        np.linalg.LinAlgError,
    ) as e:
        sys.exit("Calibration or input error: " + str(e))
