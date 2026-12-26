"""Reproduce the assisted workflow using the existing native samplers and approved stages."""

import json
import cv2 as cv
import numpy as np
from engine136.core import write_image as save, verify
from auto_symmetry import appearance
from auto_face import polygon
import auto_rotation as rotation, auto_apf, auto_hybrid, auto_center
from refine_rotation import CONFIG
from joins.cut import cut
from .geometry import require, paired_turn
from reviewed_routes import designed_center
from refine_rotation import rotation_variants


def dump(p, v):
    p.write_text(json.dumps(v, indent=2, default=lambda x: x.tolist(), allow_nan=False))


def base(obs, p, d):
    m = p["loss"]
    sym = p["sym"]
    f = p["face"]
    P = np.array(sym["plane_px"])
    x, y = np.rint(sym["center_xy"]).astype(int)
    turns, angle = appearance(obs, m, f, P, sym["radial_support"], sym["order"])
    sym.update(
        center_occluded=bool(m[y, x]),
        visible_color_comparisons=turns,
        appearance_angle_candidate_deg=angle,
    )
    a, ids, r = rotation.restore(obs, m, f, sym)
    r.update(
        status="partial" if ids.any() else "needs_review",
        outside_changed=0,
        rotated_pixels=int((ids > 0).sum()),
        coverage=float((ids > 0).sum() / m.sum()),
        unresolved_pixels=int((m & (ids == 0)).sum()),
    )
    save(d / "rotation.png", a)
    save(d / "donor_id.png", ids)
    dump(d / "rotation.json", r)
    t = auto_apf.train(obs, m, r, d, save)
    dump(d / "training.json", t)
    dump(d / "apf_report.json", auto_apf.finish(obs, m, r, t, d, save))
    dump(d / "hybrid_report.json", auto_hybrid.finish_hybrid(obs, m, d, d, save))
    c = auto_center.finish_center(obs, m, d, d, d, save)
    dump(d / "center_report.json", c)
    return (
        cv.imread(str(d / "restored.png")),
        cv.imread(str(d / "restored_source.png"), -1),
        r,
    )


def propose(obs, mask, p, tag, zone, op, r):
    im = obs.copy()
    support = np.zeros_like(mask)
    log = dict(operation=op, accepted=False)
    cfg = json.loads(rotation.SETTINGS.read_text())
    if op["kind"] == "designed_v1":
        # A design can only replace the isolated component containing the center.
        tips = np.float32(op["tips"])
        candidate = designed_center(
            obs, mask, dict(corners=p["face"]["corners"], tips=tips)
        )
        im[zone] = candidate[zone]
        return (
            im,
            zone,
            dict(
                log,
                accepted=True,
                evidence="aesthetic_alternative",
                supported=int(zone.sum()),
            ),
        )
    if op["kind"] == "paired_half_turn":
        H, errors = paired_turn(op, mask.shape, p["domain"] & ~mask, p["domain"])
        log["held_out_errors_px"] = errors
    elif op["kind"] == "verified_turn":
        fits = [
            x
            for x in r["proposals"]
            if x["origin"] == op.get("origin", "motif")
            and abs(x["angle"] - op["degrees"]) < 1e-5
            and x.get("checks_passed", 0) >= cfg["min_checks"]
            and any(q["component"] == tag and q["passed"] for q in x["regions"])
        ]
        if not fits:
            return im, support, dict(log, reason="no_verified_turn")
        H = np.array(fits[0]["donor_to_image"])
        if fits[0]["domain"] == "motif":
            y, x = np.where(zone)
            local = rotation.xy(np.c_[x, y], np.linalg.inv(p["sym"]["plane_px"]))
            zone = zone.copy()
            zone[y, x] = np.linalg.norm(local, axis=1) <= fits[0]["limit"]
            if not zone.any():
                return im, support, dict(log, reason="outside_verified_ring")
    else:
        B = p["frame"]
        T = (
            rotation.rot(op["degrees"])
            if op["kind"] == "turn"
            else np.diag(
                [-1.0, 1.0, 1.0] if op["kind"] == "mirror_x" else [1.0, -1.0, 1.0]
            )
        )
        H = B @ T @ np.linalg.inv(B)
    roi, ok, val, info = rotation.native(
        obs, mask, p["domain"], zone, H, json.loads(CONFIG.read_text())
    )
    log.update(info, matrix=H)
    corr = info["correlation"][int(info["alignment_used"])]
    err = info["color_mae"][int(info["color_used"])]
    if (
        not ok.any()
        or corr is None
        or err is None
        or not (corr >= cfg["min_native_correlation"] and err <= cfg["max_ring_mae"])
    ):
        return im, support, dict(log, reason="insufficient_native_support")
    if op["kind"] == "paired_half_turn":
        # Constant black replicates the original masked JPEG convention without reading hidden RGB.
        hidden = obs.copy()
        hidden[mask] = 0
        variants, safe, details = rotation_variants(
            hidden, mask, p["domain"], [H], json.loads(CONFIG.read_text())
        )
        support = zone & safe
        im[support] = variants["guarded"][support]
        log["variant_checks"] = details
    else:
        im[roi][ok] = val[ok]
        support[roi] = ok
    return im, support, dict(log, accepted=True, supported=int(ok.sum()))


def restore(obs, mask, plans, d):
    out = obs.copy()
    labels = np.zeros(mask.shape, np.uint16)
    legend = {
        1: "ranked rotation",
        2: "APF",
        3: "Hybrid",
        4: "designed transition",
        5: "Designed Center v1",
    }
    logs = []
    for i, p in enumerate(plans, 1):
        folder = d / f"face_{i:02}"
        folder.mkdir()
        loss = p["loss"]
        r = None
        if p["sym"]:
            a, ids, r = base(obs, p, folder)
            out[loss] = a[loss]
            labels[loss] = ids[loss]
        for tag, zone, route in p["routes"]:
            first, ok, log = propose(obs, mask, p, tag, zone, route["primary"], r)
            row = dict(face=p["id"], component=tag, primary=log)

            def install(image, valid, op, slot):
                require(not (valid & ~zone).any(), "Invalid transfer")
                code = len(legend) + 1
                legend[code] = [p["id"], tag, slot, op]
                save(folder / f"proposal_{code}.png", image)
                save(folder / f"support_{code}.png", np.uint8(valid) * 255)
                labels[valid] = code
                out[valid] = image[valid]

            install(first, ok, route["primary"], "primary")
            if "secondary" in route:
                second, avail, log2 = propose(
                    obs, mask, p, tag, zone, route["secondary"], r
                )
                seed = avail & (
                    ~ok | polygon(mask.shape, np.float32(route["seed_polygon"]))
                )
                use = (
                    cut(first, second, seed, avail, route["seam_width"])
                    if seed.any()
                    else seed
                )
                install(second, use, route["secondary"], "secondary")
                row["secondary"] = log2
            logs.append(row)
    done = labels > 0
    require(not (done & ~mask).any(), "Invalid provenance")
    out[mask & ~done] = 127
    verify(obs, mask, out)
    for n, a in [
        ("restored", out),
        ("restored_source", labels),
        ("unresolved_final", np.uint8(mask & ~done) * 255),
    ]:
        save(d / (n + ".png"), a)
    return dict(
        status=(
            "complete"
            if done.sum() == mask.sum()
            else "partial" if done.any() else "needs_review"
        ),
        coverage=float(done.sum() / mask.sum()),
        unresolved_pixels=int((mask & ~done).sum()),
        source_key=legend,
        counts={i: int((labels == i).sum()) for i in legend},
        routes=logs,
        requires_visual_review=True,
    )
