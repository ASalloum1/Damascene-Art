"""Fit on the outer collar, test on intact inner arcs. Donors always come from original visible pixels."""

from pathlib import Path
import cv2 as cv, numpy as np, json
from engine210.search import Score, quality, bounds
from engine200.geometry import require
import auto_face, auto_center, auto_rotation as rot
from refine_rotation import erode

C = json.loads(Path(__file__).with_name("policy.json").read_text())


def turns(face, sym, verified):
    for i, rec in enumerate(verified):
        if (
            rec.get("domain") == "face"
            and rec.get("checks_passed", 0) >= 4
            and any(r["passed"] for r in rec["regions"])
        ):
            yield "verified" + str(i), rec["angle"], np.array(rec["donor_to_image"])
    yield from rot.proposals(sym, face)
    P = np.array(sym["plane_px"])
    for k in range(min(sym["order"], 16)):
        angle = k * 180.0 / sym["order"]
        yield "mirror", angle, P @ rot.rot(angle * 2) @ np.diag(
            [1.0, -1.0, 1.0]
        ) @ np.linalg.inv(P)


def gray(a):
    return cv.cvtColor(a, cv.COLOR_BGR2GRAY)


def corr(a, b):
    x, y = a.astype("f"), b.astype("f")
    x -= x.mean()
    y -= y.mean()
    return float((x * y).sum() / max(1.0, np.sqrt((x * x).sum() * (y * y).sum())))


