"""Generate conservative single and multi-donor alternatives for unfilled lid regions."""

from .search import C, cv, np, rectified, search, shift
from .validate import refine

from engine142.score import Score, C as POLICY
from engine142.selector import accept
from engine142.join import cut
from engine142.selector import polygon


def transfer(a, mask, field, roi, part, H, K, support, info):
    h, w = part.shape
    x = roi[1].start
    y = roi[0].start
    M = shift(-x, -y) @ np.linalg.inv(H)
    T = M @ np.linalg.inv(K) @ H

    def pull(b):
        return cv.warpPerspective(b, T, (w, h))

    # A bilinear footprint must come entirely from the unmasked source face.
    valid = pull(np.float32(field & ~mask)) > 0.99999
    inside = cv.warpPerspective(np.float32(support), M, (w, h)) > 0.999
    use = inside & part & valid & field[roi]
    if use.sum() < 120:
        return
    donor = pull(a)
    d = cv.distanceTransform(np.uint8(~part), cv.DIST_L2, 5)
    ring = (d >= 3) & (d < 15) & valid & field[roi] & ~mask[roi]
    ring &= cv.dilate(np.uint8(inside), np.ones((29, 29), "uint8")) > 0
    if ring.sum() < POLICY["min_check_pixels"]:
        return
    diff = np.float32(a[roi][ring]) - np.float32(donor[ring])
    bias = np.clip(np.median(diff, axis=0), -C["max_bias"], C["max_bias"])
    mae = float(abs(diff - bias).mean())
    if mae > 49:
        return
    fixed = np.clip(donor.astype("f") + bias, 0, 255).astype("uint8")
    info.update(
        source_to_image=(np.linalg.inv(H) @ np.linalg.inv(K) @ H).tolist(),
        bias_bgr=bias.tolist(),
        rim_mae=mae,
    )
    return fixed, use, info


def proposals(a, mask, field, roi, part, H, hp, ok, warp, ratio, log):
    t = np.zeros_like(mask)
    t[roi] = part
    loss = warp(t) > 0.05
    if loss.sum() < 250:
        return
    validated = []
    for K, info in search(hp, ok, loss, ratio):
        log["tested"] += 1
        q = refine(hp, ok, loss, K, info)
        if q is None:
            continue
        L, support, info = q
        if info["correlation"] < POLICY["min_correlation"] or info["sectors"] < 4:
            continue
        data = transfer(a, mask, field, roi, part, H, L, support, info)
        if not data:
            continue
        quality = (
            info["correlation"]
            + 0.12 * info["supported"]
            + 0.02 * info["sectors"]
            - 0.003 * info["rim_mae"]
        )
        validated.append((quality, data))
    log["donors"] = []
    blocks = []
    for _, (pic, use, meta) in sorted(validated, key=lambda b: -b[0]):
        index = len(blocks) + 1
        blocks.append((pic, use, meta))
        log["donors"].append(meta)
        yield "unit_" + str(index), pic, use, [index]
    # Keep one coherent unit where possible. At a join use a minimum cut
    # inside the overlap, with both textures verified independently.
    for i, (pic, use, meta) in enumerate(blocks[:4]):
        fused = pic.copy()
        done = use.copy()
        origin = [i + 1]
        for j, (other, take, details) in enumerate(blocks):
            if i == j:
                continue
            add = take & ~done
            if add.sum() < 0.07 * part.sum():
                continue
            overlap = done & take
            if overlap.sum() < 100:
                # Two disconnected, independently supported bands need no seam.
                if (cv.dilate(np.uint8(done), np.ones((5, 5), "uint8")) & take).any():
                    continue
                fused[add] = other[add]
                done |= add
                origin.append(j + 1)
                if len(origin) >= 3:
                    break
                continue
            delta = np.abs(fused.astype("f") - other).mean(2)
            if np.median(delta[overlap]) > 32:
                continue
            # cut() expects the old candidate everywhere outside the overlap.
            base = fused.copy()
            base[add] = other[add]
            sel = cut(part, base, other, take) & overlap
            seam = (
                (cv.dilate(np.uint8(sel | add), np.ones((3, 3), "uint8")) > 0)
                & done
                & ~sel
            )
            if seam.any() and (
                np.mean(take[seam]) < 0.85 or delta[seam & take].mean() > 30
            ):
                continue
            fused[add | sel] = other[add | sel]
            done |= add
            origin.append(j + 1)
            if len(origin) >= 3:
                break
        if len(origin) > 1:
            yield "joined_" + str(i + 1), fused, done, origin


def extend(a, m, old, src, route, report):
    a = a.copy()
    a[m] = 127
    out = old.copy()
    src = src.copy()
    route = route.copy()
    info = dict(regions=[], reason="no_pending_lid")
    if report.get("withheld_pixels", 0) > 0:
        info["reason"] = "prior_withholding"
        return out, src, route, info
    if not (m & (route == 0)).any():
        return out, src, route, info
    if report["mode"] == "separate":
        info["reason"] = "multiple_surfaces"
        return out, src, route, info
    f = report.get("lid137") or {}
    if not all(f.get(n) for n in ("corners", "image_to_face", "rectified_size")):
        info["reason"] = "no_plane"
        return out, src, route, info
    field = polygon(m.shape, f["corners"])
    H, hp, ok, warp = rectified(a, field, m, f)
    fw, fh = f["rectified_size"]

    n, l, stats, _ = cv.connectedComponentsWithStats(np.uint8(m))
    info["reason"] = "searched"
    for j in range(1, n):
        x, y, w, h, size = map(int, stats[j])
        s = np.s_[max(0, y - 54) : y + h + 54, max(0, x - 54) : x + w + 54]
        part = l[s] == j
        prior = (route[s] > 0) & part
        pending = part & ~prior
        log = dict(component=j, selected="v1.42", tested=0, trials=[], added=0)
        info["regions"].append(log)
        if pending.sum() < max(0.20 * size, 180) or np.mean(field[s][part]) < 0.985:
            log["reason"] = "small_or_outside"
            continue
        score = Score(a[s], (field & ~m)[s], part)
        if score.n < POLICY["min_lines"]:
            log["reason"] = "insufficient_lines"
            continue
        b = score.evaluate(old[s], prior)
        log.update(
            baseline=b, lines=score.n, pairs=score.pairs, reason="no_verified_gain"
        )
        best = b["score"]
        answer = None
        cv.setRNGSeed(0)
        for name, pic, take, ids in proposals(
            a, m, field, s, part, H, hp, ok, warp, fw / fh, log
        ):
            use = take & pending
            if use.sum() < max(150, 0.20 * size):
                continue
            cand = old[s].copy()
            cand[use] = pic[use]
            q = score.evaluate(cand, prior | use)
            gate = accept(q, b, score.n, score.pairs)
            log["trials"].append(
                dict(name=name, donors=ids, metrics=q, gate=gate, added=int(use.sum()))
            )
            if gate == "eligible" and q["score"] > best:
                best = q["score"]
                answer = name, pic, use
        if answer:
            name, pic, use = answer
            out[s][use] = pic[use]
            route[s][use] = 143
            src[s][use] = 57 if name.startswith("joined") else 56
            log.update(
                selected=name, reason="higher_geometry_score", added=int(use.sum())
            )
    return out, src, route, info
