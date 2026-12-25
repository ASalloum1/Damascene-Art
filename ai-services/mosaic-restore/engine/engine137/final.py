"""One final decision per component. Publish only mask-safe image and provenance."""

import numpy as np, cv2 as cv
import json, time, shutil, tempfile
from pathlib import Path
from engine137.stage import base
from engine137.detail import assess_detail
from engine136.core import ROOT, sha, load, verify, write_image, PRODUCTS


def finish(image, mask_file, path, dest):
    start = time.monotonic()
    cv.setNumThreads(2)
    cv.setRNGSeed(0)
    r = json.loads((path / "report.json").read_text())
    if not (
        sha(image) == r["image_sha256"]
        and sha(mask_file) == r["mask_sha256"]
        and all(sha(path / n) == s for n, s in r["artifacts"].items())
    ):
        raise ValueError("Inputs or prediction changed")
    if r["area"]["status"] != "eligible" or r["area"]["upper"] > 0.4:
        raise ValueError("Area not qualified")
    obs = load(image.parent, image.name)
    mask = load(mask_file.parent, mask_file.name, True)
    obs[mask] = 127
    prop = load(path, "restored.png")

    def label(name):
        return cv.imread(str(path / (name + ".png")), -1)

    src, route = label("restored_source"), label("route")
    final, replaced, held, log = assess_detail(obs, mask, prop, src, route, r["lid137"])
    changed = held | replaced
    if np.any(changed & (~mask | (src != 1))) or not np.array_equal(
        final[~changed], prop[~changed]
    ):
        raise ValueError("Unexpected overwrite")
    src[held] = route[held] = 0
    src[replaced] = 47
    route[replaced] = 137
    done = route > 0
    left = mask & ~done
    verify(obs, mask, final)
    if (
        np.any(done & ~mask)
        or not np.array_equal(done, src > 0)
        or not np.array_equal(obs[~done], final[~done])
    ):
        raise ValueError("Provenance mismatch")
    dest.mkdir(parents=True, exist_ok=False)
    products = {
        "restored.png": final,
        "restored_source.png": src,
        "route.png": route,
        "unresolved_final.png": np.uint8(left) * 255,
        "revised.png": np.uint8(changed) * 255,
    }
    for name, value in products.items():
        write_image(dest / name, value)
        if not np.array_equal(cv.imread(str(dest / name), -1), value):
            raise ValueError("PNG did not round-trip")
    status = (
        "complete" if not left.any() else ("partial" if done.any() else "needs_review")
    )
    digest = sha(dest / "restored.png")
    stages = r["stages"] + [
        dict(
            stage="rotation_detail_check",
            seconds=round(time.monotonic() - start, 3),
            status=status,
            restored_sha256=digest,
            coverage=float(done.sum() / mask.sum()),
        )
    ]
    info = dict(
        version="1.37",
        engine="1.37",
        status=status,
        area=r["area"],
        whole_box_eligibility="eligible",
        image_sha256=sha(image),
        mask_sha256=sha(mask_file),
        mask_pixels=int(mask.sum()),
        unresolved_pixels=int(left.sum()),
        coverage=float(done.sum() / mask.sum()),
        previous_coverage=r["coverage"],
        outside_changed=0,
        stages=stages,
        lid137=r["lid137"],
        requires_visual_review=True,
        mirror_pixels=int(replaced.sum()),
        withheld_pixels=int(held.sum()),
        source_key="Route 137, source 47 = validated same-lid mirror. Zero = unfilled or outside. Other codes inherited. revised.png marks replacements and withdrawals.",
        detail_checks=log,
        restored_sha256=digest,
        artifacts={n: sha(dest / n) for n in PRODUCTS},
    )
    (dest / "report.json").write_text(json.dumps(info, indent=2, allow_nan=False))
    return info


def restore(image, mask_file, *, physical=None, synthetic=False, keep=False):
    image, mask_file = Path(image).resolve(), Path(mask_file).resolve()
    work, r = base(image, mask_file, physical=physical, synthetic=synthetic, keep=keep)
    if work is None:
        return None, r
    with tempfile.TemporaryDirectory(dir=ROOT / "results") as tmp:
        d = Path(tmp) / "final"
        info = finish(image, mask_file, work, d)
        if keep:
            work.rename(d / "before_detail")
        else:
            shutil.rmtree(work)
        path = d.rename(ROOT / "results" / ("v137-" + Path(tmp).name))
    return path, info
