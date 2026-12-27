"""Rotational evidence per annulus. Never use a repaired pixel as a matching observation."""

from pathlib import Path
import json
import cv2 as cv
import numpy as np
from auto_symmetry import prepare, features, polar, compare, SAMPLES
from auto_center import polar_grid

CFG = json.loads(Path(__file__).with_name("settings.json").read_text())


def windows(feat, valid, center, basis, cfg=CFG):
    r = np.arange(cfg["last_radius"] + 1, dtype=np.float32)
    signal, ok = polar(feat, np.float32(valid), center, basis, r)
    width = cfg["window"]
    starts = np.arange(12, len(r) - width + 1, cfg["stride"])
    # Fit and check on disjoint radii. Two different control angles must both be weaker.
    cache = {}

    def stat(j):
        if j in cache:
            return cache[j]
        stats = compare(signal, ok, j)

        def totals(which):
            s = np.vstack((np.zeros((1, 3)), (stats * which[:, None]).cumsum(0)))
            a, b, c = (s[starts + width] - s[starts]).T
            return np.where((b > 0.018 * c) & (c >= 40), a / np.maximum(b, 0.001), -1), c

        train, c1 = totals(r % 2 == 0)
        check, c2 = totals(r % 2 == 1)
        cache[j] = train, check, c1 + c2
        return cache[j]

    rows = []
    for n in cfg["orders"]:
        step = SAMPLES // n
        fit, check, count = stat(step)
        control = [stat(step + j) for j in [-6, 6]]
        margin = np.minimum(
            fit - np.maximum(control[0][0], control[1][0]),
            check - np.maximum(control[0][1], control[1][1]),
        )
        match = ok & np.roll(ok, step, axis=1)
        for i in np.flatnonzero(
            (count >= cfg["min_pairs"])
            & (np.minimum(fit, check) >= cfg["min_repeat"])
            & (margin >= cfg["min_contrast_margin"])
        ):
            t = int(starts[i])
            sectors = int((match[t : t + width].reshape(width, n, step).sum((0, 2)) > 12).sum())
            if sectors < min(n, cfg["min_sectors"]):
                continue
            others = []
            for j in range(2, n // 2 + 1):
                f, c, v = stat(j * step)
                if v[i] >= 100:
                    others.append(float(min(f[i], c[i])))
            if n > 3 and (not others or np.median(others) < cfg["min_secondary"]):
                continue
            rows.append(
                dict(
                    order=n,
                    lo=t,
                    hi=t + width - 1,
                    fit=round(float(fit[i]), 4),
                    check=round(float(check[i]), 4),
                    pairs=int(count[i]),
                    sectors=sectors,
                    margin=round(float(margin[i]), 4),
                    secondary=round(float(np.median(others)), 4) if others else None,
                )
            )
    return rows


def analyze(photo, mask, pending, rr, cfg=CFG):
    sym = rr["symmetry"]
    if rr["face"]["status"] != "detected" or sym["status"] != "detected":
        return dict(reason="unverified_plane", bands=[])
    plane = np.array(sym["plane_px"])
    im, ok, T = prepare(photo, mask, rr["face"])
    mapping = T @ plane
    mapping /= mapping[2, 2]
    feat, valid = features(im, ok, 0.92)
    rows = windows(feat, valid, mapping[:2, 2], mapping[:2, :2], cfg)

    def quality(b):
        return min(b["fit"], b["check"]) + 0.035 * min(1, b["pairs"] / 1200)

    def pick(options):
        if not options:
            return None
        high = max(map(quality, options))
        return max(
            [b for b in options if quality(b) >= high - 0.055],
            key=lambda b: (b["order"], quality(b)),
        )

    x, y = np.rint(sym["center_xy"]).astype(int)
    # Determine the boundary of only the remaining, connected hole, not its bounding box.
    coords, r = polar_grid(plane, 12, 80, cfg["last_radius"])
    gap = cv.remap(np.float32(pending), coords, None, cv.INTER_LINEAR) > 0.5
    radii = r[np.argmax(~gap, axis=0)]
    radii[gap.all(0)] = r[-1]
    lo, median, hi = np.percentile(radii, [3, 50, 97])
    out = dict(
        global_order=sym["order"],
        frame=pick([b for b in rows if b["lo"] >= 108]),
        bands=rows,
        gap=[float(lo), float(median), float(hi)],
        center_xy=sym["center_xy"],
    )

    def refuse(reason):
        return dict(out, reason=reason)

    if not pending[y, x]:
        return refuse("center_already_resolved")
    if lo < cfg["min_gap"] or hi > lo * cfg["max_spread"]:
        return refuse("insufficient_bounded_gap")
    inner = [
        b
        for b in rows
        if b["order"] in (8, 10, 12, 16) and lo - 8 <= b["lo"] <= lo * cfg["max_inner_start"] + 2
    ]
    best = pick(inner)
    if not best:
        return refuse("no_supported_inner_order")
    if any(
        b["order"] != best["order"]
        and abs(quality(b) - quality(best)) < 0.055
        and max(b["order"], best["order"]) % min(b["order"], best["order"])
        for b in inner
    ):
        return refuse("ambiguous_inner_order")
    return dict(out, inner=best, reason=None)
