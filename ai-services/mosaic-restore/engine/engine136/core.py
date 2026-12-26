"""One process, one versioned plan. Only the validated final artifacts are published."""

from importlib import import_module
from pathlib import Path
import os, tempfile, json, time, shutil
import cv2 as cv
import numpy as np
from local import ROOT, load, write_image, sha, verify, export_center
from face_v2.pipeline import record
from inlay.pipeline import preflight
from guard_light import guarded

# Working copies of the photo. The service points this at the job's own folder, so
# that a job which is killed leaves nothing behind.
RESULTS = Path(os.environ.get("MOSAIC_RESULTS") or ROOT / "results").resolve()

# The old entry points run these same functions in a tree of subprocesses.
# Paths inside scratch retain the layout required by geometric provenance checks.
SURFACE = (
    "face_v4",
    "regions",
    "connectivity",
    "topology",
    "adaptive",
    "face_v5",
    "wood_join",
    "opposed",
)
RESTORERS = (
    "octagon",
    "repeat_unit",
    "translation",
    "center_v4",
    "band_join",
    "inlay",
    "join_light",
    "partial_fill",
    "seam_detail",
)
PRODUCTS = [
    "restored.png",
    "restored_source.png",
    "route.png",
    "unresolved_final.png",
    "revised.png",
]


def stage(name, fn="finish"):
    return getattr(import_module(name + ".pipeline"), fn)


def log_step(trace, name, row, start):
    trace.append(
        dict(
            stage=name,
            seconds=round(time.monotonic() - start, 3),
            **{
                k: row[k]
                for k in [
                    "status",
                    "decision",
                    "coverage",
                    "restored_sha256",
                    "unresolved_pixels",
                ]
                if k in row
            },
        )
    )


def lid(photo, mask, hashes, work, trace):
    folders = {16: work}
    for i in range(15, 5, -1):
        folders[i] = folders[i + 1] / f"baseline_1_{i}"
    folders[6].mkdir(parents=True)
    spec = [
        ("center", None, ()),
        ("multiscale", "finish", (6,)),
        ("center_v2", "finish_v2", (7,)),
        ("face_v2", "extend", (8,)),
        ("center_v3", "finish_v3", (9,)),
        ("joins", "finish_joins", (10, 9)),
        ("walls", "finish_walls", (11, 9)),
        ("face_v3", "finish_plane", (12, 9)),
        ("material", "finish_material", (13, 9)),
        ("selection", "finish_selection", (13, 14)),
        ("preference", "finish_preference", (13, 14)),
    ]
    history = {}
    for i, (name, fn, deps) in enumerate(spec, 6):
        start = time.monotonic()
        func = stage(name, fn) if fn else export_center
        d = folders[i]
        row = func(photo, mask, *(folders[j] for j in deps), d, write_image)
        if i >= 8:
            row["baseline_sha256"] = history[i - 1]
        if i >= 15:
            row["v13_sha256"] = history[13]
        if i == 16:
            row["v14_sha256"] = history[14]
        history[i] = sha(d / "restored.png")
        row.update(**hashes, restored_sha256=history[i])
        record(d, "report.json", row)
        log_step(trace, name, row, start)


def compute(image, mask_file, photo, mask, options, work, trace):
    hashes = dict(image_sha256=sha(image), mask_sha256=sha(mask_file))
    current = work / "s16"
    lid(photo.copy(), mask.copy(), hashes, current, trace)
    for i, name in enumerate(SURFACE, 17):
        start = time.monotonic()
        cv.setRNGSeed(0)
        dest = work / f"s{i}"
        r = import_module(name + ".cli").run(image, mask_file, current, dest)
        current.rename(dest / f"baseline_1_{i-1}")
        current = dest
        log_step(trace, name, r, start)
    cv.setRNGSeed(0)
    start = time.monotonic()
    dual = work / "s25"
    dual.mkdir()
    r = stage("dual_face", "run")(photo.copy(), mask.copy(), dual)
    r.update(**hashes, restored_sha256=sha(dual / "restored.png"))
    record(dual, "report.json", r)
    log_step(trace, "dual_face", r, start)
    start = time.monotonic()
    d = work / "s26"
    d.mkdir()
    single = current.rename(d / "baseline_1_24")
    dual = dual.rename(d / "baseline_1_25")
    cv.setRNGSeed(0)
    r = stage("routing")(image, mask_file, single, dual, d)
    record(d, "report.json", r)
    log_step(trace, "routing", r, start)
    current = d
    for i, name in enumerate(RESTORERS, 27):
        start = time.monotonic()
        cv.setRNGSeed(0)
        d = work / f"s{i}"
        d.mkdir()
        prev = current.rename(d / f"baseline_1_{i-1}")
        r = stage(name)(image, mask_file, prev, d, **(options if i >= 32 else {}))
        log_step(trace, name, r, start)
        if name == "join_light":
            start = time.monotonic()
            protected = guarded(image, mask_file, prev, d)
            verify(photo, mask, protected)
            write_image(d / "guarded.png", protected)
            guard = dict(
                version="1.33-guard",
                base_report=sha(d / "report.json"),
                output_sha256=sha(d / "guarded.png"),
                outside_changed=0,
            )
            record(d, "guard.json", guard)
            log_step(trace, "strip_guard", guard, start)
        current = d
    return current, r


def restore(image, mask_file, *, physical=None, synthetic=False, keep=False):
    image, mask_file = map(lambda p: Path(p).resolve(), (image, mask_file))
    cv.setNumThreads(2)
    cv.setRNGSeed(0)
    opts = dict(physical=physical, synthetic=synthetic)
    photo, mask, area, face = preflight(image, mask_file, **opts)
    if area["status"] != "eligible":
        return None, area
    if min(mask.shape) < 96:
        raise ValueError("Minimum side is 96 pixels")
    results = RESULTS
    results.mkdir(exist_ok=True)
    trace = []
    with tempfile.TemporaryDirectory(dir=results) as tmp:
        scratch = Path(tmp)
        last, r = compute(image, mask_file, photo, mask, opts, scratch, trace)
        if (
            r["area"] != area
            or sha(image) != r["image_sha256"]
            or sha(mask_file) != r["mask_sha256"]
            or sha(last / "restored.png") != r["restored_sha256"]
        ):
            raise ValueError("Inconsistent inputs or output")
        verify(photo, mask, load(last, "restored.png"))
        done = load(last, "route.png")[:, :, 0] > 0
        left = load(last, "unresolved_final.png", True)
        if (
            not np.array_equal(left, mask & ~done)
            or done[~mask].any()
            or left.sum() != r["unresolved_pixels"]
        ):
            raise ValueError("Invalid coverage")
        if not keep:
            shutil.rmtree(last / "baseline_1_34")
        r.update(
            engine="1.36",
            stages=trace,
            artifacts={f: sha(last / f) for f in PRODUCTS},
            requires_visual_review=True,
        )
        record(last, "report.json", r)
        dest = last.rename(results / ("restore-" + scratch.name))
        return dest, r
