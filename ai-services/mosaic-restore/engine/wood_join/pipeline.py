"""1.23. Refine verified inlay transfers only. Preserve unfilled and healthy pixels."""

from .register import cfg, register, erode
from .tone import adjust
from adaptive.seam import repair
import json
import cv2 as cv, numpy as np


def read(p):
    return json.loads(p.read_text())


def geometry(base, report, labels, legacy):
    if (labels == 29).any():
        return report["geometry"], 29
    if (labels == 20).any():
        d = legacy if legacy is not None else base / "baseline_1_21"
        for v in range(20, 12, -1):
            d = d / f"baseline_1_{v}"
        z = read(d / "report.json")
        if any(z[n] != report[n] for n in ("image_sha256", "mask_sha256")):
            raise ValueError("frame mismatch")
        frame = read(d / "frame.json")
        if frame.get("status") == "detected" and "control_points" in frame:
            return frame, 20
    return None, 0


def finish(photo, mask, base, dest, write, legacy=None):
    if mask.dtype != np.bool_ or photo.shape[:2] != mask.shape or not mask.any():
        raise ValueError("invalid mask")
    prev = read(base / "report.json")
    old = cv.imread(str(base / "restored.png"))
    labels = cv.imread(str(base / "restored_source.png"), -1)
    left = cv.imread(str(base / "unresolved_final.png"), 0) > 0
    if (
        prev["version"] != "1.22"
        or labels.shape != mask.shape
        or not np.array_equal(old[~mask], photo[~mask])
        or labels[~mask].any()
        or not np.array_equal(left, mask & (labels == 0))
    ):
        raise ValueError("baseline mismatch")
    obs = photo.copy()
    obs[mask] = 127
    geo, code = geometry(base, prev, labels, legacy)
    out = old.copy()
    aligned = old.copy()
    tinted = old.copy()
    report = dict(
        version=cfg["version"],
        status=prev["status"],
        mode="preserved",
        coverage=prev["coverage"],
        unresolved_pixels=int(left.sum()),
        baseline_sha256=prev["restored_sha256"],
        whole_box_eligibility="unknown",
        source_legend={
            **prev["source_legend"],
            "30": "Same-face wood transfer with local alignment and tone correction",
        },
        source_code=code,
        decision="no_supported_map",
    )
    if geo and (labels == code).sum() >= cfg["min_pixels"]:
        result, info = register(obs, mask, labels == code, geo)
        report.update(registration=info, decision="insufficient_alignment")
        if result is not None and info["aligned"]:
            roi, donor, safe, known, dist, mag = result
            src = labels[roi]
            area = (src == code) & safe
            # Only bridge small APF fragments that share a connected mask with the validated transfer.
            if code == 29:
                n, cc = cv.connectedComponents(np.uint8(mask[roi]))
                for j in range(1, n):
                    piece = cc == j
                    part = piece & (src == 2)
                    if (
                        part.any()
                        and (area & piece).sum() > 0.5 * piece.sum()
                        and safe[part].mean() > 0.95
                    ):
                        area |= part & safe
            if area.sum() >= cfg["min_pixels"]:
                aligned[roi][area] = donor[area]
                tone, light = adjust(obs[roi], donor, known, safe, dist, mag, area)
                tinted[roi][area] = tone[area]
                # Solve a narrow screened correction only along a visible mask boundary.
                depth = cv.distanceTransform(np.uint8(mask[roi]), cv.DIST_L2, 5)
                out[roi] = repair(tinted[roi], mask[roi], area, depth, 22 * mag)
                report.update(
                    mode="wood_join",
                    decision="aligned",
                    color=light,
                    bridged_apf=int((area & (src == 2)).sum()),
                )
                if light["accepted"]:
                    report["decision"] = "aligned_and_toned"
    changed = np.any(out != old, 2)
    if (changed & (~mask | left)).any() or not np.array_equal(out[~mask], photo[~mask]):
        raise RuntimeError("invalid composition")
    new = labels.copy()
    new[changed] = 30
    report.update(changed_pixels=int(changed.sum()), outside_changed=0)
    dest.mkdir(parents=True, exist_ok=False)
    if changed.any():
        write(dest / "aligned.png", aligned)
        write(dest / "tinted.png", tinted)
    for n, p in [
        ("restored", out),
        ("restored_source", new),
        ("unresolved_final", np.uint8(left) * 255),
        ("revised", np.uint8(changed) * 255),
    ]:
        write(dest / (n + ".png"), p)
    return report
