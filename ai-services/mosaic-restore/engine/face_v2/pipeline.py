"""Rescue a rejected face, retaining the exact 1.8 acceptance rules downstream."""

import json, shutil
import cv2 as cv, numpy as np
from auto_face import polygon
from face_output import annotate
from auto_symmetry import analyze
from auto_rotation import restore
from auto_apf import train, finish as finish_apf
from auto_hybrid import finish_hybrid
from auto_center import finish_center
from multiscale.pipeline import finish
from center_v2.pipeline import finish_v2
from .detector import detect


def record(d, file, row):
    (d / file).write_text(json.dumps(row, indent=2, allow_nan=False))


def downstream(photo, mask, face, alt, work, write):
    mid = work / "baseline_1_7"
    d = mid / "baseline_1_6"
    d.mkdir(exist_ok=True, parents=True)
    attempts = []
    for f in (face, alt):
        if f is None:
            break
        sym = analyze(photo, mask, f)
        rotated, ids, r = restore(photo, mask, f, sym)
        attempts.append(
            dict(
                method=f["method"],
                order=sym.get("order"),
                pixels=int((ids > 0).sum()),
                reason=r.get("reason"),
            )
        )
        if ids.any() or alt is None:
            break
        if f is face:
            initial = (rotated, ids, r)
        elif not ids.any():
            rotated, ids, r = initial
    r.update(attempts=attempts)
    left = mask & (ids == 0)
    if (ids[~mask] > 0).any() or not np.array_equal(rotated[~mask], photo[~mask]):
        raise ValueError("Bad rotation")
    r.update(
        outside_changed=0,
        unresolved_pixels=int(left.sum()),
        rotated_pixels=int((ids > 0).sum()),
        coverage=float((ids > 0).sum() / mask.sum()),
    )
    if ids.any():
        r["status"] = "partial" if left.any() else "rotated"
    for name, img in [
        ("rotation", rotated),
        ("donor_id", ids),
        ("unresolved", np.uint8(left) * 255),
    ]:
        write(d / (name + ".png"), img)
    record(d, "rotation.json", r)
    t = train(photo, mask, r, d, write)
    record(d, "training.json", t)
    a = finish_apf(photo, mask, r, t, d, write)
    record(d, "apf_report.json", a)
    b = finish_hybrid(photo, mask, d, d, write)
    record(d, "hybrid_report.json", b)
    c = finish_center(photo, mask, d, d, d, write)
    record(d, "report.json", c)
    s = finish(photo, mask, d, mid, write)
    record(mid, "report.json", s)
    result = finish_v2(photo, mask, mid, work, write)
    record(work, "report.json", result)
    return result, r


def visuals(photo, mask, f, d, write):
    shown = photo.copy()
    shown[mask] = 70
    write(d / "overlay.png", annotate(shown, f))
    if f["status"] != "detected":
        return np.zeros_like(mask)
    field = polygon(mask.shape, f["corners"])
    H = np.array(f["image_to_face"])
    w, h = f["rectified_size"]
    pad = int(np.ceil(0.045 * max(w, h)))
    A = np.array([[1.0, 0, pad], [0, 1.0, pad], [0, 0, 1.0]]) @ H
    sz = (int(w + 2 * pad), int(h + 2 * pad))
    plane = cv.warpPerspective(shown, A, sz)
    valid = cv.warpPerspective(np.float32(field & ~mask), A, sz) > 0.99999
    inside = cv.warpPerspective(np.uint8(field), A, sz, flags=cv.INTER_NEAREST) > 0
    plane[~valid] = 103
    plane[~inside] = 25
    write(d / "rectified.png", plane)
    write(d / "rectified_valid.png", np.uint8(valid) * 255)
    write(d / "face.png", np.uint8(field) * 255)
    f["preview_pad_px"] = pad
    return field


def extend(photo, mask, base, dest, write):
    old = json.loads((base / "report.json").read_text())
    oldface = json.loads((base / "baseline_1_7/baseline_1_6/rotation.json").read_text())["face"]
    if old["version"] != "1.8":
        raise ValueError("Expected v1.8")
    dest.mkdir(exist_ok=True, parents=True)
    f, alt = detect(photo, mask, oldface)
    rescued = oldface["status"] != "detected" and f["status"] == "detected"
    field = visuals(photo, mask, f, dest, write)
    record(dest, "face.json", f)
    if rescued:
        if old["coverage"] != 0:
            raise ValueError("Do not replace an earlier repair")
        chosen = dest / "recovery"
        report, rotation = downstream(photo, mask, f, alt, chosen, write)
        attempts = rotation["attempts"]
    else:
        chosen = base
        report = old
        attempts = []
    image = cv.imread(str(chosen / "restored.png"))
    labels = cv.imread(str(chosen / "restored_source.png"), -1)
    if (
        labels.shape != mask.shape
        or not np.array_equal(image[~mask], photo[~mask])
        or (labels[~mask] > 0).any()
    ):
        raise ValueError("Outside mask changed")
    if ((labels > 0) & ~field).any():
        raise ValueError("Repair outside detected face")
    left = mask & (labels == 0)
    if not np.all(image[left] == 127):
        raise ValueError("Exposed unknown pixels")
    for name in ["restored.png", "restored_source.png", "unresolved_final.png"]:
        shutil.copyfile(chosen / name, dest / name)
    write(dest / "outside_face.png", np.uint8(mask & ~field) * 255)
    info = dict(
        version="1.9",
        prior_face=oldface["status"],
        face=f["status"],
        new_plane=rescued,
        method=f.get("method", "frozen_1.8"),
        attempts=attempts,
        mask_pixels=int(mask.sum()),
        inside_pixels=int((mask & field).sum()) if field.any() else None,
        outside_face_pixels=int((mask & ~field).sum()) if field.any() else None,
        covered_pixels=int((labels > 0).sum()),
        coverage=float((labels > 0).sum() / mask.sum()),
        coverage_inside=(
            float((labels > 0).sum() / max(1, (mask & field).sum())) if field.any() else None
        ),
        status=report["status"],
        source_legend=report["source_legend"],
        outside_changed=0,
        whole_box_eligibility="unknown",
        unresolved_pixels=int(left.sum()),
    )
    return info
