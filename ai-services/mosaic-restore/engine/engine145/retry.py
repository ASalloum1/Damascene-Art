"""Re-validate alternatives for a previously withheld transfer, never use a filled pixel as a donor."""

import json, hashlib
from pathlib import Path
import cv2 as cv, numpy as np
from engine142.score import Score
from engine142.selector import accept, polygon
from engine142.candidates import proposals as symmetric
from engine143.fusion import proposals, rectified
from engine144.local_audit144 import fragments, decide
from auto_rotation import native
from refine_rotation import CONFIG
from .interface import seam_match, seam_error

C = json.loads(Path(__file__).with_name("policy.json").read_text())


def alternatives(a, m, field, face, t, s, planes, choice, log, lost):
    # Every candidate is evaluated against the current unresolved footprint.
    H, hp, ok, warp = planes
    w, h = face["rectified_size"]
    cfg = json.loads(CONFIG.read_text())
    cfg["maximum_color_grid_side"] = 190

    def crop(roi, take, pic):
        sub = np.s_[
            s[0].start - roi[0].start : s[0].start - roi[0].start + t[s].shape[0],
            s[1].start - roi[1].start : s[1].start - roi[1].start + t[s].shape[1],
        ]
        return pic[sub], take[sub]

    # Repeat the search around the actual withheld fragment. All other
    # damage remains excluded from the visible comparison ring.
    for prefix, target in [("local", t[s]), ("focus", lost)]:
        if prefix == "focus" and target.sum() > 0.94 * t[s].sum():
            continue
        group = dict(tested=0)
        for name, pic, take, ids in proposals(
            a, m, field, s, target, H, hp, ok, warp, w / h, group
        ):
            if ids[0] > C["max_local"]:
                continue
            donors = [group["donors"][i - 1] for i in ids]
            if min(d["correlation"] for d in donors) < C["min_rim"]:
                continue
            info = dict(donors=donors)
            if name != choice or prefix == "focus":
                yield prefix + "_" + name, pic, take, info
            if len(ids) > 1:
                continue
            K = np.float64(donors[0]["source_to_image"])
            roi, valid, fixed, meta = native(a, m, field, t, K, cfg)
            corr = meta["correlation"][int(meta["alignment_used"])] or 0
            if corr < C["min_rim"] or not (
                meta["alignment_used"] or meta["color_used"] or meta["cubic_pixels"]
            ):
                continue
            fixed, valid = crop(roi, valid, fixed)
            yield "refined_" + prefix + "_" + name, fixed, valid & take, dict(
                **info, native=meta
            )
        log[prefix + "_tested"] = group["tested"]
    for name, roi, take, pic, info in symmetric(a, m, field, t, face, False):
        if info["correlation"] < C["min_rim"]:
            continue
        pix, take = crop(roi, take, pic)
        yield "sym_" + name, pix, take, info


