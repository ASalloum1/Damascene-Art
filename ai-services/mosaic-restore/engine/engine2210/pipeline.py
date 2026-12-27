"""One-surface painted losses: keep valid work even if another region is incomplete."""

import tempfile, shutil
from pathlib import Path
import cv2 as cv
import numpy as np
from engine2200 import pipeline as previous
from engine2110 import pipeline as edges
from engine2100.pipeline import (
    inputs,
    verify,
    sha,
    dump,
    require,
    eligible,
    write_image,
)
from engine2170.evidence import reproduce
from inlay.limit import assess
from .local import fringe, complete

VERSION = "2.21-rc"


def tag(report):
    return dict(report, version=VERSION, delegate=report["version"])


def check(image, mask, physical=None, synthetic=False, painted=False):
    return tag(previous.check(image, mask, physical, synthetic, painted))


def allowed(gate):
    return (
        gate.get("status") == "eligible"
        and gate.get("synthetic") is True
        and gate.get("mode") == "existing"
        and gate["quality"]["status"] == "pass"
        and gate["area"].get("basis") == "synthetic_only_one_surface"
        and gate["area"].get("other_loss_assumed_zero") is True
        and eligible(gate["area"])
    )


def repair(image, mask, work, stage, plan, before, keep):
    gate, a, m, r, s, _ = plan
    base = work / "base"
    old = edges.previous.restore(image, mask, base, None, True, keep)
    if "restored_sha256" not in old:
        return tag(old)
    require(
        eligible(old["area"])
        and old["quality"]["status"] == "pass"
        and old["manual_calibration"] is False
        and old["outside_changed"] == 0
        and old["restored_sha256"] == sha(base / "restored.png")
        and (old["image_sha256"], old["mask_sha256"]) == before,
        "Unverified baseline",
    )
    pred = cv.imread(str(base / "restored.png"))
    ids = cv.imread(str(base / "restored_source.png"), -1).astype("uint16")
    verify(a, m, pred)
    require(
        ids.shape == m.shape
        and not ids[~m].any()
        and int((m & (ids == 0)).sum()) == old["unresolved_pixels"],
        "Invalid source map",
    )
    log = dict(
        core_pixels=int(m.sum()),
        core_unresolved=int((m & (ids == 0)).sum()),
        core_coverage=float(np.mean(ids[m] > 0)),
        extra_fringe=0,
    )
    q = None
    effective = stage / "effective_mask.png"
    if log["core_unresolved"] and gate["area"].get("side_count") == 4:
        try:
            face = reproduce(image, effective, a, r, gate["area"])
            q = np.float32(face["corners"])
            grown = fringe(a, m, r)
            if np.any(grown != r):
                candidate, plane = assess(a, grown, synthetic=True)
                # Same surface and a new conservative area check before accepting
                # any extra boundary pixel. Never weaken the original gate.
                if (
                    plane
                    and plane.get("side_count") == 4
                    and eligible(candidate)
                    and np.allclose(q, plane["corners"], atol=1.5)
                    and candidate["upper"] >= gate["area"]["upper"]
                ):
                    log["extra_fringe"] = int((grown & ~r).sum())
                    gate["area"] = candidate
                    r = grown
                    s[r] = 127
                    q = np.float32(plane["corners"])
                    write_image(effective, np.uint8(r) * 255)
        except (ValueError, cv.error, np.linalg.LinAlgError) as err:
            log["geometry_error"] = str(err)
            q = None
    require(
        allowed(gate) and np.array_equal(cv.imread(str(effective), 0) > 0, r),
        "Invalid effective mask or eligibility",
    )
    out, src = complete(s, m, r, q, pred, ids, log)
    missing = r & (src == 0)
    done = src > 0
    require(
        not (done & ~r).any()
        and not ((ids > 0) & ~done).any()
        and np.all(out[missing] == 127),
        "Invalid coverage",
    )
    verify(a, r, out)
    if not done.any():
        return tag(
            dict(gate, status="needs_review", reason="No supported fill", boundary=log)
        )
    for k, v in [
        ("restored", out),
        ("restored_source", src),
        ("unresolved_final", np.uint8(missing) * 255),
        ("recovered_edge", np.uint8(r & ~m) * 255),
    ]:
        path = stage / (k + ".png")
        write_image(path, v)
        require(np.array_equal(cv.imread(str(path), -1), v), "Write mismatch")
    for name in ("selection.json", "geometry.json", "detection.png", "surface.png"):
        if (base / name).is_file():
            shutil.copyfile(base / name, stage / name)
    shutil.copyfile(base / "report.json", stage / "baseline_report.json")
    if keep:
        base.rename(stage / "baseline")
    require(before == (sha(image), sha(mask)), "Input changed")
    report = tag(
        dict(
            gate,
            status="partial" if missing.any() else "complete",
            reason=(
                "bounded_gap_recovery"
                if log["core_unresolved"]
                else old.get("reason", "retained")
            ),
            selected=old.get("selected", old["mode"]),
            boundary=log,
            manual_calibration=False,
            effective_pixels=int(r.sum()),
            image_sha256=before[0],
            mask_sha256=before[1],
            effective_mask_sha256=sha(effective),
            restored_sha256=sha(stage / "restored.png"),
            baseline_sha256=old["restored_sha256"],
            outside_changed=0,
            coverage=float(done[r].mean()),
            changed_outside_initial=int(np.any(out[~m] != a[~m], axis=1).sum()),
            unresolved_pixels=int(missing.sum()),
            requires_visual_review=True,
            aesthetic_only=old.get("aesthetic_only", old.get("aesthetic_center")),
            source_key="1110 edge, 1501-1507 same-plane symmetry, 1901 patch, 1904 quilt. See baseline_report.json for other codes.",
        )
    )
    dump(stage / "report.json", report)
    return report


def restore(
    image, mask, dest, physical=None, synthetic=False, keep=False, painted=False
):
    dest = Path(dest)
    require(not dest.exists(), "Choose a new destination")
    dest.parent.mkdir(parents=True, exist_ok=True)
    before = sha(image), sha(mask)
    if synthetic and physical is None and painted:
        a, m, _ = inputs(image, mask)
        if (edges.recover(a, m)[0] & ~m).any():
            with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
                work = Path(tmp)
                stage = work / "result"
                stage.mkdir()
                plan = edges.prepare(image, mask, None, True, True, stage)
                if allowed(plan[0]) and plan[-1] is None:
                    report = repair(image, mask, work, stage, plan, before, keep)
                    if "restored_sha256" in report:
                        stage.rename(dest)
                    return report
    report = tag(
        previous.restore(image, mask, dest, physical, synthetic, keep, painted)
    )
    if "restored_sha256" in report:
        require(
            before == (sha(image), sha(mask))
            and eligible(report["area"])
            and sha(dest / "restored.png") == report["restored_sha256"],
            "Unverified result",
        )
        dump(dest / "report.json", report)
    return report
