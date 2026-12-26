"""Optional v1.33 guard. Preserve the unblended profiles of detected long strips."""

from pathlib import Path
import json, sys, subprocess
import cv2 as cv, numpy as np
from local import verify, sha, write_image, ROOT, load
from join_light.fit import pose, correct, project, fit
from join_light.repair import clamp, rails, cap


def protect(frame, photo_adjusted, active, t, info):
    if not info.get("horizontal"):
        return photo_adjusted
    x, y, w, h = cv.boundingRect(np.uint8(active))
    Y, X = np.mgrid[y : y + h, x : x + w].astype("f")
    H = pose(t)
    if info["axes_before"] != info["axes_after"]:
        H = correct(H, info["correction"])
    u, v = project(np.linalg.inv(H), X, Y)
    edge = np.zeros_like(u, bool)
    for sign, slope, lo, hi, count in info["horizontal"]:
        z = sign * (v - u * slope)
        edge |= (z > lo) & (z < hi)
    a = np.clip(cv.distanceTransform(np.uint8(~edge), cv.DIST_L2, 5) / 9.0, 0, 1)[
        ..., None
    ]
    out = photo_adjusted.copy()
    roi = np.s_[y : y + h, x : x + w]
    out[roi] = clamp(frame[roi] * (1 - a) + photo_adjusted[roi] * a)
    return out


def guarded(image, mask_path, base, d):
    r = json.loads((d / "report.json").read_text())
    if (
        r["version"] != "1.33"
        or r["area"]["status"] != "eligible"
        or r["image_sha256"] != sha(image)
        or r["mask_sha256"] != sha(mask_path)
        or r["baseline_sha256"] != sha(base / "restored.png")
        or r["restored_sha256"] != sha(d / "restored.png")
    ):
        raise ValueError("Invalid baseline, area or inputs")
    im = load(image.parent, image.name)
    mask = load(mask_path.parent, mask_path.name, True)
    old = load(base, "restored.png")
    full = load(d, "restored.png")
    verify(im, mask, old)
    verify(im, mask, full)
    active = load(d, "revised.png", True)
    if active[~mask].any() or not np.array_equal(
        active, cv.imread(str(d / "route.png"), 0) == 133
    ):
        raise ValueError("Invalid refinement region")
    verify(old, active, full)
    reg = r["join_light"]
    if not (active.any() and reg.get("horizontal")):
        return full
    t = r["inlay"]
    im[mask] = 127
    info = {}
    H = fit(im, mask, t, info)
    x, y, w, h = cv.boundingRect(np.uint8(active))
    box = np.s_[
        max(0, y - 48) : min(im.shape[0], y + h + 48),
        max(0, x - 48) : min(im.shape[1], x + w + 48),
    ]
    Y, X = np.mgrid[box].astype("f")
    u, v = project(np.linalg.inv(H), X, Y)
    b = old[box]
    zone = active[box]
    out = b.astype("f")
    rails(im, mask, zone, H, u, v, out, info)
    cap(im, mask, b, zone, H, u, v, out, info)
    if info["horizontal"] != reg["horizontal"]:
        raise ValueError("Band geometry mismatch")
    frame = old.copy()
    frame[box][zone] = clamp(out[zone])
    candidate = protect(frame, full, active, t, reg)
    verify(im, mask, candidate)
    verify(full, active, candidate)
    return candidate


def main():
    cv.setNumThreads(2)
    cv.setRNGSeed(0)
    p = subprocess.run(
        [sys.executable, str(ROOT / "join_light/cli.py"), *sys.argv[1:]],
        capture_output=True,
        text=True,
    )
    print(p.stdout, end="")
    print(p.stderr, end="", file=sys.stderr)
    if p.returncode or "Results: " not in p.stdout:
        return p.returncode
    d = Path(p.stdout.split("Results: ")[1].splitlines()[0])
    if d.parent != ROOT / "results" or not d.name.startswith("light-"):
        raise ValueError("Invalid output path")
    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument("image", type=Path)
    parser.add_argument("mask", type=Path)
    parser.add_argument("--inventory", type=Path)
    parser.add_argument("--synthetic-single-face", action="store_true")
    args = parser.parse_args()
    image, mask = args.image.resolve(), args.mask.resolve()
    output = guarded(image, mask, d / "baseline_1_32", d)
    dest = d / "guarded.png"
    write_image(dest, output)
    verify(
        load(image.parent, image.name),
        load(mask.parent, mask.name, True),
        cv.imread(str(dest)),
    )
    (d / "guard.json").write_text(
        json.dumps(
            dict(
                version="1.33-guard",
                base_report=sha(d / "report.json"),
                output_sha256=sha(dest),
                outside_changed=0,
            ),
            indent=2,
        )
    )
    print("Guarded:", dest)
    return 0


if __name__ == "__main__":
    sys.exit(main())
