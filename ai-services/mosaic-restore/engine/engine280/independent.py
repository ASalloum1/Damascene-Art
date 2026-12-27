"""Use the single-lid selector and the wall restorer on two disjoint masks."""

from pathlib import Path
import tempfile, shutil
import cv2 as cv
import numpy as np
from engine250 import pipeline as lid_engine
from engine270 import pipeline as previous
from engine270.geometry import detect, require
from engine270.panels import panel_transfer
from engine200.assisted import propose, dump
from engine210.pipeline import inputs, sha, verify, write_image
from inlay.limit import assess


def partition(plans, owner, mask):
    require([p["id"] for p in plans] == ["lid", "front"], "Unexpected surface order")
    lid, front = (p["loss"] for p in plans)
    require(
        not (lid & front).any() and np.array_equal(lid | front, mask),
        "Surface masks must partition the loss",
    )
    for number, region in enumerate((lid, front), 1):
        require(
            region.any() and np.all(owner[region] == number),
            "Ambiguous surface assignment",
        )
    return lid, front


def independent_lid(safe, mask, lid, front, gate, work, keep):
    # Re-detect on the same damaged photograph. Never supply the clean front,
    # an already restored front, or a reference from another job.
    require((safe[mask] == 127).all(), "Hidden RGB must not enter the lid branch")
    bounds, face = assess(safe, lid, synthetic=True)
    if bounds["status"] != "eligible" or face is None or bounds.get("side_count") != 8:
        return None
    cover = np.zeros_like(mask, "uint8")
    cv.fillConvexPoly(cover, np.rint(face["corners"]).astype("int32"), 1)
    if (cv.dilate(cover, np.ones((9, 9), "uint8"))[front] > 0).any():
        return None
    require(
        0 <= gate["area"]["upper"] <= 0.40 and 0 <= bounds["upper"] <= 0.40,
        "Unsafe area",
    )
    image = work / "hidden.png"
    lid_path = work / "lid.png"
    target = work / "lid_candidate"
    write_image(image, safe)
    write_image(lid_path, np.uint8(lid) * 255)
    report = lid_engine.restore(image, lid_path, target, synthetic=True, keep=keep)
    if not report.get("restored_sha256") or not report.get("coverage"):
        return None
    require(
        report["area"] == bounds
        and report["quality"]["status"] == "pass"
        and not report["manual_calibration"]
        and report["image_sha256"] == sha(image)
        and report["mask_sha256"] == sha(lid_path)
        and report["restored_sha256"] == sha(target / "restored.png")
        and report["artifacts"]["restored_source.png"]
        == sha(target / "restored_source.png"),
        "Unverified lid candidate",
    )
    pred = cv.imread(str(target / "restored.png"))
    labels = cv.imread(str(target / "restored_source.png"), -1)
    verify(safe, lid, pred)
    require(
        not labels[~lid].any() and np.array_equal(pred[labels == 0], safe[labels == 0]),
        "Invalid lid support",
    )
    return pred, labels, report


def independent_front(safe, mask, owner, plan, geometry):
    # The wall branch has no access to the lid candidate. Use v2.7's
    # registered panel and retain its mirror fallback where necessary.
    out = safe.copy()
    labels = np.zeros_like(owner, "uint16")
    log = panel_transfer(safe, mask, owner, geometry, out, labels)
    for tag, zone, route in plan["routes"]:
        if (labels[zone] > 0).all():
            continue
        image, valid, details = propose(
            safe, mask, plan, tag, zone, route["primary"], None
        )
        keep = valid & zone & (labels == 0)
        out[keep] = image[keep]
        labels[keep] = 6
        log.setdefault("mirror", []).append(details)
    eligible = (labels >= 600) & (
        cv.distanceTransform(plan["loss"].astype("uint8"), 2, 3) > 2
    )
    out[eligible] = cv.addWeighted(
        out, 1.35, cv.GaussianBlur(out, (7, 7), 1), -0.35, 0
    )[eligible]
    return out, labels, log


