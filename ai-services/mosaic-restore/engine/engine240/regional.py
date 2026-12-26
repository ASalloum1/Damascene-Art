from pathlib import Path
import cv2 as cv, numpy as np, json
from engine230.regional import Score, auto_face, require
from engine210.pipeline import sha, load, write_image
from .guard import guard
from .fusion import fuse


def choose(obs, m, old, labels, baseline, foundation, d, keep):
    out = old.copy()
    src = labels.copy()
    route = np.uint8(labels > 0)
    log = dict(regions=[], trials=0, accepted=0, reason="retain_v230")
    require(
        sha(foundation / "report.json") == sha(baseline / "previous.json"),
        "Baseline mismatch",
    )
    r = json.loads((foundation / "report.json").read_text())
    require(
        r["version"] == "2.1"
        and all(sha(foundation / n) == h for n, h in r["artifacts"].items()),
        "Invalid foundation",
    )
    previous = json.loads((baseline / "regions.json").read_text())["regions"]
    p = foundation / "candidate"
    if not previous or not (p / "rotation.json").exists():
        return out, src, route, log
    prior = load(foundation, "restored.png")
    ids = cv.imread(str(foundation / "restored_source.png"), -1)
    rr = json.loads((p / "rotation.json").read_text())
    domain = auto_face.polygon(m.shape, rr["face"]["corners"])
    segments = cv.imread(str(baseline / "regions.png"), -1)
    require(np.array_equal(segments > 0, m), "Invalid segmentation")
    only_guard = old.copy()
    only_fusion = old.copy()
    for rec in previous:
        i = rec["region"]
        z = segments == i
        event = dict(region=i, previous=rec["selected"], decision="unchanged")
        log["regions"].append(event)
        if (z & ~domain).any():
            event["decision"] = "keep_previous_at_face_boundary"
            continue
        probe = Score(obs, domain & ~m, z)
        if rec["selected"] == "boundary_only":
            log["trials"] += 1
            adjusted, event["guard"] = guard(prior, old, probe, z)
            only_guard[z] = out[z] = adjusted[z]
            event["decision"] = "verify_alignment"
        if rec["kind"] == "center":
            log["trials"] += 1
            pack = fuse(
                obs, m, domain, z, rr, prior, ids, old, labels, p, rec, probe, event
            )
            if pack is not None:
                g, f, b, use, star, take = pack
                if rec["selected"] != "boundary_only":
                    only_guard[z] = g[z]
                else:
                    b[z & ~use] = only_guard[z & ~use]
                only_fusion[z] = f[z]
                out[z] = b[z]
                route[use] = 3
                route[take] = 4
                route[star] = 5
        elif rec["selected"] != "boundary_only":
            continue
        changed = z & np.any(old != out, 2)
        route[changed & (route == 1)] = 2
        event["changed"] = int(changed.sum())
        if changed.any():
            log["accepted"] += 1
            log["reason"] = "guard_or_split_center"
        require(not (changed & ~domain).any(), "Cross-surface update")
        src[changed] = 220 + route[changed]
        route[z & ~changed & (labels > 0)] = 1
    if keep:
        write_image(d / "guard_only.png", only_guard)
        write_image(d / "fusion_only.png", only_fusion)
        write_image(d / "regions.png", segments)
    require(
        not (m & (labels > 0) & (src == 0)).any()
        and not src[~m].any()
        and np.array_equal(obs[src == 0], out[src == 0]),
        "Provenance mismatch",
    )
    return out, src, route, log