def transfer(obs, m, domain, z, face, sym, stats, verified=()):
    x, y, w, h = cv.boundingRect(np.uint8(z))
    pad = 112
    l, t = max(0, x - pad), max(0, y - pad)
    sl = np.s_[t : y + h + pad, l : x + w + pad]
    a = obs[sl]
    g = gray(a)
    target = z[sl]
    dst = (a.shape[1], a.shape[0])
    known = domain & ~m
    safe = np.float32(erode(known, 2))
    src = obs.copy()
    src[~known] = 127
    O = np.array([[1.0, 0, -l], [0, 1, -t], [0, 0, 1]])
    dist = cv.distanceTransform(np.uint8(~target), cv.DIST_L2, 5)
    ring = (dist >= 5) & (dist <= 19) & (safe[sl] > 0.99)
    train = (dist >= 39) & (dist < 100) & (safe[sl] > 0.99)
    if ring.sum() < C["min_check_pixels"]:
        return

    def warp(photo, H, kind=cv.INTER_LINEAR):
        return cv.warpPerspective(photo, H, dst, flags=kind)

    def sectors(q):
        yy, xx = np.where(q)
        return (
            (np.arctan2(yy - (y - t + h / 2), xx - (x - l + w / 2)) + np.pi)
            * 8
            / (2 * np.pi)
        ).astype(int) % 8

    options = []
    for tag, angle, H in turns(face, sym, verified):
        F = O @ H
        ok = warp(safe, F) > 0.99999
        if ok[target].mean() < C["min_support"]:
            continue
        # Shortlist solely on the fit annulus.
        select = ok & train
        if select.sum() < 500:
            continue
        b = warp(src, F)
        options.append((corr(g[select], gray(b)[select]), tag, angle, F))
    for initial, tag, angle, F in sorted(options, key=lambda o: -o[0])[
        : C["max_trials"]
    ]:
        if initial < 0.08:
            continue
        b = gray(warp(src, F))
        ok = warp(safe, F) > 0.99999
        fit = erode(ok & (safe[sl] > 0.99), 9) & train
        pts = cv.goodFeaturesToTrack(g, 400, 0.01, 6, mask=np.uint8(fit))
        if pts is None or len(pts) < C["min_points"]:
            continue
        # Single level to keep the fitting windows separated from held-out boundary arcs.
        kw = dict(winSize=(17, 17), maxLevel=0)
        p, good, _ = cv.calcOpticalFlowPyrLK(g, b, pts, None, **kw)
        back, ret, _ = cv.calcOpticalFlowPyrLK(b, g, p, None, **kw)
        u = pts[:, 0]
        v = p[:, 0]
        keep = (
            (good.ravel() > 0)
            & (ret.ravel() > 0)
            & (np.linalg.norm(back[:, 0] - u, axis=1) < 0.9)
            & (np.linalg.norm(u - v, axis=1) < 8)
        )
        keep &= (
            cv.remap(
                np.uint8(erode(ok, 9) & (dist > 30)), p, None, cv.INTER_NEAREST
            ).ravel()
            > 0
        )
        if keep.sum() < C["min_points"]:
            continue
        cv.setRNGSeed(0)
        H, valid = cv.estimateAffine2D(v[keep], u[keep], ransacReprojThreshold=2.4)
        if H is None or valid.sum() < C["min_points"]:
            continue
        hull = cv.convexHull(u[keep][valid.ravel() > 0])
        support = np.zeros_like(g)
        cv.fillConvexPoly(support, np.rint(hull).astype("i"), 1)
        if support[target].mean() < 0.98 or np.linalg.norm(H[:, :2] - np.eye(2)) > 0.08:
            continue
        for method, A in [("projected", F), ("local", np.vstack([H, [0, 0, 1]]) @ F)]:
            valid_map = warp(safe, A) > 0.99999
            sel = valid_map & target
            if sel.sum() < target.sum() * C["min_support"]:
                continue
            donor = warp(src, A, cv.INTER_CUBIC)
            learn = train & valid_map
            if learn.sum() < 200:
                continue
            shift = np.clip(np.median(a[learn].astype("f") - donor[learn], 0), -16, 16)
            check = ring & erode(valid_map, 2)
            if check.sum() < max(C["min_check_pixels"], 0.7 * ring.sum()):
                continue
            angular = sectors(check)
            u0 = g[check]
            v0 = gray(donor)[check]
            cc = corr(u0, v0)
            votes = sum(
                int(
                    (angular == j).sum() >= 40
                    and corr(u0[angular == j], v0[angular == j]) > 0.22
                )
                for j in range(8)
            )
            e = a[check].astype("f") - donor[check]
            adjust = np.abs(e - shift).mean() + 0.5 < np.abs(e).mean()
            if adjust:
                donor = np.clip(np.rint(donor.astype("f") + shift), 0, 255).astype(
                    "uint8"
                )
            mae = float(np.abs(a[check].astype("f") - donor[check]).mean())
            rec = dict(
                family=tag,
                angle=angle,
                fit=method,
                fit_points=int(valid.sum()),
                check=int(check.sum()),
                votes=votes,
                correlation=cc,
                mae=mae,
                shift=shift if adjust else None,
                transform=np.linalg.inv(O) @ A,
            )
            if cc < C["min_check_correlation"] or mae > C["max_check_mae"] or votes < 5:
                stats.append(dict(rec, reason="weak_arc_match"))
                continue
            out = obs.copy()
            out[sl][sel] = donor[sel]
            mask = np.zeros_like(z)
            mask[sl] = sel
            yield tag + "_" + str(round(angle, 2)) + "_" + method, out, mask, rec


def radius(z, sym):
    y, x = np.where(z)
    r = np.zeros(z.shape, "f")
    r[y, x] = np.linalg.norm(
        rot.xy(np.c_[x, y], np.linalg.inv(sym["plane_px"])), axis=1
    )
    return r


def center(obs, m, domain, z, rr, log):
    # Separate a fully missing disc from the irregular lobes. Never shrink the
    # observation mask when fitting tips or drawing texture samples.
    sym = rr["symmetry"]
    r = radius(z, sym)
    ring = (cv.dilate(z.astype("uint8"), np.ones((3, 3), "uint8")) > 0) & ~z
    if not ring.any() or (ring & ~domain).any():
        return
    gap = float(radius(ring, sym)[ring].min())
    disk = z & (r < gap)
    if disk.sum() < C["min_disk_fraction"] * z.sum():
        return
    cfg = json.loads(auto_center.CONFIG.read_text())
    pose, why = auto_center.locate(obs, m, disk, rr, cfg)
    log.update(disk_area=int(disk.sum()), pose=pose, reason=why)
    if not pose:
        return
    bound = min(C["max_tip_fraction"] * pose["tip_radius"], gap * 2.15)
    if bound <= gap:
        return
    # The frozen designer is allowed to continue flanks only inside the verified tips.
    cfg["max_gap_multiple"] = bound / pose["gap_radius"]
    pack, why = auto_center.render(obs, m, z, rr, pose, cfg)
    log.update(reason=why)
    if pack is None:
        return
    use, px, core, info = pack
    draw = obs.copy()
    draw[use] = px
    star = np.zeros_like(z)
    star[use] = core
    log.update(
        artwork=info,
        designed_pixels=int(star.sum()),
        transition_pixels=int(use.sum() - star.sum()),
    )
    if not star.any() or (use & ~z).any():
        return
    return draw, use, star