def merge(safe, parts):
    result = safe.copy()
    ids = np.zeros(safe.shape[:2], np.uint16)
    visited = np.zeros_like(ids, bool)
    for zone, values, labels in parts:
        require(
            not (visited & zone).any() and not labels[~zone].any(),
            "Cross-surface write",
        )
        require(
            np.array_equal(values[labels == 0], safe[labels == 0]), "Unsupported edit"
        )
        result[zone] = values[zone]
        ids[zone] = labels[zone]
        visited |= zone
    return result, ids


def run(image, mask, dest, gate, keep):
    require(not dest.exists(), "Choose a new destination")
    require(
        gate["synthetic"]
        and gate["status"] == "eligible"
        and gate["quality"]["status"] == "pass"
        and gate["area"]["status"] == "eligible"
        and 0 <= gate["area"]["upper"] <= 0.4,
        "Unsafe full scene",
    )
    hashes = sha(image), sha(mask)
    original, m, safe = inputs(image, mask)
    cv.setNumThreads(2)
    cv.setRNGSeed(0)
    plans, owner, area, sides, log = detect(safe, m)
    lid, front = partition(plans, owner, m)
    require(
        area == gate["area"]
        and gate["assignment"] == {p["id"]: int(p["loss"].sum()) for p in plans},
        "Scene changed during detection",
    )
    geo = dict(
        log=log,
        area=area,
        quality=gate["quality"],
        sides=sides,
        faces=[{k: p[k] for k in ("face", "sym", "estimated_fraction")} for p in plans],
    )
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        work = Path(tmp)
        candidate = independent_lid(safe, m, lid, front, gate, work, keep)
        if candidate is None:
            # Preserve the previous guarded dual path if the independent
            # lid has no reliable surface or does not yield any pixels.
            return previous.restore(image, mask, dest, synthetic=True, keep=keep)
        top, top_ids, record = candidate
        wall, wall_ids, panel = independent_front(safe, m, owner, plans[1], geo)
        out, ids = merge(safe, [(lid, top, top_ids), (front, wall, wall_ids)])
        complete = ids > 0
        require(
            np.array_equal(out[lid], top[lid])
            and np.array_equal(out[front], wall[front]),
            "Composition changed a surface",
        )
        dst = work / "publish"
        dst.mkdir()
        view = safe.copy()
        for p, col in zip(plans, [(90, 230, 245), (255, 209, 15)]):
            cv.polylines(view, [np.int32(p["face"]["corners"])], True, col, 4, 16)
        for name, value in [
            ("restored", out),
            ("restored_source", ids),
            ("surface", owner),
            ("detection", view),
            ("unresolved_final", np.uint8(m & ~complete) * 255),
        ]:
            write_image(dst / (name + ".png"), value)
        saved = cv.imread(str(dst / "restored.png"))
        verify(original, m, saved)
        require(
            np.array_equal(out, saved) and hashes == (sha(image), sha(mask)),
            "File integrity error",
        )
        dump(dst / "geometry.json", geo)
        dump(dst / "lid_report.json", record)
        if keep:
            shutil.move(str(work / "lid_candidate"), str(dst / "lid_candidate"))
        status = "complete" if complete[m].all() else "partial"
        report = dict(
            gate,
            status=status,
            image_sha256=hashes[0],
            mask_sha256=hashes[1],
            restored_sha256=sha(dst / "restored.png"),
            outside_changed=0,
            selected="independent_surfaces",
            reason="single_lid_selector_and_registered_wall",
            trials=record["trials"],
            panel=panel,
            coverage=float(complete[m].mean()),
            unresolved_pixels=int((m & ~complete).sum()),
            lid_selected=record["selected"],
            requires_visual_review=True,
            surface_coverage={
                p["id"]: float(complete[p["loss"]].mean()) for p in plans
            },
            source_key="Surface 1 uses lid_report.json. Surface 2 uses 6 mirror, 600/601 panel, 602 wood row.",
        )
        dump(dst / "report.json", report)
        dst.rename(dest)
        return report
