"""Rescue bounded gaps on a verified plane. No photographic reference is read."""

import cv2 as cv
import numpy as np
from engine2110.edges import bridge
from engine2190.patch import patch, quilt
from engine2150.transfer import render_face
from engine210.pipeline import require


def fringe(a, m, r):
    # A JPEG edge may retain chroma even when the intensity is almost zero.
    # Require a long, flat, axis-aligned run next to the opaque mask. Do not
    # grow iteratively, nor use the recovered band to seed another expansion.
    gray = cv.cvtColor(a, cv.COLOR_BGR2GRAY)
    extra = np.zeros_like(m)
    for axis in (0, 1):
        for step in (1, -1):
            inward = np.roll(m, step, axis)
            outer = np.roll(gray, -step, axis)
            candidate = (
                ~r
                & inward
                & (gray <= 23)
                & (a.max(2) <= 52)
                & (outer.astype(float) > 1.6 * gray + 4)
            )
            candidate[:3] = candidate[-3:] = False
            candidate[:, :3] = candidate[:, -3:] = False
            shape = (19, 1) if axis == 0 else (1, 19)
            support = cv.boxFilter(candidate.astype("f"), -1, shape, normalize=False)
            lines = cv.boxFilter((~m & inward).astype("f"), -1, shape, normalize=False)
            extra |= candidate & (support >= 6) & (lines >= 9)
    return r | extra


def rim(pred, ids, m, r):
    # Bridge uses endpoint pairs up to five pixels away. Unresolved cores
    # must never be treated as valid endpoints or exported as repaired edges.
    gap = m & (ids == 0)
    unsafe = cv.dilate(np.uint8(gap), np.ones((13, 13), "uint8")) > 0
    edge = r & ~m & ~unsafe
    out = pred.copy()
    if edge.any():
        out[edge] = bridge(pred, m, r)[edge]
        ids[edge] = 1110
    out[r & (ids == 0)] = 127
    return out


def continuity(out, region, r):
    # Compare only contacts against intact neighbours. Require a robust
    # reduction in discontinuity and protect independent complete components.
    vals = []
    for axis in (0, 1):
        for step in (1, -1):
            known = ~np.roll(r, step, axis)
            edge = region & known
            if axis == 0:
                edge[[0, -1]] = False
            else:
                edge[:, [0, -1]] = False
            if edge.any():
                y, x = np.where(edge)
                z = out[y - step * (axis == 0), x - step * (axis == 1)]
                vals.append(np.minimum(120, abs(out[edge].astype("f") - z)).mean(1))
    if not vals or sum(map(len, vals)) < 80:
        return None
    return float(np.mean(np.concatenate(vals)))


def complete(s, m, r, q, pred, ids, log, render=render_face):
    # Never overwrite an already complete component or reduce coverage.
    src = ids.copy()
    out = rim(pred, src, m, r)
    target = r & (src == 0)
    log["before"] = int(target.sum())
    if not target.any() or q is None:
        return out, src
    try:
        values, codes, metrics = render(s, r, q, r, True)
        evidence = metrics["validation"]
        log["validation"] = evidence
        supported = [
            1501 + i
            for i, k in enumerate(
                ("90", "180", "270", "flip", "flip90", "flip180", "flip270")
            )
            if evidence.get(k, {}).get("correlation", 0) >= 0.60
            and evidence[k]["visible_patches"] >= 20
        ]
        take = target[r] & np.isin(codes, supported)
        if len(supported) >= 2 and take.any():
            y, x = np.where(r)
            dest = y[take], x[take]
            out[dest], src[dest] = values[take], codes[take]
            log["repeat_pixels"] = int(take.sum())
            # Reconsider a whole damaged component only with dense local
            # support, and only if a validated symmetry improves its seams.
            strong = [
                1501 + i
                for i, k in enumerate(
                    ("90", "180", "270", "flip", "flip90", "flip180", "flip270")
                )
                if evidence.get(k, {}).get("correlation", 0) >= 0.64
                and evidence[k]["visible_patches"] >= 50
            ]
            valid = np.zeros_like(r)
            valid[r] = np.isin(codes, strong)
            alt = out.copy()
            alt[valid] = values[valid[r]]
            n, cc = cv.connectedComponents(np.uint8(r))
            for k in range(1, n):
                region = cc == k
                if not (region & m & (ids == 0)).any() or valid[region].mean() < 0.95:
                    continue
                old = continuity(out, region & valid, r)
                new = continuity(alt, region & valid, r)
                if old is None or new is None:
                    continue
                use = new < 0.90 * old and new + 2 < old
                log.setdefault("seams", []).append(
                    dict(before=old, proposed=new, selected=use)
                )
                if use:
                    change = region & valid
                    out[change] = alt[change]
                    src[change] = codes[change[r]]
    except (ValueError, cv.error, np.linalg.LinAlgError) as err:
        log["symmetry_error"] = str(err)
    gap = r & (src == 0)
    n, labels, stats, _ = cv.connectedComponentsWithStats(np.uint8(gap))
    log["regions"] = []
    # Apply the patch cap per connected void. Sampling is always restricted
    # to the original, redacted plane. The composite only provides context.
    budget = int(0.02 * r.sum())
    if n <= 13 and gap.sum() <= budget:
        for i in range(1, n):
            hole = labels == i
            rec = {"pixels": int(stats[i, 4])}
            log["regions"].append(rec)
            if (
                cv.dilate(np.uint8(hole), np.ones((15, 15), "uint8")).astype(bool)
                & gap
                & ~hole
            ).any():
                rec["reason"] = "Adjacent gaps"
                continue
            try:
                try:
                    val, _ = patch(s, r, q, hole, out, rec)
                    code = 1901
                except ValueError as ex:
                    rec["patch_error"] = str(ex)
                    val = quilt(s, r, q, hole, out, rec)
                    code = 1904
                require(
                    val.shape == (int(hole.sum()), 3) and val.dtype == np.uint8,
                    "Invalid patch",
                )
                out[hole] = val
                src[hole] = code
            except (ValueError, cv.error, np.linalg.LinAlgError) as err:
                rec["reason"] = str(err)
    return out, src
