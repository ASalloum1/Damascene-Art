"""Preserve existing predictions and repair synthetic paint fringes, with a front fallback."""

import tempfile, shutil, json
from pathlib import Path
import cv2 as cv
import numpy as np
from engine2100 import pipeline as previous
from engine2100.pipeline import (
    inputs,
    write_image,
    sha,
    verify,
    dump,
    require,
    eligible,
    needs_wall,
)
from .edges import recover, bridge
from .front import plane, repeat

VERSION = "2.11-rc"
FRONT = "rectified_front"


def prepare(image, mask, physical, synthetic, painted, work):
    require(
        not painted or (synthetic and physical is None),
        "Paint recovery is for synthetic masks only",
    )
    original, m, s = inputs(image, mask)
    r, log = recover(original, m) if painted else (m.copy(), [])
    require(not (m & ~r).any(), "Mask shrank")
    effective = work / "effective_mask.png"
    write_image(effective, np.uint8(r) * 255)
    s[r] = 127
    gate = previous.check(image, effective, physical, synthetic)
    gate = dict(
        gate,
        version=VERSION,
        painted_black=painted,
        original_pixels=int(m.sum()),
        effective_pixels=int(r.sum()),
        edge_checks=log,
    )
    data = None
    if (
        needs_wall(gate, physical, synthetic)
        and cv.connectedComponents(np.uint8(r))[0] == 2
    ):
        try:
            p, area, frame = plane(s, r)
            data = p, frame
            for key in ("calibration_error", "wall_error", "message_ar"):
                gate.pop(key, None)
            gate.update(
                status=area["status"],
                mode=FRONT,
                area=area,
                manual_calibration=False,
                frame=frame.tolist(),
                estimated_fraction=p["estimated_fraction"],
                corners=p["face"]["corners"],
            )
        except (ValueError, cv.error, np.linalg.LinAlgError) as e:
            gate["front_error"] = str(e)
    return gate, original, m, r, s, data


def check(image, mask, physical=None, synthetic=False, painted=False):
    with tempfile.TemporaryDirectory() as tmp:
        return prepare(image, mask, physical, synthetic, painted, Path(tmp))[0]


def restore(
    image, mask, dest, physical=None, synthetic=False, keep=False, painted=False
):
    require(not dest.exists(), "Choose a new directory")
    hashes = sha(image), sha(mask)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        d = Path(tmp) / "result"
        d.mkdir()
        gate, a, m, r, s, data = prepare(image, mask, physical, synthetic, painted, d)
        if (
            gate["status"] != "eligible"
            or not eligible(gate["area"])
            or gate["quality"]["status"] != "pass"
        ):
            return gate
        if data is not None:
            try:
                out, ids, log = repeat(s, r, *data, d)
            except (ValueError, cv.error, np.linalg.LinAlgError) as e:
                return dict(gate, status="needs_review", reason=str(e))
            gate.update(
                selected=FRONT,
                reason="mirror_and_repeated_cell",
                trials=log["trials"],
                source_key="6 mirror, 1101 cell, 1102 rim, 1103 background",
                aesthetic_only=True,
            )
            dump(d / "selection.json", log)
        else:
            base = Path(tmp) / "baseline"
            prior = previous.restore(image, mask, base, physical, synthetic, keep)
            if "restored_sha256" not in prior:
                return prior
            require(
                eligible(prior["area"])
                and prior["quality"]["status"] == "pass"
                and prior["manual_calibration"] is False,
                "Invalid baseline",
            )
            require(
                sha(base / "restored.png") == prior["restored_sha256"],
                "Baseline changed",
            )
            pred = cv.imread(str(base / "restored.png"))
            verify(a, m, pred)
            ids = cv.imread(str(base / "restored_source.png"), -1).astype("uint16")
            require(not ids[~m].any(), "Invalid baseline sources")
            if (r & ~m).any() and not ids[m].all():
                return dict(
                    gate, status="needs_review", reason="Incomplete boundary support"
                )
            out = bridge(pred, m, r)
            ids[r & ~m] = 1110
            require(np.array_equal(out[m], pred[m]), "Core changed")
            gate.update(
                selected=prior.get("selected", prior.get("mode", "previous")),
                manual_calibration=prior["manual_calibration"],
                reason=prior.get("reason", "retained"),
                trials=prior.get("trials", 1),
                baseline_sha256=prior["restored_sha256"],
                source_key="1110 edge recovery, other values in baseline_report.json",
                aesthetic_only=prior.get(
                    "aesthetic_only", prior.get("aesthetic_center")
                ),
            )
            shutil.copyfile(base / "report.json", d / "baseline_report.json")
            for name in [
                "selection.json",
                "detection.png",
                "surface.png",
                "geometry.json",
            ]:
                if (base / name).is_file():
                    shutil.copyfile(base / name, d / name)
            if keep:
                shutil.move(str(base), str(d / "baseline"))
        require(not ids[~r].any(), "Outside source")
        missing = r & (ids == 0)
        for key, value in [
            ("restored", out),
            ("restored_source", ids),
            ("unresolved_final", np.uint8(missing) * 255),
            ("recovered_edge", np.uint8(r & ~m) * 255),
        ]:
            file = d / (key + ".png")
            write_image(file, value)
            require(np.array_equal(value, cv.imread(str(file), -1)), "Write mismatch")
        verify(a, r, cv.imread(str(d / "restored.png")))
        require(hashes == (sha(image), sha(mask)), "Input changed")
        result = dict(
            gate,
            status="partial" if missing.any() else "complete",
            image_sha256=hashes[0],
            mask_sha256=hashes[1],
            effective_mask_sha256=sha(d / "effective_mask.png"),
            restored_sha256=sha(d / "restored.png"),
            coverage=float((ids[r] > 0).mean()),
            unresolved_pixels=int(missing.sum()),
            outside_changed=0,
            changed_outside_initial=int(np.any(out[~m] != a[~m], axis=1).sum()),
            requires_visual_review=True,
        )
        dump(d / "report.json", result)
        d.rename(dest)
        return result
