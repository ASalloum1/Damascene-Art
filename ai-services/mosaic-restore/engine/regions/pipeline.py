"""Region-aware restoration. Read only a masked input and its frozen 1.17 estimates."""

from pathlib import Path
import cv2 as cv, numpy as np, json
from .geometry import straight
from .strips import scan
from .repeat import anchors, ribbon, terminal
from .weave import weave
from .axis import mirrored

cfg = json.loads(Path(__file__).with_name("config.json").read_text())
LABELS = {
    22: "Same-strip repetition and matched rails",
    23: "Verified continuation of outer dashes",
    24: "Aligned half-turn inside panel",
    25: "Locally measured mirror inside panel",
}


def process(photo, mask, old, src, prior, field):
    if (
        photo.ndim != 3
        or photo.shape[2] != 3
        or photo.dtype != np.uint8
        or mask.dtype != np.bool_
        or photo.shape[:2] != mask.shape
        or not mask.any()
    ):
        raise ValueError("invalid photograph or mask")
    if (
        prior["version"] != "1.17"
        or old.shape != photo.shape
        or src.shape != mask.shape
        or field.shape != mask.shape
        or src[~mask].any()
        or not np.array_equal(old[~mask], photo[~mask])
        or not np.all(old[mask & (src == 0)] == 127)
    ):
        raise ValueError("invalid baseline")
    clean = photo.copy()
    clean[mask] = 127
    out = old.copy()
    labels = src.copy()
    donors = np.full((*mask.shape, 2), -1, "f")
    # Preserve established transfers. V1.17 proposals are refinable inside the hole.
    allowed = mask & ((src == 21) | (src == 0))
    meta = dict(
        strips=[],
        panels=[],
        trials=[],
        previous_coverage=prior["coverage"],
        whole_box_eligibility="unknown",
    )

    def paste(pos, pixels, xy, kind):
        ok = allowed[pos] & (labels[pos] < 22)
        if kind in (24, 25):
            ok &= field[pos]
        if kind == 24:
            ok &= src[pos] == 21
        if ok.sum() < cfg["minimum_edit"]:
            return 0
        at = tuple(t[ok] for t in pos)
        out[at] = pixels[ok]
        labels[at] = kind
        donors[at] = xy[ok]
        return int(ok.sum())

    if (
        allowed.any()
        and "image_to_face" in prior
        and min(prior["rectified_size"]) >= cfg["minimum_panel_size"]
        and len(prior.get("corners", [])) == 4
    ):
        main = prior["rectified_size"][0] < prior["rectified_size"][1]
        for axis in (main, not main):
            A, g, v, h, p, z, c = straight(clean, mask, prior, axis)
            start, end = 0, len(g)
            if not h.any():
                continue
            for i, j, res, marks, bounds in scan(g, v, h, p, z, c):
                fit = anchors(g, v, i, j, marks, res, bounds)
                if fit is None:
                    continue
                hit = ribbon(clean, mask, A, g, v, h, i, j, res, marks, bounds, fit)
                if hit is None:
                    continue
                pos, pixels, info, xy = hit
                lo, hi = info["rail_rows"]
                # Extensions beyond the old working footprint are only permitted within a short, bracketed trim.
                limit = cfg["strip_max_overhang"]
                if (
                    lo < len(g) * (0.12 - limit) / 1.24
                    or hi > len(g) * (1.12 + limit) / 1.24
                ):
                    continue
                count = paste(pos, pixels, xy, 22)
                if not count:
                    continue
                info.update(
                    axis=int(axis),
                    applied=count,
                    image_to_band=A.tolist(),
                    extensions=[],
                )
                if i + j > len(g):
                    end = min(end, lo + 3)
                else:
                    start = max(start, hi - 3)
                for sign, edge in ((1, hi), (-1, lo)):
                    term = terminal(
                        clean, mask, A, g, v, h, edge, marks, info["period"], sign
                    )
                    if term is None:
                        continue
                    pos, pixels, extra, xy = term
                    t = cv.perspectiveTransform(
                        np.float32(np.c_[pos[1], pos[0]])[:, None], A
                    )[:, 0, 1] / len(g)
                    if (
                        t.min() < (0.12 - limit) / 1.24
                        or t.max() > (1.12 + limit) / 1.24
                    ):
                        continue
                    extra.update(applied=paste(pos, pixels, xy, 23))
                    info["extensions"].append(extra)
                meta["strips"].append(info)
            if axis != main or start >= end:
                continue
            meta["panels"].append(
                dict(axis=int(axis), image_to_panel=A.tolist(), inner_rows=[start, end])
            )
            rotation = None
            if "donor_transform" in prior:
                test = weave(clean, mask, old, prior, field, A, g, v, h, start, end)
                if test:
                    meta["trials"].append(dict(method="rotation", **test[1]))
                    if test[0]:
                        rotation = test
            mir = mirrored(clean, mask, field, A, g, v, h, start, end)
            if mir:
                meta["trials"].extend(dict(method="reflection", **t) for t in mir[1])
            if mir and mir[0]:
                pos, pixels, xy, diag = mir[0]
                threshold = cfg["minimum_mirror_rim"]
                if rotation:
                    threshold = max(
                        threshold, rotation[1]["refined_ncc"] + cfg["mirror_margin"]
                    )
                if (
                    diag["visible_axis"] >= cfg["minimum_mirror_evidence"]
                    and diag["refined_ncc"] >= threshold
                ):
                    # Sharpen only within the transferred patch. Never blur against a missing neighbour.
                    image = np.zeros_like(clean)
                    image[pos] = pixels
                    y, x = pos
                    roi = np.s_[y.min() : y.max() + 1, x.min() : x.max() + 1]
                    weight = np.zeros_like(mask, "f")
                    weight[pos] = 1
                    blur = lambda z: cv.GaussianBlur(np.float32(z), (0, 0), 1.85)
                    base = blur(image[roi]) / np.maximum(
                        0.001, blur(weight[roi])[:, :, None]
                    )
                    vals = np.float32(pixels)
                    high = vals - base[y - y.min(), x - x.min()]
                    pixels = np.uint8(
                        np.clip(
                            vals + cfg["sharpen_mirror"] * np.clip(high, -37, 37),
                            0,
                            255,
                        )
                    )
                    meta["mirror_pixels"] = paste(pos, pixels, xy, 25)
            if rotation and not meta.get("mirror_pixels"):
                pos, pixels, xy = rotation[0]
                meta["rotation_pixels"] = paste(pos, pixels, xy, 24)
    return out, labels, donors, meta