def assess(probe, a, done, z, typ, visible):
    q = quality(probe, a, done & z)
    # Large central designs need a compatible palette and an uninterrupted transition,
    # even when an exact reference is unavailable. Penalise overly soft inserts.
    outer = visible & (probe.outer <= 32) & (probe.outer > 2)
    valid = z & done
    tone = 0.0
    if outer.any() and valid.any():
        vals = np.percentile(a[valid], [10, 50, 90], axis=0)
        goal = np.percentile(a[outer], [10, 50, 90], axis=0)
        tone = float(np.exp(-np.abs(vals - goal).mean() / 40))
    q["palette"] = tone
    strength = min(1.0, q["detail"])
    if typ == "center":
        q["merit"] = (
            0.65 * q["score"] + 0.14 * q["seam"] + 0.11 * tone + 0.10 * strength
        )
    elif typ == "bands":
        q["merit"] = (
            0.76 * q["score"]
            + 0.10 * q["direction"]
            + 0.10 * q["width"]
            + 0.04 * strength
        )
    else:
        q["merit"] = 0.86 * q["score"] + 0.08 * tone + 0.06 * strength
    return q


def veto(before, after, typ):
    if after["coverage"] < before["coverage"]:
        return "lost_pixels"
    if after["line_samples"] < C["min_lines"]:
        return "weak_evidence"
    for k, tol in [
        ("connection", C["max_conn_loss"]),
        ("seam", C["max_seam_loss"]),
        ("direction", 0.035),
        ("width", 0.04),
    ]:
        if after[k] < before[k] - tol:
            return k + "_regression"
    if after["detail"] < max(0.49, min(1.0, before["detail"]) * C["min_detail_ratio"]):
        return "low_detail"
    if after["merit"] < before["merit"] + C["min_gain"]:
        return "small_gain"
    if (
        typ != "center"
        and after["connection"] <= before["connection"]
        and after["width"] <= before["width"]
    ):
        return "no_structural_gain"
    return "eligible"


def stages(p):
    # The masks denote actual evidence, not the extent of the PNG canvas.
    for name, img, key in [
        ("rotation", "rotation", "donor_id"),
        ("apf", "apf", "apf_support"),
        ("combined", "combined", "source"),
        ("hybrid", "hybrid", "hybrid_source"),
        ("completed", "restored", "restored_source"),
    ]:
        if not (p / (key + ".png")).exists() or not (p / (img + ".png")).exists():
            continue
        yield name, cv.imread(str(p / (img + ".png"))), cv.imread(
            str(p / (key + ".png")), -1
        ) > 0, {}


from .joins_local import align, finish_design


