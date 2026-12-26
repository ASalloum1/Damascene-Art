from . import CONFIG
from .align import warp_inside
from .fuse import blend
from .seam import repair
import cv2 as cv, numpy as np


def process(a, m, b, s, c, ids, r, variants=None):
    if (
        m.dtype != np.bool_
        or a.dtype != np.uint8
        or a.ndim != 3
        or a.shape[2] != 3
        or m.shape != a.shape[:2]
        or not m.any()
        or b.shape != a.shape
        or c.shape != a.shape
        or s.shape != m.shape
        or ids.shape != m.shape
        or r["version"] != "1.20"
        or s[~m].any()
        or not np.array_equal(a[~m], b[~m])
        or not np.array_equal(b[ids == 0], c[ids == 0])
        or ((ids > 0) & (s != 26)).any()
        or not np.all(b[m & (s == 0)] == 127)
    ):
        raise ValueError("invalid mask or baseline")
    info = r["diagnostics"]
    area = m & (s == 26)
    z = b.copy()
    weight = np.zeros(m.shape, "f")
    seam = np.zeros(m.shape, bool)
    if (
        not ids.any()
        or info["decision"] != "accepted"
        or not CONFIG["minimum_pitch"] <= info["pitch"] <= CONFIG["maximum_pitch"]
    ):
        return z, weight, seam
    x, y, w, h = cv.boundingRect(np.uint8(area))
    pad = 32
    x0 = max(0, x - pad)
    y0 = max(0, y - pad)
    sl = np.s_[y0 : y + h + pad, x0 : x + w + pad]
    grid = np.dstack(np.indices(area[sl].shape, dtype="f")[::-1]) + np.float32([x0, y0])
    depth = cv.distanceTransform(np.uint8(m[sl]), cv.DIST_L2, 5)
    mixed, weight[sl] = blend(b[sl], c[sl], ids[sl], grid, info, depth)
    aligned, flow = warp_inside(mixed, m[sl], area[sl], depth, info["pitch"])
    if variants is not None:
        variants["blend_only"] = b.copy()
        variants["blend_only"][sl] = mixed
        variants["no_shift"] = b.copy()
        variants["no_shift"][sl] = repair(mixed, m[sl], area[sl], depth, info["pitch"])
    z[sl] = repair(aligned, m[sl], area[sl], depth, info["pitch"])
    seam[sl] = np.any(z[sl] != mixed, axis=2)
    return z, weight, seam


def export(a, m, base, prior, dest, write, r, diagnostic=False):
    get = lambda d, n: cv.imread(str(d / (n + ".png")), -1)
    b = get(prior, "restored")
    s = get(prior, "restored_source")
    c = get(base, "restored")
    ids = get(base, "crossing_id")
    variants = {} if diagnostic else None
    z, w, seam = process(a, m, b, s, c, ids, r, variants)
    changed = np.any(z != b, axis=2)
    if (
        (changed & ((s != 26) | ~m)).any()
        or (w[ids == 0] > 0).any()
        or not np.array_equal(a[~m], z[~m])
    ):
        raise RuntimeError("invalid revision")
    labels = s.copy()
    labels[changed] = 28
    dest.mkdir(exist_ok=False)
    for tag, img in [
        ("restored", z),
        ("restored_source", labels),
        ("topology_weight", np.uint16(np.rint(w * 65535))),
        ("boundary_correction", np.uint8(seam) * 255),
        ("revised", np.uint8(changed) * 255),
        ("unresolved_final", np.uint8(m & (labels == 0)) * 255),
    ]:
        write(dest / (tag + ".png"), img)
    for name, value in (variants or {}).items():
        write(dest / (name + ".png"), value)
    meta = dict(
        decision="adaptive" if changed.any() else "preserved",
        mean_topology_weight=float(w[ids > 0].mean()) if ids.any() else 0.0,
        seam_pixels=int(seam.sum()),
        different_from_1_20=int(np.any(c != z, axis=2).sum()),
    )
    return dict(
        version=CONFIG["version"],
        mode=meta["decision"],
        status=r["status"],
        coverage=r["coverage"],
        outside_changed=0,
        whole_box_eligibility="unknown",
        source_legend={
            **r["source_legend"],
            "28": "Adaptive blend and inside-only seam correction",
        },
        diagnostics=meta,
        revised=int(changed.sum()),
        baseline_sha256=r["restored_sha256"],
        prior_sha256=r["baseline_sha256"],
    )
