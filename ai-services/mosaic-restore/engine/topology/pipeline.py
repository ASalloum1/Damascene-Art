"""V1.20 only edits a supported, already registered interlace inside the input mask."""

import cv2 as cv, numpy as np
from . import CONFIG
from .graph import candidates, links, infer_order
from .render import library, render

CODE = 27


def process(a, m, b, s, r, t, f):
    if (
        m.dtype != np.bool_
        or a.dtype != np.uint8
        or a.ndim != 3
        or a.shape[2] != 3
        or m.shape != a.shape[:2]
        or not m.any()
        or b.shape != a.shape
        or s.shape != m.shape
        or r["version"] != "1.19"
        or t["version"] != "1.18"
        or f["version"] != "1.17"
        or s[~m].any()
        or not np.array_equal(a[~m], b[~m])
        or not np.all(b[m & (s == 0)] == 127)
    ):
        raise ValueError("invalid mask or baseline")
    diag = {}

    def reject(why):
        return b.copy(), np.zeros_like(s, "uint16"), dict(diag, decision=why)

    info = r["diagnostics"]
    if not (s == 26).any() or not t["panels"] or info["decision"] != "accepted":
        return reject("no_qualified_interlace")
    a = a.copy()
    a[m] = 127
    A = np.float64(t["panels"][0]["image_to_panel"])
    w, h = sorted(f["rectified_size"], reverse=True)
    size = (w, int(1.24 * h))
    warp = lambda im: cv.warpPerspective(im, A, size)
    # Estimate geometry on the provisional image. Only the user's visible
    # photograph supplies the cell library and the intact alternation statistics.
    G = warp(b)
    g = cv.cvtColor(G, cv.COLOR_BGR2GRAY)
    source = warp(a)
    clean = cv.cvtColor(source, cv.COLOR_BGR2GRAY)
    zone = warp(np.uint8(s == 26)) > 0
    known = cv.erode(np.uint8(~m), np.ones((5, 5), np.uint8), borderValue=0)
    dist = cv.distanceTransform(
        np.uint8(warp(np.float32(known)) > 0.99999), cv.DIST_L2, 5
    )
    pitch = info["pitch"]
    nn = candidates(g, info, zone)
    edges = links(nn, pitch, g)
    rule = infer_order(nn, edges, g, dist, pitch)
    diag.update(
        rule=rule, crossing_count=len(nn), visible_count=sum(x["observed"] for x in nn)
    )
    if diag["visible_count"] < CONFIG["min_visible_nodes"]:
        return reject("insufficient_visible_crossings")
    if not rule["enabled"]:
        return reject("no_reliable_alternation")
    tiles, sources = library(nn, source, np.float32(dist >= 4), pitch)
    if not tiles:
        return reject("insufficient_intact_cells")
    bright = (dist > 4) & (clean > 200)
    if bright.sum() < 80:
        return reject("no_light_reference")
    light = np.median(source[bright], axis=0)
    z, ids = render(b, s, m, A, nn, tiles, light, pitch)
    diag.update(
        decision="accepted" if ids.any() else "no_supported_edit",
        links=[[nn[i]["id"], u, nn[j]["id"], v] for i, u, j, v in edges],
        library_candidates=sources,
        panel=A.tolist(),
        pitch=float(pitch),
        nodes=[
            dict(
                id=n["id"],
                center=n["p"].tolist(),
                angles=n["angles"].tolist(),
                widths=n["widths"].tolist(),
                axis_pair=n["pair"],
                upper=n["order"],
                lower=1 - n["order"],
                photometric_vote=n["local"],
                local_margin=n["confidence"],
                trace=n["trace"],
                neighbors=n["neighbors"],
                visible=n["observed"],
                center_in_region=n["edit"],
                pixels=n["pixels"],
                upper_track_angle=n["tracks"][n["order"]]["angle"],
            )
            for n in nn
        ],
    )
    return z, ids, diag


def export(a, m, base, dest, write, r, t, f):
    b = cv.imread(str(base / "restored.png"))
    s = cv.imread(str(base / "restored_source.png"), -1)
    z, ids, meta = process(a, m, b, s, r, t, f)
    edited = ids > 0
    labels = s.copy()
    labels[edited] = CODE
    if (
        not np.array_equal(z[~edited], b[~edited])
        or (edited & (~m | (s != 26))).any()
        or not np.array_equal(z[~m], a[~m])
    ):
        raise RuntimeError("invalid change")
    dest.mkdir(exist_ok=False)
    for tag, img in [
        ("restored", z),
        ("restored_source", labels),
        ("crossing_id", ids),
        ("revised", np.uint8(edited) * 255),
        ("unresolved_final", np.uint8(m & (labels == 0)) * 255),
    ]:
        write(dest / (tag + ".png"), img)
    return dict(
        version=CONFIG["version"],
        mode="topology" if edited.any() else "preserved",
        status=r["status"],
        coverage=r["coverage"],
        outside_changed=0,
        whole_box_eligibility="unknown",
        source_legend={
            **r["source_legend"],
            str(
                CODE
            ): "Overpass re-rendered with measured inlay cells and rail separation",
        },
        diagnostics=meta,
        revised=int(edited.sum()),
        baseline_sha256=r["restored_sha256"],
    )