def choose(obs, m, old, ids, p, d, synthetic, keep):
    require((obs[m] == 127).all(), "Must use masked image")
    out = old.copy()
    src = ids.copy()
    route = np.uint8(ids > 0)
    log = dict(regions=[], trials=0, accepted=0)
    if not (p / "rotation.json").exists():
        return out, src, route, dict(log, reason="missing_pose")
    rr = json.loads((p / "rotation.json").read_text())
    f, s = rr["face"], rr["symmetry"]
    if f["status"] != "detected" or s["status"] != "detected":
        return out, src, route, dict(log, reason="unconfirmed_pose")
    area = bounds(m, f)
    if area is None or synthetic and area > 0.40:
        return out, src, route, dict(log, reason="uncertain_plane")
    domain = auto_face.polygon(m.shape, f["corners"])
    known = domain & ~m
    cx, cy = np.rint(s["center_xy"]).astype(int)
    n, segments, boxes, _ = cv.connectedComponentsWithStats(m.astype("uint8"))
    require(n <= 65536, "Too many mask components")
    cv.imwrite(str(d / "regions.png"), segments.astype("uint16"))
    for i in range(1, n):
        x, y, w, h, size = map(int, boxes[i])
        rec = dict(
            region=i,
            bbox=[x, y, w, h],
            pixels=size,
            selected="v2.1",
            trials=[],
            rejected_alignments=[],
        )
        log["regions"].append(rec)
        if size < C["min_pixels"]:
            rec.update(kind="small", reason="small_region")
            continue
        z = segments == i
        probe = Score(obs, known, z)
        central = (
            0 <= cx < m.shape[1]
            and 0 <= cy < m.shape[0]
            and z[cy, cx]
            and s["order"] >= 6
        )
        typ = (
            "center"
            if central
            else "bands" if max(w, h) > min(w, h) * 1.45 else "repeated"
        )
        rec.update(kind=typ)
        before = assess(probe, old, ids > 0, z, typ, known)
        rec.update(previous=before)
        best = before["merit"]

        def proposals():
            if (ids[z] > 0).all():
                aligned = align(old, z, known | (z & (ids > 0)), probe)
                if aligned is not None:
                    yield "boundary_only", aligned[0], z, aligned[1]
            if central:
                rec["design"] = {}
                pack = center(obs, m, domain, z, rr, rec["design"])
                if pack is not None:
                    draw, use, star = pack
                    yield "designed_v1", draw, use, dict(
                        evidence="aesthetic", star=star
                    )
                    sharp, hybrid = finish_design(draw, use, obs, old, ids, star, probe)
                    for name, img in [
                        ("designed_detail", sharp),
                        ("designed_hybrid", hybrid),
                    ]:
                        yield name, img, use, dict(evidence="aesthetic", star=star)
                        tuned = align(img, z, known | use, probe)
                        if tuned is not None:
                            yield name + "_joined", tuned[0], use, dict(
                                evidence="aesthetic", star=star, **tuned[1]
                            )
            else:
                yield from transfer(
                    obs,
                    m,
                    domain,
                    z,
                    f,
                    s,
                    rec["rejected_alignments"],
                    rr.get("proposals", []),
                )
            yield from stages(p)

        for name, photo, support, details in proposals():
            star = details.pop("star", None)
            use = z & support
            covered = int(use.sum())
            if not covered:
                continue
            trial = dict(name=name, pixels=covered, **details)
            log["trials"] += 1
            rec["trials"].append(trial)
            if covered < size * C["min_support"]:
                trial.update(reason="incomplete_region")
                continue
            if np.array_equal(old[use], photo[use]) and (ids[use] > 0).all():
                trial.update(reason="unchanged")
                continue
            candidate = old.copy()
            candidate[use] = photo[use]
            q = assess(probe, candidate, (ids > 0) | use, z, typ, known)
            why = veto(before, q, typ)
            trial.update(metrics=q, reason=why)
            if keep:
                cv.imwrite(
                    str(d / f"region_{i}_{name}.png"), candidate[y : y + h, x : x + w]
                )
            if why != "eligible" or q["merit"] <= best:
                continue
            best = q["merit"]
            rec.update(selected=name, quality=q)
            # Always compose a fresh candidate against the immutable result, never
            # taking a previously restored region as donor or reference.
            out[z] = candidate[z]
            src[z] = ids[z]
            route[z] = np.uint8(ids[z] > 0)
            code = {
                "designed_v1": 2,
                "rotation": 4,
                "apf": 5,
                "combined": 6,
                "hybrid": 7,
                "completed": 8,
            }.get(name, 9 if name.startswith("mirror") else 10)
            if name.startswith("designed_"):
                code = 2
            if name == "boundary_only":
                code = 11
            changed = use & (np.any(out != old, axis=2) | (ids == 0))
            route[changed] = code
            src[changed] = 200 + code
            if star is not None:
                route[star] = 3
                src[star] = 203
        if rec["selected"] != "v2.1":
            log["accepted"] += 1
        else:
            rec["reason"] = "no_safe_gain"
    require(
        not (m & (ids > 0) & (src == 0)).any()
        and not src[~m].any()
        and np.array_equal(obs[src == 0], out[src == 0]),
        "Regional provenance failure",
    )
    log["reason"] = "regional_gain" if log["accepted"] else "retain_baseline"
    return out, src, route, log
