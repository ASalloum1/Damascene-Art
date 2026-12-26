import cv2 as cv, numpy as np
from .align import refine, normcorr, register_edge
from .detect import cfg, peaks, families, window
from .fusion import quilt


def attempt(photo, g, valid, zone, shift, count, detail):
    spacing = float(np.linalg.norm(shift))
    dist = cv.distanceTransform(np.uint8(~zone), cv.DIST_L2, 5)
    x, y, w, h = cv.boundingRect(np.uint8(zone))
    pad = int(max(20, 0.27 * spacing))
    target = np.s_[
        max(0, y - pad) : min(g.shape[0], y + h + pad),
        max(0, x - pad) : min(g.shape[1], x + w + pad),
    ]
    z = zone[target]
    obs = photo[target]
    yy, xx = np.mgrid[target]
    angle = np.arctan2(yy - y - h / 2, xx - x - w / 2)
    sectors = np.floor((angle + np.pi) * (12 / (2 * np.pi))).astype(int) % 12
    ring = (
        valid[target]
        & (dist[target] > 0)
        & (dist[target] <= np.clip(0.09 * spacing, 5, 14))
    )
    if ring.sum() < 120:
        return
    projections = []
    detail["shifts"] = []
    allowed = cv.erode(
        valid.astype("uint8"),
        np.ones((5, 5), "uint8"),
        borderType=cv.BORDER_CONSTANT,
        borderValue=0,
    )
    for k in range(1, count + 1):
        for sign in (-1, 1):
            sub = {"step": sign * k}
            detail["shifts"].append(sub)
            field = refine(g, valid, zone, dist, spacing, shift * k * sign, target, sub)
            if field is None:
                continue
            ok = cv.remap(allowed, field, None, cv.INTER_NEAREST) > 0
            test = ok & ring
            if test.sum() < 0.11 * ring.sum():
                continue
            rgb = cv.remap(photo, field, None, cv.INTER_CUBIC)
            gray = cv.cvtColor(rgb, cv.COLOR_BGR2GRAY)
            # Ignore a narrow margin so Gaussian smoothing cannot mix in the hidden pixels.
            sigma = float(np.clip(0.017 * spacing, 0.9, 1.5))

            def filtered(gray):
                return cv.GaussianBlur(gray, (7, 7), sigma)

            measured = filtered(gray)
            baseline = filtered(g[target])
            test = (
                test
                & (dist[target] > 4)
                & (cv.erode(ok.astype("uint8"), np.ones((7, 7), "uint8")) > 0)
            )
            # Held-out boundary: require local agreement in multiple distinct directions.
            support = np.zeros_like(ring)
            scores = []
            for j in range(12):
                m = test & (sectors == j)
                if m.sum() < max(26, 0.016 * ring.sum()):
                    continue
                a, b = baseline[m], measured[m]
                score = normcorr(a, b)
                if min(a.std(), b.std()) > 18 and score >= cfg["min_validation_corr"]:
                    support[m] = True
                    scores.append(j)
            sub.update(
                sectors=scores,
                ring_corr=round(normcorr(g[target][test], gray[test]), 3),
            )
            inner = False
            if k > 1:
                prev = next((p for p in projections if p[5] == sign * (k - 1)), None)
                if prev is None:
                    continue
                overlap = (
                    cv.distanceTransform(z.astype("uint8"), cv.DIST_L2, 5)
                    > 0.40 * spacing
                ) & (cv.erode(np.uint8(ok & prev[1]), np.ones((7, 7), "uint8")) > 0)
                t = filtered(cv.cvtColor(prev[0], cv.COLOR_BGR2GRAY))
                cell = int(np.clip(0.25 * spacing, 16, 56))
                agreements = np.zeros_like(overlap)
                for j0 in range(0, t.shape[0], cell):
                    for i0 in range(0, t.shape[1], cell):
                        sl = np.s_[j0 : j0 + cell, i0 : i0 + cell]
                        v = overlap[sl]
                        if (
                            v.sum() >= cell * cell * 0.23
                            and normcorr(t[sl][v], measured[sl][v])
                            >= cfg["min_validation_corr"]
                        ):
                            agreements[sl] = v
                cc = normcorr(t[overlap], measured[overlap])
                sub["agreement_pixels"] = int(agreements.sum())
                sub["overlap"] = round(float(overlap.sum() / z.sum()), 3)
                sub["repeat_corr"] = round(cc, 4)
                if (
                    agreements.sum() < max(2 * cell * cell, 0.3 * overlap.sum())
                    or cc < 0.4
                ):
                    continue
                overlap = agreements
                inner = True
            elif (
                sub["ring_corr"] < 0.45
                or len(scores) < 2
                or support.sum() < 0.08 * ring.sum()
            ):
                continue
            if k == 1:
                field, rgb, ok = register_edge(
                    photo, allowed, field, rgb, ok, obs, valid[target], z, spacing, sub
                )
                support &= ok
                if not support.any():
                    continue
            else:
                # Match gaps between short shifts before compositing the longer shifts.
                fixed = obs.copy()
                seen = valid[target].copy()
                for prev_rgb, avail, _, _, _, step in projections:
                    if abs(step) >= k:
                        continue
                    new = z & avail & ~seen
                    fixed[new] = prev_rgb[new]
                    seen |= new
                field, rgb, ok = register_edge(
                    photo, allowed, field, rgb, ok, fixed, seen, z & ~seen, spacing, sub
                )
                overlap &= ok
                if not overlap.any():
                    continue
            # One robust tone offset for a whole tile, bounded to protect contrast.
            if inner:
                support = prev[4]
                change = np.clip(
                    np.median(prev[0][overlap].astype("f") - rgb[overlap], axis=0),
                    -18,
                    18,
                )
            else:
                change = np.clip(
                    np.median(obs[support].astype("f") - rgb[support], axis=0), -18, 18
                )
            rgb = np.uint8(np.clip(rgb.astype("f") + change, 0, 255))
            d = cv.distanceTransform(np.uint8(~support), cv.DIST_L2, 5)
            cost = 4 * k + 3 * d / spacing
            if inner:
                cost += 75 * np.maximum(
                    0,
                    1
                    - cv.distanceTransform(z.astype("uint8"), cv.DIST_L2, 5)
                    / (0.3 * spacing),
                )
            cost += 8 * np.maximum(
                0, 1 - cv.distanceTransform(np.uint8(ok), cv.DIST_L2, 5) / 9
            )
            projections.append((rgb, ok, cost, field, support, sign * k))
    if not projections:
        return
    visible = np.logical_or.reduce([p[4] for p in projections])
    union = np.logical_or.reduce([p[1] for p in projections])
    detail.update(
        support=float(visible.sum() / (ring & (dist[target] > 4)).sum()),
        sector_count=len(np.unique(sectors[visible])),
        donors=[q[5] for q in projections],
        missing=int((z & ~union).sum()),
    )
    if (
        detail["support"] < cfg["min_support_fraction"]
        or detail["sector_count"] < cfg["min_angular_sectors"]
        or detail["missing"]
        or not {-1, 1}.issubset(detail["donors"])
    ):
        return
    colors, ids, maps = quilt([p[:4] for p in projections], z, obs)
    if not (ids[z] > 0).all():
        return
    return target, colors, ids, maps


def propose(photo, mask, zone, meta):
    photo = photo.copy()
    photo[mask] = 127
    roi, g, valid, z, span = window(photo, mask, zone)
    ps = peaks(g, valid, z, span)
    meta["peaks"] = [(round(s, 3), v.round(2).tolist()) for s, v in ps[:6]]
    meta["attempts"] = []
    for shift, score, harmonic, count in families(ps, z):
        detail = dict(period=shift.tolist(), score=score, harmonic=harmonic)
        meta["attempts"].append(detail)
        ans = attempt(photo[roi], g, valid, z, shift, count, detail)
        if ans is not None:
            target, rgb, ids, maps = ans
            maps += np.array([roi[1].start, roi[0].start])
            return roi, target, rgb, ids, maps
        if len(meta["attempts"]) >= 3:
            break
