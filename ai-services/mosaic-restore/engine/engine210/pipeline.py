"""One-view automatic calibration. v1.45 remains the fallback and owns the safety gate."""

from pathlib import Path
import json, tempfile, shutil
import cv2 as cv, numpy as np
from engine145 import gate
from engine136.core import ROOT, load, sha, write_image, verify
from engine200.assisted import base, dump
from engine200.geometry import require
from .search import shortlist, quality, accept, load_core


def inputs(image, mask):
    a = load(image.parent, image.name)
    raw = cv.imread(str(mask), -1)
    require(
        mask.read_bytes()[:8] == b"\x89PNG\r\n\x1a\n"
        and raw is not None
        and raw.dtype == np.uint8
        and raw.shape == a.shape[:2]
        and np.isin(raw, [0, 1, 255]).all()
        and raw.any(),
        "Use a nonempty binary grayscale PNG mask",
    )
    m = raw > 0
    safe = a.copy()
    safe[m] = 127
    return a, m, safe


def verify_area(r, physical, synthetic):
    require(
        r.get("version") == "1.45" and r["quality"]["status"] == "pass",
        "Expected eligible v1.45 baseline",
    )
    require(
        r["area"]["status"] == "eligible" and 0 <= r["area"]["upper"] <= 0.4,
        "40 percent gate",
    )
    if physical is not None:
        from inlay.limit import inventory

        require(
            not synthetic and r["area"] == inventory(physical), "Inventory mismatch"
        )
    else:
        require(synthetic, "Need physical inventory or explicit simulated damage")


def check(image, mask, physical=None, synthetic=False):
    inputs(image, mask)
    r = gate.check(image, mask, physical=physical, synthetic_box=synthetic)
    if r["quality"]["status"] != "pass" and r["status"] == "eligible":
        r.update(status="unknown", message_ar="تعذر تأكيد وضوح التفاصيل")
    if r["status"] == "eligible":
        verify_area(r, physical, synthetic)
    return dict(r, version="2.1")


def publish(image, mask, baseline, dest, *, physical=None, synthetic=False, keep=False):
    r = json.loads((baseline / "report.json").read_text())
    hashes = dict(image_sha256=sha(image), mask_sha256=sha(mask))
    verify_area(r, physical, synthetic)
    require(all(r[k] == h for k, h in hashes.items()), "Input changed")
    require(
        all(sha(baseline / n) == h for n, h in r["artifacts"].items()),
        "Invalid baseline artifacts",
    )
    a, m, safe = inputs(image, mask)
    old = load(baseline, "restored.png")
    labels = cv.imread(str(baseline / "restored_source.png"), -1)
    verify(a, m, old)
    require(
        not labels[~m].any() and np.array_equal(old[labels == 0], safe[labels == 0]),
        "Baseline provenance mismatch",
    )
    cv.setNumThreads(2)
    cv.setRNGSeed(0)
    dest = dest.absolute()
    require(not dest.exists(), "Choose a new destination")
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        d = Path(tmp) / "run"
        d.mkdir()
        out = old
        selected = "v1.45"
        reason = "preserve_multi_surface"
        log = dict(faces=[], trials=[], shortlisted=None)
        if r["mode"] == "existing":
            core = load_core(baseline, hashes)
            if not core:
                raise ValueError("Missing automatic geometry in v1.45 stages")
            probe, log, best = shortlist(safe, m, core, synthetic)
            log["previous"] = quality(probe, old, labels > 0)
            reason = "no_verified_alternative"
            if best is not None:
                _, index, face, sym = best
                alt = d / "candidate"
                alt.mkdir()
                cv.setRNGSeed(0)
                candidate, ids, _ = base(safe, dict(face=face, sym=sym, loss=m), alt)
                verify(a, m, candidate)
                require(
                    not ids[~m].any()
                    and np.array_equal(safe[ids == 0], candidate[ids == 0]),
                    "Candidate provenance mismatch",
                )
                log["alternative"] = quality(probe, candidate, ids > 0)
                better, reason = accept(log["previous"], log["alternative"])
                if (m & (labels > 0) & (ids == 0)).any():
                    better = False
                    reason = "would_reopen_filled_pixels"
                if better:
                    selected = "recalibrated"
                    out = candidate
                    labels = ids
                if not keep:
                    for p in list(alt.iterdir()):
                        if p.name not in [
                            "restored.png",
                            "rotation.json",
                            "restored_source.png",
                            "center_report.json",
                            "hybrid_report.json",
                            "apf_report.json",
                        ]:
                            p.unlink()
            overlay = safe.copy()
            for idx, face in enumerate(log["faces"]):
                color = (
                    (65, 164, 255)
                    if idx == 0 and core["face"]["status"] == "detected"
                    else (110, 230, 124)
                )
                pts = np.rint(face["corners"]).astype("int32")
                cv.polylines(overlay, [pts], True, color, 3, cv.LINE_AA)
            for trial in log["trials"]:
                cv.drawMarker(
                    overlay,
                    tuple(np.rint(trial["center"]).astype(int)),
                    (255, 235, 70),
                    cv.MARKER_CROSS,
                    12,
                    1,
                )
            write_image(d / "hypotheses.png", overlay)
        done = labels > 0
        changed = np.any(old != out, axis=2)
        require(not changed[~m].any(), "Outside mask edit")
        for n, b in [
            ("restored", out),
            ("restored_source", labels),
            ("unresolved_final", np.uint8(m & ~done) * 255),
            ("revised", np.uint8(changed) * 255),
        ]:
            write_image(d / (n + ".png"), b)
        verify(a, m, load(d, "restored.png"))
        require(
            sha(image) == hashes["image_sha256"] and sha(mask) == hashes["mask_sha256"],
            "Input changed during calibration",
        )
        shutil.copy2(baseline / "report.json", d / "previous.json")
        dump(d / "search.json", log)
        files = {str(f.relative_to(d)): sha(f) for f in d.rglob("*") if f.is_file()}
        report = dict(
            version="2.1",
            **hashes,
            status=(
                "complete"
                if done.sum() == m.sum()
                else "partial" if done.any() else "needs_review"
            ),
            synthetic=synthetic,
            area=r["area"],
            quality=r["quality"],
            mode=r["mode"],
            selected=selected,
            reason=reason,
            trials=len(log["trials"]),
            coverage=float(done.sum() / m.sum()),
            unresolved_pixels=int((m & ~done).sum()),
            outside_changed=0,
            previous_coverage=r["coverage"],
            previous_sha256=r["restored_sha256"],
            restored_sha256=files["restored.png"],
            changed=int(changed.sum()),
            artifacts=files,
            manual_calibration=False,
            requires_visual_review=True,
            source_key=(
                "See previous.json"
                if selected == "v1.45"
                else "See candidate/center_report.json. 4-5 = aesthetic completion"
            )
        )
        dump(d / "report.json", report)
        d.rename(dest)
    return report


def restore(image, mask, dest, physical=None, synthetic=False, keep=False):
    r = check(image, mask, physical, synthetic)
    if r["status"] != "eligible":
        return r
    require(not dest.exists(), "Choose a new destination")
    path, old = gate.restore(
        image, mask, physical=physical, synthetic_box=synthetic, keep=True
    )
    if path is None:
        return dict(old, version="2.1")
    report = publish(
        image, mask, path, dest, physical=physical, synthetic=synthetic, keep=keep
    )
    if keep:
        shutil.move(str(path), str(dest / "baseline_145"))
    elif path.parent == ROOT / "results" and path.name.startswith("v145-"):
        shutil.rmtree(path)
    return report
