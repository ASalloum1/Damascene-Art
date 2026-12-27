"""Rank by visible continuation, structural support, texture and seam quality."""

import cv2 as cv
import numpy as np
from .candidates import CFG, D, R, STEP, cap_fit, strip_fit, radial
from .plane import project, require
from .render import facets, planks


def similarity(a, b):
    if len(a) < 16 or min(a.std(), b.std()) < 4:
        return 0.0
    return float(np.clip(np.corrcoef(a, b)[0, 1], 0, 1))


def rank(im, observed, known, loss, zone, x, y, fit, family, missing):
    g = cv.cvtColor(im, 6).astype("f")
    ref = cv.cvtColor(observed, 6).astype("f")
    radius = fit["radius"]
    radial_d = np.hypot(x, y)
    ring = loss & zone & (cv.distanceTransform(np.uint8(loss), 2, 3) < 10)
    # At the border, compare the cost of the new transition with normal
    # transitions on intact wood. Do not equate smoothness with correctness.
    jumps = []
    for axis in (0, 1):
        for s in (-6, 6):
            valid = ring & np.roll(known, s, axis)
            if valid.any():
                jumps.extend(np.abs(g[valid] - np.roll(ref, s, axis)[valid]))
    seam = 1 - min(1, float(np.mean(jumps)) / 85) if jumps else 0.5
    k = len(x) // 2
    for_sym = zone & loss & (radial_d > 0.36 * radius)
    sym = []
    for angle in (90, 180, 270):
        a = np.rot90(g, angle // 90)
        sym.append(similarity(g[for_sym], a[for_sym]))
    # Check that the inferred strip trajectories (or points of the surrounding
    # kites) are present. Only unmasked rays were used to fit these features.
    if family == "strips":
        rhos = np.arange(1.14 * radius, 3.37 * radius, 2)
        tau = np.linspace(-radius, radius, 94)
        i, j = np.meshgrid(rhos, tau)
        votes = []
        for t in fit["phase"] + np.arange(8) * STEP:
            u = np.rint(k + i * np.cos(t) - j * np.sin(t)).astype(int)
            v = np.rint(k + i * np.sin(t) + j * np.cos(t)).astype(int)
            awake = known[v, u]
            val = ref[v, u]
            for side in (slice(0, 22), slice(-22, None)):
                ok = awake[side].all(0)
                bad = loss[v, u][side].mean(0) > 0.7
                if ok.sum() < 4 or bad.sum() < 3:
                    continue
                template = np.median(val[side][:, ok], axis=1)
                lines = g[v, u][side][:, bad]
                if template.std() < 20:
                    continue
                votes.append(np.mean([similarity(template, l) for l in lines.T]))
        support = float(np.mean(votes)) if votes else 0
    else:
        u, v = radial(x - fit["cx"], y - fit["cy"], fit["phase"])
        domain = loss & (u > radius * 0.93) & (u < radius * 1.32)
        bright = domain & (np.abs(v) < (u - radius) * fit["slope"] - 4)
        dark = domain & (np.abs(v) > (u - radius) * fit["slope"] + 4)
        support = (
            float(np.clip((g[bright].mean() - g[dark].mean()) / 128, 0, 1))
            if bright.any() and dark.any()
            else 0.0
        )
    # Check colour differences near intact edges of the central insert.
    core = (radial_d < 0.88 * radius) & loss
    richness = min(1, float(g[core].std()) / 48) if core.any() else 0.0
    gap = float((missing & zone).sum() / max(1, (zone & loss).sum()))
    score = (
        0.36 * support
        + 0.23 * np.mean(sym)
        + 0.25 * seam
        + 0.16 * richness
        - min(0.5, gap * 2)
    )
    return dict(
        score=float(score),
        continuation=support,
        rotation=float(np.mean(sym)),
        seam=seam,
        contrast=richness,
        gap=gap,
    )


def choose(obs, m, lid, baseline, ids, preview=None):
    H, scores = project(obs, lid, lid)
    T = H @ np.array([[1 / R, 0, -D / R], [0, 1 / R, -D / R], [0, 0, 1]])

    def warp(a, mode=1):
        return cv.warpPerspective(
            a, T, (D * 2 + 1,) * 2, flags=cv.WARP_INVERSE_MAP | mode
        )

    img = warp(obs)
    known = warp(np.float32(~m)) > 0.999
    known = cv.erode(np.uint8(known), np.ones((7, 7), np.uint8)) > 0
    require(
        cv.distanceTransform(np.uint8(~known), 2, 3)[D, D] < CFG["max_hidden_radius"],
        "Inadequate surrounding evidence",
    )
    fit = strip_fit(img, known)
    if fit:
        family = "strips"
        span = 370
    else:
        fit = cap_fit(img, known)
        require(fit is not None, "No fitted spokes or kites")
        family = "kites"
        span = 210
    roi = np.s_[D - span : D + span + 1, D - span : D + span + 1]
    y, x = np.mgrid[-span : span + 1, -span : span + 1]
    orig = img[roi]
    visible = known[roi]
    loss = warp(np.uint8(lid), 0)[roi] > 0
    old = warp(baseline)[roi]
    missing = (warp(np.uint8(ids == 0), 0)[roi] > 0) & loss
    radius = fit["radius"]
    rr = np.hypot(x - fit.get("cx", 0), y - fit.get("cy", 0))
    zone = rr < (min(3.21 * radius, span - 5) if family == "strips" else 1.41 * radius)
    touch = loss & zone
    require(touch.sum() > 100, "No central region")
    if family == "strips":
        require(
            not (loss & (np.abs(rr - 3.21 * radius) < 3)).any(),
            "Band exits the supported circle",
        )
    else:
        require(
            not (missing & (rr > 1.17 * radius) & zone).any(), "Unknown edge of center"
        )
    log = dict(
        family=family, fit=fit, order_score=scores[8], center=H[:2, 2], candidates={}
    )
    best = None

    def consider(name, trial, missing_pixels):
        nonlocal best
        value = rank(
            trial, orig, visible, loss, zone, x, y, fit, family, missing_pixels
        )
        log["candidates"][name] = value
        if preview is not None:
            preview(name, trial)
        if best is None or value["score"] > best[0]:
            best = (value["score"], name, trial)

    consider("v2.8", old, missing)
    handed = {}
    if family == "strips":
        # Compare competing occlusions *outside* the mask, where their
        # predictions disagree near the paired strokes. Ignore common wood.
        rails = {s: planks(img, known, x, y, fit, s, 0) for s in (1, -1)}
        test = (
            visible
            & (rr > 1.3 * radius)
            & (rr < 2.8 * radius)
            & (np.max(abs(rails[1] - rails[-1]), 2) > 55)
        )
        require(test.sum() > 80, "Ambiguous over/under evidence")
        for s in rails:
            handed[s] = float(
                np.mean(np.minimum(120, abs(rails[s][test] - orig[test])))
            )
        log["occlusion_error"] = handed
        require(abs(handed[1] - handed[-1]) > 4, "No supported weaving direction")
    for sign in [min(handed, key=handed.get)] if handed else [1]:
        for variant in range(3):
            if family == "strips":
                model = planks(img, known, x, y, fit, sign, variant)
                weight = 1.0
            else:
                model = facets(img, known, x, y, fit, variant)
                weight = np.clip((1.41 - rr / radius) / 0.2, 0, 1)[..., None]
            model = cv.GaussianBlur(model.astype("f"), (0, 0), 1.2)
            trial = old.copy()
            trial[touch] = np.clip(
                np.rint(weight * model + (1 - weight) * old), 0, 255
            ).astype("uint8")[touch]
            consider(f"{family}_{sign}_{variant}", trial, np.zeros_like(missing))
    score, name, candidate = best
    base = log["candidates"]["v2.8"]["score"]
    if (
        score < base + CFG["keep_margin"]
        or score < 0.53
        or log["candidates"][name]["continuation"] < 0.35
    ):
        log.update(selected="v2.8", reason="insufficient_gain")
        return baseline.copy(), ids.copy(), log
    log.update(selected=name, reason="visible_structure_and_join_score")
    # Only resample the accepted portion. Clamp sampling to candidate pixels
    # at mask edges so ringing never copies a grey hidden value.
    yy, xx = np.where(lid)
    pt = (
        cv.perspectiveTransform(
            np.float32(np.c_[xx, yy]).reshape(1, -1, 2), np.linalg.inv(T)
        )[0]
        - D
    )
    r = np.hypot(pt[:, 0] - fit.get("cx", 0), pt[:, 1] - fit.get("cy", 0))
    valid = r < (min(3.21 * radius, span - 5) if family == "strips" else 1.41 * radius)
    yi, xi = yy[valid], xx[valid]
    q = np.float32(pt[valid] + span).reshape(-1, 1, 2)
    chosen = np.concatenate(
        [
            cv.remap(candidate, v, None, 1)[:, 0]
            for v in np.array_split(q, 1 + len(q) // 25000)
        ]
    )
    out = baseline.copy()
    out[yi, xi] = chosen
    labels = ids.astype("uint16")
    labels[yi, xi] = 901 if family == "strips" else 902
    return out, labels, log
