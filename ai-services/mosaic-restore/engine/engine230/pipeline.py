"""Regional selection, with v2.1 retained wherever evidence is weak."""

from pathlib import Path
import tempfile, shutil, json
import cv2 as cv, numpy as np
from engine210 import pipeline as prev
from engine210.pipeline import (
    inputs,
    base,
    dump,
    require,
    sha,
    load,
    verify,
    write_image,
    ROOT,
)
from .regional import choose


def check(image, mask, physical=None, synthetic=False):
    return dict(prev.check(image, mask, physical, synthetic), version="2.3")


def publish(image, mask, baseline, dest, *, physical=None, synthetic=False, keep=False):
    r = json.loads((baseline / "report.json").read_text())
    hashes = dict(image_sha256=sha(image), mask_sha256=sha(mask))
    gate = check(image, mask, physical, synthetic)
    require(
        gate["status"] == "eligible"
        and gate["quality"]["status"] == "pass"
        and gate["area"] == r["area"]
        and 0 <= r["area"]["upper"] <= 0.4,
        "Area or image quality gate",
    )
    require(
        r["version"] == "2.1"
        and r["synthetic"] == synthetic
        and not r["manual_calibration"]
        and r["restored_sha256"] == sha(baseline / "restored.png"),
        "Unverified baseline",
    )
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

        route = np.uint8(labels > 0)
        log = dict(regions=[], trials=0, accepted=0, reason="preserve_multi_surface")
        if r["mode"] == "existing":
            out, labels, route, log = choose(
                safe, m, old, labels, baseline / "candidate", d, synthetic, keep
            )
        log["route_key"] = {
            0: "unresolved or outside",
            1: "v2.1",
            2: "designed transition",
            3: "designed star",
            4: "rotation",
            5: "APF",
            6: "combined",
            7: "hybrid",
            8: "completed (may include design)",
            9: "reflection",
            10: "verified rotation",
            11: "v2.1 local boundary adjustment",
        }
        write_image(d / "route.png", route)
        selected = "regional" if log["accepted"] else "v2.1"
        reason = log["reason"]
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
        dump(d / "regions.json", log)
        files = {str(f.relative_to(d)): sha(f) for f in d.rglob("*") if f.is_file()}
        report = dict(
            version="2.3",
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
            trials=log["trials"],
            accepted_regions=log["accepted"],
            region_count=len(log["regions"]),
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
            source_key="See route.png and regions.json. In restored_source.png, unchanged areas inherit v2.1 and new values equal 200 + route."
        )
        dump(d / "report.json", report)
        d.rename(dest)
    return report


def restore(image, mask, dest, physical=None, synthetic=False, keep=False):
    require(not dest.exists(), "Choose a new destination")
    (ROOT / "results").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=ROOT / "results") as tmp:
        z = Path(tmp) / "baseline"
        r = prev.restore(image, mask, z, physical, synthetic, True)
        if "restored_sha256" not in r:
            return dict(r, version="2.3")
        result = publish(
            image, mask, z, dest, physical=physical, synthetic=synthetic, keep=keep
        )
        if keep:
            shutil.move(str(z), str(dest / "baseline_210"))
        return result
