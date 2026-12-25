"""Screen the additions of 1.43, preserving every earlier pixel."""

import json, tempfile
from pathlib import Path
import cv2 as cv, numpy as np
from engine143 import gate as previous
from engine136.core import ROOT, sha, load, verify, write_image
from .local_audit144 import audit


def check(*args, **kwargs):
    return dict(previous.check(*args, **kwargs), version="1.44")


def publish(path, image, mask_file, dest):
    r = json.loads((path / "report.json").read_text())
    if (
        r.get("version") != "1.43"
        or r["area"]["status"] != "eligible"
        or not 0 <= r["area"]["upper"] <= 0.4
        or r["quality"]["status"] != "pass"
    ):
        raise ValueError("Unverified area, quality or version")
    if (
        sha(image) != r["image_sha256"]
        or sha(mask_file) != r["mask_sha256"]
        or not all(sha(path / n) == v for n, v in r["artifacts"].items())
    ):
        raise ValueError("Baseline mismatch")
    a = load(image.parent, image.name)
    m = load(mask_file.parent, mask_file.name, True)
    old = load(path, "restored.png")
    src = cv.imread(str(path / "restored_source.png"), -1)
    route = cv.imread(str(path / "route.png"), -1)
    cv.setNumThreads(2)
    cv.setRNGSeed(0)
    out, ids, t, log = audit(m, old, src, route, r)
    verify(a, m, out)
    changed = (route == 143) & (t == 0)
    done = t > 0
    if (
        (changed & (~m | (route != 143))).any()
        or (done & ~m).any()
        or not np.array_equal(done, ids > 0)
        or not np.array_equal(out[~changed], old[~changed])
        or not np.array_equal(t[~changed], route[~changed])
        or not np.array_equal(ids[~changed], src[~changed])
    ):
        raise ValueError("Invalid edit or provenance")
    if not (out[m & ~done] == 127).all():
        raise ValueError("Invalid placeholder")
    if sha(image) != r["image_sha256"] or sha(mask_file) != r["mask_sha256"]:
        raise ValueError("Input changed")
    dest.mkdir()
    products = dict(
        restored=out,
        restored_source=ids,
        route=t,
        unresolved_final=np.uint8(m & ~done) * 255,
        revised=np.uint8(changed) * 255,
        accepted_local=np.uint8(t == 143) * 255,
    )
    if "surface.png" in r["artifacts"]:
        products["surface"] = cv.imread(str(path / "surface.png"), -1)
    files = {}
    for n, b in products.items():
        p = dest / (n + ".png")
        write_image(p, b)
        if not np.array_equal(b, cv.imread(str(p), -1)):
            raise ValueError("Write mismatch")
        files[p.name] = sha(p)
    status = (
        "complete"
        if done.sum() == m.sum()
        else "partial" if done.any() else "needs_review"
    )
    r.update(
        version="1.44",
        engine="1.44",
        prior143_status=r["status"],
        prior143_coverage=r["coverage"],
        prior143_sha256=r["restored_sha256"],
        status=status,
        coverage=float(done.sum() / m.sum()),
        unresolved_pixels=int((m & ~done).sum()),
        audit144=log,
        retained144=int((t == 143).sum()),
        withheld144=int(changed.sum()),
        outside_changed=0,
        artifacts=files,
        restored_sha256=files["restored.png"],
        requires_visual_review=True,
    )
    r["source_key"] = (
        r["source_key"].split("Only additional pixels")[0]
        + " v1.44 revised.png = withheld transfers. accepted_local.png = retained route 143. local143 and added143 describe proposals before the audit."
    )
    (dest / "report.json").write_text(json.dumps(r, allow_nan=False, indent=2))
    return r


def restore(
    image, mask_file, *, physical=None, synthetic=False, synthetic_box=False, keep=False
):
    image = Path(image).resolve()
    mask_file = Path(mask_file).resolve()
    p, r = previous.restore(
        image,
        mask_file,
        physical=physical,
        synthetic=synthetic,
        synthetic_box=synthetic_box,
        keep=keep,
    )
    if p is None:
        return None, dict(r, version="1.44")
    with tempfile.TemporaryDirectory(dir=ROOT / "results") as name:
        tmp = Path(name)
        dest = tmp / "final"
        work = p.rename(tmp / "stages")
        row = publish(work, image, mask_file, dest)
        if keep:
            work.rename(dest / "baseline_1_43")
        return dest.rename(ROOT / "results" / ("v144-" + tmp.name)), row
