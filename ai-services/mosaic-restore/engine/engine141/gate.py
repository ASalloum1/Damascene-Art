"""Preserve existing decisions. Rescue only cases where a single plane is unconfirmed."""

import tempfile, json
from pathlib import Path
import cv2 as cv, numpy as np
from engine138 import gate as old
from engine136.core import ROOT, sha, load, verify, write_image
from engine139.gate import assess as previous
from engine139.context import forced_plane
from engine140.transfer import transfer
from .publish import audit
from .short import split
from .recover import wide, Plane


def assess(image, mask_file, *, physical=None, synthetic=False, synthetic_box=False):
    r, labels = previous(
        image,
        mask_file,
        physical=physical,
        synthetic=synthetic,
        synthetic_box=synthetic_box,
    )
    r = dict(r, version="1.41")
    real = physical is not None and r["status"] == "eligible"
    uncertain = (
        synthetic_box
        and r["status"] == "unknown"
        and r["area"].get("reason") == "cannot_confirm_single_surface"
    )
    if r["mode"] != "existing" or not (real or uncertain):
        return r, labels
    photo = load(image.parent, image.name)
    mask = load(mask_file.parent, mask_file.name, True)
    g = split(photo, mask)
    if g is None or not np.any(g[0] > 1) or g[2]["upper"] > 0.4:
        return r, labels
    labels, faces, estimate = g
    r.update(
        mode="separate",
        short_rails=True,
        faces=faces,
        assigned_pixels=int((labels > 0).sum()),
    )
    if uncertain:
        r.update(
            area=estimate,
            status=estimate["status"],
            message_ar=old.MESSAGES[estimate["status"]],
        )
    return r, labels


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
            return None, dict(r, version="1.41")
        if hashes != (r["image_sha256"], r["mask_sha256"]):
            raise ValueError("Changed inputs")
        r.update(version="1.41", mode=mode, area=gate["area"])
        if labels is not None:
            r.update(faces=gate["faces"], assigned_pixels=gate["assigned_pixels"])
            write_image(path / "surface.png", labels)
            r["artifacts"]["surface.png"] = sha(path / "surface.png")
        audit(path, r, image, mask_file)
        if hashes != (sha(image), sha(mask_file)):
            raise ValueError("Changed inputs")
        temp = path / "report141.tmp"
        temp.write_text(json.dumps(r, indent=2, allow_nan=False))
        temp.replace(path / "report.json")
        return path.rename(path.with_name(path.name.replace("v138-", "v141-"))), r
    photo = load(image.parent, image.name)
    mask = load(mask_file.parent, mask_file.name, True)
    if not np.array_equal(labels > 0, mask):
        raise ValueError("Incomplete partition")
    result, code, log = transfer(photo, mask, labels, gate["faces"])
    if gate.get("short_rails"):
        for i, face in enumerate(gate["faces"][1:], 2):
            t = labels == i
            if not (t & (code == 0)).any():
                continue
            candidate = wide(Plane(photo, mask, face, flipx=i == 2, side=True), t)
            if candidate is None:
                continue
            value, ok, meta = candidate
            use = ok & (code[t] == 0)
            result[t] = np.where(use[:, None], value, result[t])
            code[t] = np.where(use, 14, code[t])
            log.append(dict(meta, used=int(use.sum()), face=i))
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
        engine="1.41",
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
        "route.png": np.where(
            code == 14, 141, np.where(code >= 10, 140, np.uint8(done) * 139)
        ).astype("uint8"),
        "restored_source.png": code,
        "unresolved_final.png": np.uint8(left) * 255,
        "revised.png": np.uint8(code >= 10) * 255,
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
        return d.rename(ROOT / "results" / ("v141-" + Path(tmp).name)), r
