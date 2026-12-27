"""One fixed policy per connected component per physical face."""

from .score import Score, C, cv, np
from .candidates import archive, proposals
from auto_face import polygon
import hashlib
from .align import register
from .join import cut
from .repeat import repeats


def accept(q, b, n, pairs):
    if n < C["min_lines"]:
        return "insufficient_lines"
    if q["coverage"] < b["coverage"] - 1e-8:
        return "loss"
    if q["detail"] < max(C["min_detail"], 0.75 * b["detail"]) or q["detail"] > max(
        1.95, b["detail"] * 1.3
    ):
        return "detail"
    if (
        q["connection"] < b["connection"] - 0.005
        or q["direction"] < b["direction"] - 0.02
    ):
        return "continuity"
    if pairs >= 3 and q["width"] < b["width"] - 0.025:
        return "width"
    if q["seam"] < b["seam"] - 0.045:
        return "seam"
    if q["score"] < b["score"] + C["min_gain"] + (0.02 if n < 9 else 0):
        return "margin"
    return "eligible"


def choose(a, m, path, r):
    cv.setNumThreads(2)
    cv.setRNGSeed(0)
    a = a.copy()
    a[m] = 127

    def load(f):
        return cv.imread(str(path / (f + ".png")), -1)

    old = load("restored")
    route = load("route")
    src = load("restored_source")
    out = old.copy()
    covered = route > 0
    multi = r["mode"] == "separate"
    labels = load("surface") if multi else m.astype("uint8")
    faces = r["faces"] if multi else [r.get("lid137", {})]
    if not np.array_equal(labels > 0, m):
        raise ValueError("mask ownership")
    logs = []
    for i, face in enumerate(faces, 1):
        field = (
            polygon(m.shape, face["corners"])
            if len(face.get("corners", [])) >= 4
            else None
        )
        n, l, stats, _ = cv.connectedComponentsWithStats(np.uint8(labels == i))
        for j in range(1, n):
            x, y, w, h, size = map(int, stats[j])
            log = dict(
                face=i,
                component=j,
                box=[x, y, w, h],
                pixels=size,
                selected="v1.41",
                trials=[],
            )
            logs.append(log)
            if size < 180 or field is None:
                log["reason"] = "small_or_no_plane"
                continue
            t = l == j
            if (t & field).sum() < 0.985 * size:
                log["reason"] = "uncertain_surface"
                continue
            s = np.s_[max(0, y - 54) : y + h + 54, max(0, x - 54) : x + w + 54]
            part = t[s]
            prior = covered[s] & part
            sc = Score(a[s], (field & ~m)[s], part)
            b = sc.evaluate(old[s], prior)
            log.update(baseline=b, lines=sc.n, pairs=sc.pairs, probes=sc.refs)
            if sc.n < C["min_lines"]:
                log["reason"] = "insufficient_lines"
                continue
            best = b
            answer = None
            seen = set()

            def consider(name, pixels, use, code, info):
                nonlocal best, answer
                use = use & part
                if use.sum() < max(0.20 * size, 150):
                    return
                cand = old[s].copy()
                cand[use] = pixels[use]
                valid = prior | use
                if np.array_equal(cand, old[s]) and np.array_equal(valid, prior):
                    return
                key = hashlib.sha256(cand[part].tobytes() + valid.tobytes()).digest()
                if key in seen:
                    return
                seen.add(key)
                q = sc.evaluate(cand, valid)
                why = accept(q, b, sc.n, sc.pairs)
                if code == 51 and use.sum() < 0.70 * size:
                    why = "fragmented_transfer"
                if code == 51 and q["detail"] < 0.70:
                    why = "soft_transfer"
                trial = dict(
                    name=name,
                    code=code,
                    area=int(use.sum()),
                    metrics=q,
                    gate=why,
                    evidence=info,
                )
                log["trials"].append(trial)
                if why == "eligible" and q["score"] > best["score"]:
                    best = q
                    answer = (name, cand, use, code)

            fix = register(sc, old[s], prior)
            if fix:
                pix, use, meta = fix
                consider("line_registration", pix, use, 52, meta)
            if not multi:
                for name, pred, avail in archive(path, r):
                    # Never resurrect a previously withheld or unapproved region.
                    use = avail[s] & prior
                    if use.sum() >= C["min_overlap"] * size:
                        consider(name, pred[s], use, 50, {})
            donors = []
            for name, roi, take, patch, info in proposals(a, m, field, t, face, i > 1):
                use = np.zeros_like(t)
                use[roi] = take
                if use.sum() < 0.20 * size:
                    continue
                pic = a.copy()
                pic[roi][take] = patch[take]
                if (
                    i == 1
                    and max(face["rectified_size"]) > 2.1 * min(face["rectified_size"])
                    and len(donors) < 5
                ):
                    donors.append((name, pic, use, info["correlation"]))
                consider(name, pic[s], use[s], 51, info)
                if (
                    0.25 * size < use.sum() < 0.95 * size
                    and b["coverage"] == 1.0
                    and size < 150000
                ):
                    region = cut(part, old[s], pic[s], use[s])
                    consider(name + "_seam", pic[s], region, 54, info)
            if donors:
                for pic, use, meta in repeats(a, m, t, field, face, donors):
                    consider("repeated_diamond", pic[s], use[s], 55, meta)
            if answer is not None and answer[3] != 52:
                name, cand, use, code = answer
                fix = register(sc, cand, prior | use)
                if fix:
                    pix, region, meta = fix
                    fused = cand.copy()
                    fused[region] = pix[region]
                    consider(name + "+registration", fused, use | region, 53, meta)
            log["winner"] = best
            if answer is None:
                log["reason"] = "no_safe_gain"
                continue
            name, cand, use, code = answer
            change = use & ((cand != old[s]).any(2) | ~prior)
            out[s][change] = cand[change]
            src[s][change] = code
            route[s][change] = 142
            log.update(
                selected=name, changed=int(change.sum()), reason="higher_geometry_score"
            )
    return out, src, route, logs
