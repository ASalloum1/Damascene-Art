"""Refine dotted interlace after the v1.18 regional pass. No access to other views."""

from pathlib import Path
import cv2 as cv, numpy as np, json
from .register import align
from .tracks import chains, angles, sections
from .rim import refine
from .finish import rail_lock, edgefit, bridge

cfg = json.loads(Path(__file__).with_name("config.json").read_text())
CODE = 26


def process(a, m, b, s, r, f):
    if (
        m.dtype != np.bool_
        or a.dtype != np.uint8
        or a.ndim != 3
        or a.shape[2] != 3
        or m.shape != a.shape[:2]
        or not m.any()
        or b.shape != a.shape
        or s.shape != m.shape
        or r["version"] != "1.18"
        or f["version"] != "1.17"
        or s[~m].any()
        or not np.array_equal(a[~m], b[~m])
        or not np.all(b[m & (s == 0)] == 127)
    ):
        raise ValueError("invalid mask or baseline")
    meta = {}

    def reject(why):
        return b.copy(), s.copy(), np.empty((0, 2), "f"), dict(meta, decision=why)

    use = (s == 24) & m
    if (
        not r["panels"]
        or "donor_transform" not in f
        or use.sum() < cfg["minimum_pixels"]
    ):
        return reject("no_aligned_rotational_panel")
    clean = a.copy()
    clean[m] = 127
    A = np.float64(r["panels"][0]["image_to_panel"])
    w, h = sorted(f["rectified_size"], reverse=True)
    size = (w, int(1.24 * h))
    warp = lambda im: cv.warpPerspective(im, A, size)
    g = warp(cv.cvtColor(clean, cv.COLOR_BGR2GRAY))
    seen = warp(np.float32(~m)) > 0.99999
    H = A @ np.array(f["donor_transform"]) @ np.linalg.inv(A)
    tracks = chains(g, seen)
    if tracks is None or len(tracks[0]) < cfg["minimum_triplets"]:
        return reject("insufficient_inlay_chains")
    pts, dirs, l = tracks
    pitch = float(np.median(l))
    groups = angles(dirs)
    meta.update(orientations=groups, pitch=pitch, triplets=len(l))
    if sum(count >= cfg["minimum_each"] for _, count in groups) < cfg["min_directions"]:
        return reject("insufficient_crossing_directions")
    widths, ok, _ = sections(g, pts, dirs, pitch)
    if ok.sum() < cfg["minimum_triplets"] // 2:
        return reject("inconsistent_profiles")
    src = warp(np.uint8(use)) > 0
    dist = cv.distanceTransform(np.uint8(~src), cv.DIST_L2, 5)
    x, y, u, v = cv.boundingRect(np.uint8(dist < 7.3 * pitch))
    if min(u, v) < pitch * 4 or not src.any():
        return reject("panel_too_small")
    sl = np.s_[y : y + v, x : x + u]
    coords = np.dstack(np.indices(g.shape, dtype="f")[::-1])[sl]
    G = g[sl]
    valid = seen[sl]
    area = src[sl]
    dist = dist[sl]
    Q0 = cv.perspectiveTransform(coords, H)
    sample = lambda im, q: cv.remap(im, q, None, cv.INTER_CUBIC)
    safe = lambda q: cv.remap(np.float32(seen), q, None, cv.INTER_LINEAR) > 0.99999
    donor = sample(g, Q0)
    train = (dist >= 6) & (dist < 6.9 * pitch) & valid & safe(Q0)
    train[:, :12] = False
    train[-12:] = False
    flow = align(G, donor, train, pitch)
    if flow is None:
        return reject("too_few_observations")
    for _ in range(2):
        Q = cv.perspectiveTransform(coords + flow, H)
        flow, anc = refine(G, sample(g, Q), flow, area, valid, safe(Q), pitch)
        if len(anc) < 12:
            return reject("few_rim_anchors")
    meta["rim_anchors"] = len(anc)
    Q = cv.perspectiveTransform(coords + flow, H)
    train2 = valid & (dist > 2.5) & (dist < 1.6 * pitch) & safe(Q)
    flow = edgefit(G, donor, flow, train2, pitch)
    Q = cv.perspectiveTransform(coords + flow, H)
    if r["strips"]:
        Q = rail_lock(g, seen, area, coords, Q, pitch)
    hold = (dist > 0) & (dist <= 2.5) & valid & safe(Q0) & safe(Q)
    if hold.sum() < cfg["minimum_holdout"] or G[hold].std() < 25:
        return reject("no_visible_check")

    def agreement(im):
        return (
            float(np.corrcoef(im[hold], G[hold])[0, 1]) if im[hold].std() > 1 else -1.0
        )

    patch = sample(g, Q)
    init, final = agreement(donor), agreement(patch)
    meta.update(rim_samples=int(hold.sum()), initial_rim=init, final_rim=final)
    if final < cfg["min_rim_agreement"] or final - init < cfg["gain"]:
        return reject("poor_rim_agreement")
    dx = cv.Sobel(Q, -1, 1, 0, scale=0.125)
    dy = cv.Sobel(Q, -1, 0, 1, scale=0.125)
    jac = (dx[:, :, 0] * dy[:, :, 1] - dx[:, :, 1] * dy[:, :, 0])[area]
    if not np.isfinite(jac).all() or jac.min() < 0.25 or jac.max() > 2.2:
        return reject("invalid_local_scale")
    meta["area_scale_range"] = [float(jac.min()), float(jac.max())]
    # Compare measured horizontal and diagonal widths, avoiding foreshortening bias.
    new = chains(patch, area, scale=np.clip(max(g.shape) / 1450.0, 0.5, 1.8))
    if not new:
        return reject("no_braid_in_donor")
    t, d, _ = new
    ww, good, _ = sections(patch, t, d, pitch)
    checks = []
    for obj, dp in [
        (abs(dirs[:, 1]) < 0.3, abs(d[:, 1]) < 0.3),
        (abs(dirs[:, 1]) > 0.5, abs(d[:, 1]) > 0.5),
    ]:
        if (ok & obj).sum() < 5 or (good & dp).sum() < 3:
            continue
        ref = float(np.median(widths[obj & ok]))
        val = float(np.median(ww[dp & good]))
        checks.append(dict(observed=ref, transfer=val, samples=int((good & dp).sum())))
        if abs(val / ref - 1) > 0.14:
            return reject("width_mismatch")
    if not checks:
        return reject("width_unverified")
    meta["profiles"] = checks
    X, Y, W, L = cv.boundingRect(np.uint8(use))
    box = np.s_[Y : Y + L, X : X + W]
    grid = np.dstack(np.indices((L, W), dtype="f")[::-1]) + np.float32([X, Y])
    local = cv.perspectiveTransform(grid, A) - np.float32([x, y])
    uv = cv.perspectiveTransform(
        cv.remap(Q, local, None, cv.INTER_LINEAR), np.linalg.inv(A)
    )
    known = cv.erode(np.uint8(~m), np.ones((7, 7), np.uint8), borderValue=0)
    interior = (
        (local[:, :, 0] >= 1)
        & (local[:, :, 1] >= 1)
        & (local[:, :, 0] < u - 2)
        & (local[:, :, 1] < v - 2)
    )
    ink = (
        use[box]
        & interior
        & (cv.remap(np.float32(known), uv, None, cv.INTER_LINEAR) > 0.99999)
    )
    if ink.sum() < cfg["min_source_support"] * use.sum():
        return reject("insufficient_safe_source")
    # A distant half-turn donor is often softer than the near edge of a lid.
    far = np.clip((grid[:, :, 1] - uv[:, :, 1]) / max(1, h * 0.5), 0, 1)
    raw = sample(clean, uv)
    # Do not let remapping at the edge contaminate detail filtering.
    raw[~ink] = b[box][~ink]
    improved = bridge(raw, far)
    # Project a narrow, bounded colour residual toward matching edges.
    outer = (
        (~m[box])
        & interior
        & (cv.remap(np.float32(known), uv, None, cv.INTER_LINEAR) > 0.9999)
    )
    diff = np.clip(np.float32(clean[box]) - sample(clean, uv).astype("f"), -70, 70)
    gauss = lambda z: cv.GaussianBlur(np.float32(z), (0, 0), 2.3)
    den = gauss(outer)
    bias = gauss(diff * outer[:, :, None]) / np.maximum(0.15, den[:, :, None])
    improved = np.uint8(np.clip(np.float32(improved) + 0.72 * bias, 0, 255))
    out = b.copy()
    labels = s.copy()
    out[box][ink] = improved[ink]
    labels[box][ink] = CODE
    return out, labels, uv[ink], dict(meta, decision="accepted")


