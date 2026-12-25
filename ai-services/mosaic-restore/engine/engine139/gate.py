"""Preserve existing decisions. Rescue only cases where a single plane is unconfirmed."""

import tempfile, json
from pathlib import Path
import cv2 as cv, numpy as np
from engine138 import gate as old
from engine136.core import ROOT, sha, load, verify, write_image
from .planes import split
from .context import forced_plane
from .transfer import transfer


def assess(image, mask_file, *, physical=None, synthetic=False, synthetic_box=False):
    if sum([physical is not None, synthetic, synthetic_box]) > 1:
        raise ValueError("Conflicting area evidence")
    previous = old.check(
        image, mask_file, physical=physical, synthetic=synthetic or synthetic_box
    )
    report = dict(previous, version="1.39", mode="existing")
    if previous["status"] in ["outside_limit", "retake"] or (
        physical is not None and previous["status"] != "eligible"
    ):
        return report, None
    if not (synthetic or synthetic_box or physical is not None):
        return report, None
    # A supplied complete inventory is authoritative. Never replace it with a pixel estimate.
    if (
        physical is None
        and previous["area"].get("reason") != "cannot_confirm_single_surface"
    ):
        return report, None
    photo = load(image.parent, image.name)
    mask = load(mask_file.parent, mask_file.name, True)
    result = split(photo, mask)
    if result is None:
        return report, None
    labels, faces, estimate = result
    is_multi = any(f["mask_pixels"] for f in faces[1:])
    if physical is not None and not is_multi:
        probe = old.check(image, mask_file, synthetic=True)
        if probe["area"].get("reason") != "cannot_confirm_single_surface":
            return report, None
    report.update(
        mode="separate" if is_multi else "rim",
        faces=faces,
        assigned_pixels=int(np.count_nonzero(labels)),
    )
    if physical is None:
        if is_multi and synthetic:
            return (
                dict(
                    report,
                    status="unknown",
                    message_ar="القناع يعبر عدة أسطح. لا ينطبق افتراض التلف على وجه واحد.",
                ),
                None,
            )
        area = estimate
        if not is_multi:
            token = forced_plane.set(faces[0])
            try:
                from .context import initial
                from auto_face import _lid_session
                from inlay.pipeline import preflight

                state = _lid_session.set(initial(image, mask_file))
                try:
                    _, _, single, _ = preflight(image, mask_file, synthetic=True)
                finally:
                    _lid_session.reset(state)
            finally:
                forced_plane.reset(token)
            if single["status"] != "eligible" or single["upper"] > estimate["upper"]:
                area = single
        report.update(
            area=area, status=area["status"], message_ar=old.MESSAGES[area["status"]]
        )
    return report, labels


def check(image, mask_file, **opts):
    return assess(Path(image).resolve(), Path(mask_file).resolve(), **opts)[0]


def restore(
    image, mask_file, *, physical=None, synthetic=False, synthetic_box=False, keep=False
):
    image, mask_file = Path(image).resolve(), Path(mask_file).resolve()
    hashes = sha(image), sha(mask_file)
    gate, labels = assess(
        image,
        mask_file,
        physical=physical,
        synthetic=synthetic,
        synthetic_box=synthetic_box,
    )
    if gate["status"] != "eligible":
        return None, gate
    if gate["area"]["upper"] > 0.4 or hashes != (sha(image), sha(mask_file)):
        raise ValueError("Area or input not verified")
    mode = gate["mode"]
    if mode != "separate":
        token = forced_plane.set(gate["faces"][0] if mode == "rim" else None)
        try:
            path, r = old.restore(
                image,
                mask_file,
                physical=physical,
                synthetic=synthetic or synthetic_box,
                keep=keep,
            )
        finally:
            forced_plane.reset(token)
        if path is None:
            return None, dict(r, version="1.39")
        if hashes != (r["image_sha256"], r["mask_sha256"]):
            raise ValueError("Changed inputs")
        r.update(version="1.39", mode=mode, area=gate["area"])
        if labels is not None:
            r.update(faces=gate["faces"], assigned_pixels=gate["assigned_pixels"])
            write_image(path / "surface.png", labels)
            r["artifacts"]["surface.png"] = sha(path / "surface.png")
        temp = path / "report139.tmp"
        temp.write_text(json.dumps(r, indent=2, allow_nan=False))
        temp.replace(path / "report.json")
        return path.rename(path.with_name(path.name.replace("v138-", "v139-"))), r
    photo = load(image.parent, image.name)
    mask = load(mask_file.parent, mask_file.name, True)
    if not np.array_equal(labels > 0, mask):
        raise ValueError("Incomplete partition")
    result, code, log = transfer(photo, mask, labels, gate["faces"])
    done = code > 0
    left = mask & ~done
    verify(photo, mask, result)
    if np.any(done & ~mask) or hashes != (sha(image), sha(mask_file)):
        raise ValueError("Input or route mismatch")
    status = (
        "complete" if not left.any() else ("partial" if done.any() else "needs_review")
    )
    r = dict(
        gate,
        engine="1.39",
        status=status,
        coverage=float(done.sum() / mask.sum()),
        outside_changed=0,
        mask_pixels=int(mask.sum()),
        unresolved_pixels=int(left.sum()),
        whole_box_eligibility="eligible",
        image_sha256=hashes[0],
        mask_sha256=hashes[1],
        requires_visual_review=True,
        transfers=log,
        artifacts={},
    )
    r.pop("message_ar", None)
    products = {
        "restored.png": result,
        "surface.png": labels,
        "route.png": np.uint8(done) * 139,
        "restored_source.png": code,
        "unresolved_final.png": np.uint8(left) * 255,
        "revised.png": np.uint8(done) * 255,
    }
    (ROOT / "results").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=ROOT / "results") as tmp:
        d = Path(tmp) / "final"
        d.mkdir()
        for name, value in products.items():
            write_image(d / name, value)
            r["artifacts"][name] = sha(d / name)
        r["restored_sha256"] = r["artifacts"]["restored.png"]
        (d / "report.json").write_text(json.dumps(r, indent=2, allow_nan=False))
        return d.rename(ROOT / "results" / ("v139-" + Path(tmp).name)), r
