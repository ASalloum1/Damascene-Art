"""Preserve the complete 2.8 path and only reconsider supported central inlays."""

import tempfile, json, shutil
from pathlib import Path
import cv2 as cv
import numpy as np
from engine280 import pipeline as previous
from engine210.pipeline import inputs, sha, write_image, verify, dump, require
from .selector import choose


def check(image, mask, physical=None, synthetic=False):
    gate = previous.check(image, mask, physical, synthetic)
    require(gate.get("synthetic", synthetic) == synthetic, "Damage mode conflict")
    return dict(gate, synthetic=synthetic, version="2.9-rc")


def publish(image, mask, base, dest, gate, keep=False):
    require(not dest.exists(), "Choose a new output directory")
    r = json.loads((base / "report.json").read_text())
    require(
        gate["status"] == "eligible"
        and gate["quality"]["status"] == "pass"
        and gate["area"]["status"] == "eligible"
        and 0 <= gate["area"]["upper"] <= 0.40
        and gate["area"] == r["area"]
        and gate["synthetic"] == r["synthetic"]
        and r["manual_calibration"] is False,
        "Eligibility or automatic path mismatch",
    )
    require(
        sha(image) == r["image_sha256"]
        and sha(mask) == r["mask_sha256"]
        and sha(base / "restored.png") == r["restored_sha256"],
        "Input or result changed",
    )
    photo, m, obs = inputs(image, mask)
    old = cv.imread(str(base / "restored.png"))
    labels = cv.imread(str(base / "restored_source.png"), -1)
    verify(photo, m, old)
    require(
        labels is not None
        and labels.shape == m.shape
        and not labels[~m].any()
        and (m & (labels == 0)).sum() == r["unresolved_pixels"],
        "Invalid source map",
    )
    dual = r["mode"] == "independent_surfaces"
    lid = m
    if dual:
        owner = cv.imread(str(base / "surface.png"), -1)
        require(
            owner is not None
            and owner.shape == m.shape
            and set(np.unique(owner[m])) == {1, 2},
            "Missing assignments",
        )
        lid = m & (owner == 1)
        require(lid.sum() == r["assignment"]["lid"], "Surface count changed")
    cv.setNumThreads(2)
    cv.setRNGSeed(290)
    try:
        require(dual or r["mode"] == "existing", "Unsupported surface plan")
        out, ids, log = choose(obs, m, lid, old, labels)
    except (ValueError, np.linalg.LinAlgError, cv.error) as error:
        out, ids = old, labels
        log = dict(selected="v2.8", reason=str(error))
    changed = np.any(out != old, 2)
    require(
        not changed[~lid].any()
        and np.array_equal(labels[~lid], ids[~lid])
        and not ((labels > 0) & (ids == 0)).any(),
        "Surface protection failed",
    )
    missing = m & (ids == 0)
    count = int(missing.sum())
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        d = Path(tmp) / "result"
        d.mkdir()
        if keep:
            shutil.copytree(base, d / "baseline")
        shutil.copyfile(base / "report.json", d / "baseline_report.json")
        if dual:
            for name in [
                "surface.png",
                "geometry.json",
                "detection.png",
                "lid_report.json",
            ]:
                shutil.copyfile(base / name, d / name)
        for key, value in [
            ("restored", out),
            ("restored_source", ids),
            ("unresolved_final", np.uint8(missing) * 255),
            ("center_change", np.uint8(changed) * 255),
        ]:
            write_image(d / (key + ".png"), value)
            require(
                np.array_equal(cv.imread(str(d / (key + ".png")), -1), value),
                "Write mismatch",
            )
        verify(photo, m, cv.imread(str(d / "restored.png")))
        require(
            sha(image) == r["image_sha256"] and sha(mask) == r["mask_sha256"],
            "Inputs changed during run",
        )
        dump(d / "selection.json", log)
        result = {
            k: r[k]
            for k in (
                "mode",
                "area",
                "quality",
                "image_sha256",
                "mask_sha256",
                "synthetic",
                "manual_calibration",
            )
        }
        result.update(
            version="2.9-rc",
            status="partial" if count else "complete",
            selected=log["selected"],
            reason=log["reason"],
            trials=len(log.get("candidates", {})) or 1,
            coverage=float(ids[m].astype(bool).mean()),
            unresolved_pixels=count,
            outside_changed=0,
            previous_sha256=r["restored_sha256"],
            restored_sha256=sha(d / "restored.png"),
            changed=int(changed.sum()),
            requires_visual_review=True,
            aesthetic_center=log["selected"] != "v2.8",
            source_key="901 woven design, 902 kite design, other codes as in baseline_report.json",
        )
        if dual:
            result.update(
                assignment=r["assignment"],
                surface_coverage=dict(
                    lid=float((ids[lid] > 0).mean()),
                    front=float((ids[m & ~lid] > 0).mean()),
                ),
            )
        dump(d / "report.json", result)
        d.rename(dest)
    return result


def restore(image, mask, dest, physical=None, synthetic=False, keep=False):
    gate = check(image, mask, physical, synthetic)
    if gate["status"] != "eligible":
        return gate
    require(not dest.exists(), "Choose a new directory")
    if gate.get("mode") in ("geometric_planes", "auto_polygon"):
        return previous.restore(image, mask, dest, physical, synthetic, keep)
    dest.parent.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as work:
        base = Path(work) / "candidate"
        r = previous.restore(image, mask, base, physical, synthetic, keep)
        if "restored_sha256" not in r:
            return r
        return publish(image, mask, base, dest, gate, keep)