def export(a, m, base, dest, write, r, f):
    b = cv.imread(str(base / "restored.png"))
    s = cv.imread(str(base / "restored_source.png"), -1)
    z, ids, xy, meta = process(a, m, b, s, r, f)
    edited = ids == CODE
    if (
        not np.array_equal(z[~edited], b[~edited])
        or (edited & (~m | (s != 24))).any()
        or not np.array_equal(z[~m], a[~m])
    ):
        raise RuntimeError("invalid change")
    if len(xy):
        u, v = np.floor(xy).astype(int).T
        if not (
            u.min() >= 1
            and v.min() >= 1
            and u.max() + 2 < m.shape[1]
            and v.max() + 2 < m.shape[0]
        ) or any(m[v + i, u + j].any() for i in range(-1, 3) for j in range(-1, 3)):
            raise RuntimeError("unsafe donor")
    dest.mkdir(exist_ok=False)
    y, x = np.where(edited)
    np.savez_compressed(
        dest / "donors.npz",
        source_xy=xy,
        target_x=x.astype("i"),
        target_y=y.astype("i"),
    )
    for tag, img in [
        ("restored", z),
        ("restored_source", ids),
        ("revised", np.uint8(edited) * 255),
        ("unresolved_final", np.uint8(m & (ids == 0)) * 255),
    ]:
        write(dest / (tag + ".png"), img)
    return dict(
        version=cfg["version"],
        mode="interlace" if edited.any() else "preserved",
        status=r["status"],
        coverage=r["coverage"],
        outside_changed=0,
        whole_box_eligibility="unknown",
        source_legend={
            **r["source_legend"],
            str(CODE): "Elastic alignment of interwoven bands",
        },
        diagnostics=meta,
        revised=int(edited.sum()),
        baseline_sha256=r["restored_sha256"],
    )
