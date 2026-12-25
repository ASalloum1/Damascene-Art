"""Run unchanged 1.41 with internal alternatives, then apply geometric arbitration."""

from pathlib import Path
import tempfile, shutil, json
import numpy as np, cv2 as cv
from engine141 import gate as previous
from engine136.core import ROOT, sha, load, verify, write_image
from .selector import choose


def check(*args, **kwargs):
    return dict(previous.check(*args, **kwargs), version="1.42")


def publish(path, image, mask_file, dest):
    image, mask_file = Path(image), Path(mask_file)
    r = json.loads((path / "report.json").read_text())
    if (
        r["version"] != "1.41"
        or r["area"]["status"] != "eligible"
        or r["area"]["upper"] > 0.4
    ):
        raise ValueError("Unverified area or version")
    if (
        sha(image) != r["image_sha256"]
        or sha(mask_file) != r["mask_sha256"]
        or not all(sha(path / n) == h for n, h in r["artifacts"].items())
    ):
        raise ValueError("Input or baseline changed")
    photo = load(image.parent, image.name)
    m = load(mask_file.parent, mask_file.name, True)
    out, src, route, logs = choose(photo, m, path, r)
    verify(photo, m, out)
    done = route > 0
    before = cv.imread(str(path / "route.png"), -1) > 0
    if np.any((before & ~done) | (done & ~m)) or not np.array_equal(done, src > 0):
        raise ValueError("Provenance or coverage violation")
    obs = photo.copy()
    obs[m] = 127
    if not np.array_equal(obs[~done], out[~done]):
        raise ValueError("Masked placeholder mismatch")
    changed = route == 142
    if not np.array_equal(out[~changed], load(path, "restored.png")[~changed]):
        raise ValueError("Unlogged edit")
    if sha(image) != r["image_sha256"] or sha(mask_file) != r["mask_sha256"]:
        raise ValueError("Inputs changed")
    dest.mkdir()
    products = dict(
        restored=out,
        restored_source=src,
        route=route,
        unresolved_final=np.uint8(m & ~done) * 255,
        revised=np.uint8(changed) * 255,
    )
    if "surface.png" in r["artifacts"]:
        products["surface"] = cv.imread(str(path / "surface.png"), -1)
    artifacts = {}
    for name, value in products.items():
        p = dest / (name + ".png")
        write_image(p, value)
        if not np.array_equal(cv.imread(str(p), -1), value):
            raise ValueError("Output mismatch")
        artifacts[p.name] = sha(p)
    status = (
        "complete"
        if done.sum() == m.sum()
        else ("partial" if done.any() else "needs_review")
    )
    r.update(
        version="1.42",
        engine="1.42",
        prior141_status=r["status"],
        prior141_coverage=r["coverage"],
        prior141_sha256=r["restored_sha256"],
        status=status,
        coverage=float(done.sum() / m.sum()),
        unresolved_pixels=int((m & ~done).sum()),
        geometry142=logs,
        changed142=int(changed.sum()),
        outside_changed=0,
        artifacts=artifacts,
        restored_sha256=artifacts["restored.png"],
        requires_visual_review=True,
    )
    r["source_key"] = (
        r.get("source_key", "")
        + " 142: 50 stage, 51 transform, 52 registered baseline, 53 registered alternative, 54 minimum-cut, 55 repeated diamond. Consult geometry142 for the selected method. revised.png marks this pass only."
    )
    (dest / "report.json").write_text(json.dumps(r, indent=2, allow_nan=False))
    return r


def restore(
    image, mask_file, *, physical=None, synthetic=False, synthetic_box=False, keep=False
):
    path, r = previous.restore(
        image,
        mask_file,
        physical=physical,
        synthetic=synthetic,
        synthetic_box=synthetic_box,
        keep=True,
    )
    if path is None:
        return None, dict(r, version="1.42")
    with tempfile.TemporaryDirectory(dir=ROOT / "results") as temp:
        tmp = Path(temp)
        d = tmp / "final"
        work = path.rename(tmp / "stages")
        row = publish(work, image, mask_file, d)
        if keep:
            work.rename(d / "baseline_1_41")
        return d.rename(ROOT / "results" / ("v142-" + tmp.name)), row