def finish(photo, mask, base, dest, write):
    prior = json.loads((base / "report.json").read_text())
    get = lambda p: cv.imread(str(base / (p + ".png")), -1)
    old, src, field = get("restored"), get("restored_source"), get("support") > 0
    out, labels, donors, meta = process(photo, mask, old, src, prior, field)
    changed = labels >= 22
    new = changed & (src == 0)
    left = mask & (labels == 0)
    if (
        (changed & ~mask).any()
        or not np.array_equal(out[~changed], old[~changed])
        or not np.array_equal(out[~mask], photo[~mask])
        or np.any((src > 0) & (labels == 0))
        or not np.all(out[left] == 127)
    ):
        raise RuntimeError("invalid output")
    # Require every cubic source footprint to be physically present in the input.
    known = cv.erode(np.uint8(~mask), np.ones((5, 5), np.uint8), borderValue=0)
    y, x = np.where(changed)
    coords = donors[changed]
    if len(coords):
        for xy in np.array_split(coords, len(coords) // 16000 + 1):
            if not np.all(
                cv.remap(np.float32(known), xy[:, None], None, cv.INTER_LINEAR) > 0.999
            ):
                raise RuntimeError("masked donor")
    dest.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        dest / "donors.npz",
        target_y=y.astype("int32"),
        target_x=x.astype("int32"),
        source_xy=coords,
    )
    for name, im in [
        ("restored", out),
        ("restored_source", labels),
        ("unresolved_final", np.uint8(left) * 255),
        ("regions", np.uint8(labels) * np.uint8(changed)),
        ("added", np.uint8(new) * 255),
    ]:
        write(dest / (name + ".png"), im)
    meta.update(
        version=cfg["version"],
        status=(
            "complete"
            if not left.any()
            else ("partial" if labels.any() else "needs_review")
        ),
        mode="regional" if changed.any() else "preserved",
        source_legend={
            **prior["source_legend"],
            **{str(k): v for k, v in LABELS.items()},
        },
        coverage=float((labels > 0).sum() / mask.sum()),
        assigned={str(k): int((labels == k).sum()) for k in LABELS},
        added_pixels=int(new.sum()),
        revised_pixels=int((changed & ~new).sum()),
        outside_changed=0,
        unresolved_pixels=int(left.sum()),
        baseline_sha256=prior["restored_sha256"],
    )
    return meta