def retry(a, m, old, src, route, withheld, r):
    a = a.copy()
    a[m] = 127
    out = old.copy()
    ids = src.copy()
    result = route.copy()
    logs = []
    if not withheld.any():
        return out, ids, result, logs
    if (
        np.any(withheld & (~m | (route > 0)))
        or int(withheld.sum()) != r["withheld144"]
        or r["mode"] == "separate"
    ):
        raise ValueError("Unsafe retry footprint")
    face = r["lid137"]
    field = polygon(m.shape, face["corners"])
    known = field & ~m
    planes = rectified(a, field, m, face)
    _, labels, stats, _ = cv.connectedComponentsWithStats(np.uint8(m))
    for j, (x, y, w, h, size) in enumerate(stats[1:].tolist(), 1):
        s = np.s_[max(0, y - 54) : y + h + 54, max(0, x - 54) : x + w + 54]
        t = labels == j
        part = t[s]
        prior = part & (route[s] > 0)
        pending = part & field[s] & ~prior
        lost = withheld[s] & part
        if not lost.any():
            continue
        choice = next(
            g["selected"] for g in r["local143"]["regions"] if g["component"] == j
        )
        log = dict(
            component=j,
            withheld=int(lost.sum()),
            prior_choice=choice,
            trials=[],
            selected="none",
            added=0,
        )
        logs.append(log)
        if lost.sum() < C["min_pixels"]:
            continue
        local_face = dict(
            lid137=dict(
                corners=(
                    np.float64(face["corners"]) - [s[1].start, s[0].start]
                ).tolist()
            )
        )
        score = Score(a[s], known[s], part)
        baseline = score.evaluate(old[s], prior)
        log.update(baseline=baseline, lines=score.n)
        best = baseline["score"]
        answer = None
        seen = set()
        cv.setRNGSeed(0)
        for name, pic, valid, meta in alternatives(
            a, m, field, face, t, s, planes, choice, log, lost
        ):
            use = valid & pending
            if (use & lost).sum() < max(
                24, C["min_revisit"] * lost.sum()
            ) or use.sum() < C["min_pixels"]:
                continue
            key = hashlib.sha256(use.tobytes() + pic[use].tobytes()).digest()
            if key in seen:
                continue
            seen.add(key)
            # Quarantine interface conflicts, retaining only parts that can
            # pass a fresh geometric audit without the disputed junction.
            pic, valid, adjust = seam_match(pic, valid, prior, old[s], use)
            before_trim = int(use.sum())
            contact = (
                cv.dilate(np.uint8(use), np.ones((3, 3), "uint8")).astype(bool) & prior
            )
            if contact.any():
                delta = seam_error(pic, valid, old[s], contact)
                adjust["cost"] = float(delta[contact].mean())
                # Only isolate extended conflicts; individual high-contrast
                # edges are tested separately by the directed probes.
                mean = cv.boxFilter(
                    delta * contact, -1, (11, 11), normalize=False
                ) / np.maximum(
                    1, cv.boxFilter(contact.astype("f"), -1, (11, 11), normalize=False)
                )
                bad = (
                    contact
                    & (mean > C["max_seam"])
                    & (delta[contact].mean() > C["max_seam"])
                )
                use &= cv.dilate(np.uint8(bad), np.ones((11, 11), "uint8")) == 0
            cand = old[s].copy()
            cand[use] = pic[use]
            accepted = np.zeros_like(use)
            decisions = []
            for sub, frag, g in fragments(m[s], cand, np.uint8(use) * 143, local_face):
                why = decide(g)
                decisions.append(dict(decision=why, **g))
                if why == "accepted":
                    accepted[sub] |= frag
            trial = dict(
                name=name,
                seam_adjust=adjust,
                trimmed=before_trim - int(use.sum()),
                pixels=int(use.sum()),
                fragments=decisions,
                accepted=int(accepted.sum()),
                reason="join",
                evidence=meta,
            )
            log["trials"].append(trial)
            if (accepted & lost).sum() < max(24, C["min_revisit"] * lost.sum()):
                continue
            use = accepted
            seam = (
                cv.dilate(np.uint8(use), np.ones((3, 3), "uint8")).astype(bool) & prior
            )
            if seam.any():
                overlap = seam & valid
                if (
                    overlap.sum() < 0.8 * seam.sum()
                    or delta[overlap].mean() > C["max_seam"]
                ):
                    trial["reason"] = "seam"
                    continue
            cand = old[s].copy()
            cand[use] = pic[use]
            metrics = score.evaluate(cand, prior | use)
            gate = accept(metrics, baseline, score.n, score.pairs)
            if metrics["detail"] < C["min_material_detail"]:
                gate = "soft"
            trial.update(metrics=metrics, reason=gate)
            if gate == "eligible" and metrics["score"] > best:
                best = metrics["score"]
                answer = (name, cand, use)
        if answer:
            name, cand, use = answer
            out[s][use] = cand[use]
            result[s][use] = 145
            ids[s][use] = dict(sym=58, local=59, refined=60, focus=61)[
                name.split("_")[0]
            ]
            log.update(
                selected=name, added=int(use.sum()), recovered=int((use & lost).sum())
            )
    return out, ids, result, logs
