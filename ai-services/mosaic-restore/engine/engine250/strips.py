"""Repair the bridge between an existing medallion and a supported outer repeat."""

import numpy as np
import cv2 as cv
from joins.cut import distance
from engine230.regional import center, auto_face
from engine210.pipeline import require, sha, write_image
import json


def angle_delta(a, b):
    return np.arctan2(np.sin(a - b), np.cos(a - b))


def xy(points, h):
    return cv.perspectiveTransform(np.float32(points).reshape(-1, 1, 2), np.float64(h))[
        :, 0
    ]


def inspect_band(photo, frame, half):
    # Evaluate independent edge fragments on both sides of the spoke.
    patch = cv.warpPerspective(
        photo, frame, (170, 170), flags=cv.WARP_INVERSE_MAP | cv.INTER_LINEAR
    )
    g = cv.cvtColor(patch, cv.COLOR_BGR2GRAY)
    lsd = cv.createLineSegmentDetector(cv.LSD_REFINE_STD).detect(g)[0]
    scores = [0.0, 0.0]
    counts = [0, 0]
    if lsd is not None:
        for x, y, u, v in lsd[:, 0]:
            if x > u:
                x, y, u, v = u, v, x, y
            if u - x < 15 or x > 99 or u < 47:
                continue
            slope = (v - y) / (u - x)
            h = y + slope * (73 - x) - 85
            if abs(slope) > 1.25 or abs(h) > half * 1.04:
                continue
            j = int(h > 0)
            span = np.clip((min(u, 121) - max(x, 20)) / 101, 0, 1)
            cross = min(np.clip((74 - x) / 32, 0, 1), np.clip((u - 74) / 32, 0, 1))
            scores[j] += float(span**2 * (0.22 + 0.78 * cross))
            if x < 55 and u > 93:
                counts[j] += 1
    return dict(
        sides=scores,
        spanning=counts,
        quality=float(min(scores) * 0.7 + sum(scores) * 0.3),
    )


def propose(old, z, mask, core, domain, valid, rr, pose):
    n = pose["order"]
    tip = pose["tip_radius"]
    unit = 2 * np.pi / n
    P = np.asarray(rr["symmetry"]["plane_px"]) @ np.diag([tip, tip, 1.0])
    yy, xx = np.where(z)
    q = xy(np.c_[xx, yy], np.linalg.inv(P))
    ang = np.arctan2(q[:, 1], q[:, 0])
    r = np.linalg.norm(q, axis=1)
    outer = np.zeros_like(z)
    outer[yy[r > 0.825], xx[r > 0.825]] = 1
    num, parts, stats, _ = cv.connectedComponentsWithStats(np.uint8(outer))
    results = []
    pred = old.copy()
    locked = distance(~core) <= 1.0
    inner = distance(z)
    # Anchor each long lobe to its nearest symmetry axis or inter-axis.
    for index in sorted(range(1, num), key=lambda j: -stats[j, 4]):
        hit = parts[yy, xx] == index
        if hit.sum() < max(70, 0.008 * z.sum()):
            continue
        axis = np.angle(np.mean(np.exp(1j * ang[hit])))
        theta = (
            pose["phase_rad"] + round((axis - pose["phase_rad"]) * 2 / unit) * unit / 2
        )
        if abs(angle_delta(theta, axis)) > 0.19 * unit:
            continue
        c, s = np.cos(theta), np.sin(theta)
        F = P @ np.float64([[c, -s, 0], [s, c, 0], [0, 0, 1]])
        uv = xy(np.c_[xx, yy], np.linalg.inv(F))
        u, v = uv.T
        half = np.tan(unit / 2)
        potential = (u > 0.275) & (u < 0.932) & (abs(v) < u * half * 1.2 + 0.092)
        window = np.zeros_like(z)
        window[yy[potential], xx[potential]] = 1
        window &= ~locked & (inner > 0) & valid
        if window.sum() < 300 or (window & np.any(pred != old, 2)).any():
            continue
        x, y, w, h = cv.boundingRect(np.uint8(window))
        x = max(0, x - 40)
        y = max(0, y - 40)
        sl = np.s_[y : y + h + 80, x : x + w + 80]
        orig = old[sl]
        pool = window[sl]
        J = np.float64([[1, 0, -x], [0, 1, -y], [0, 0, 1]])
        frame = (
            J @ F @ np.float64([[1 / 220, 0, 0.29], [0, 1 / 220, -85 / 220], [0, 0, 1]])
        )
        before = inspect_band(orig, frame, half * 136)
        event = dict(axis=float(theta), previous=before, trials=[], selected=None)
        results.append(event)
        best = 0.0

        # Match the transverse profiles on the outer side first. Use reflected
        # profiles to estimate the local axis without overwriting either side.
        def project(photo, interp):
            return cv.warpPerspective(
                photo, frame, (170, 170), flags=cv.WARP_INVERSE_MAP | interp
            )

        rect = project(orig, cv.INTER_CUBIC)
        gray = cv.cvtColor(rect, cv.COLOR_BGR2GRAY).astype("f")

        gz = cv.Sobel(gray, cv.CV_32F, 0, 1)
        opts = []
        for shift in range(-9, 10):
            y0 = 85 + shift
            span = int(min(62, half * 160))

            def sides(g, x1, x2):
                return g[y0 - span : y0, x1:x2][::-1], g[y0 + 1 : y0 + span + 1, x1:x2]

            def match(g, x1, x2):
                l, h = sides(g, x1, x2)
                if min(l.std(), h.std()) < 4:
                    return -1
                return float(np.corrcoef(l.ravel(), h.ravel())[0, 1])

            opts.append(
                (
                    match(gray, 83, 103) - 0.4 * match(gz, 83, 103) - 0.01 * abs(shift),
                    shift,
                    match(gray, 103, 114),
                )
            )
        quality, offset, verify = max(opts)
        event.update(mirror_match=quality, offset=offset, check=verify)
        y0 = 85 + offset
        ix, iy = np.meshgrid(np.arange(orig.shape[1]), np.arange(orig.shape[0]))
        ij = xy(np.c_[ix.ravel(), iy.ravel()], np.linalg.inv(frame)).reshape(
            *orig.shape[:2], 2
        )
        a, b = ij.transpose(2, 0, 1)
        support = domain & (~mask | valid) & ~core
        support = cv.erode(np.uint8(support), np.ones((5, 5), "uint8"), borderValue=0)
        scope = (a > 26) & (a < 95) & (abs(b - y0) < half * 154) & ~locked[sl]

        def energy(im):
            mono = cv.cvtColor(im, cv.COLOR_BGR2GRAY).astype("f")
            g = cv.GaussianBlur(mono, (3, 3), 0.65)
            dx = cv.Sobel(g, cv.CV_32F, 1, 0)
            dy = cv.Sobel(g, cv.CV_32F, 0, 1)
            mag = np.hypot(dx, dy)

            # Directional cancellation in a local structure tensor indicates
            # steps, competing edges or abrupt ends.
            def mean(u):
                return cv.GaussianBlur(u, (11, 11), 2.1)

            loss = mean(mag) - np.hypot(
                mean((dx * dx - dy * dy) / (mag + 1)), mean(2 * dx * dy / (mag + 1))
            )
            return float((loss + 0.045 * mag)[scope].mean())

        if scope.sum() < 100:
            continue
        prior_cost = energy(orig)
        event["energy"] = prior_cost
        # Follow strong opposing diagonal edges back to a virtual apex.
        # Estimate slope from the outer part only. Keep the two sides separate.
        if quality > 0.7 and verify > 0.35:
            vals = []
            for sign in (-1, 1):
                ts = np.arange(63, 113, dtype="f")
                offset_grid = np.arange(7, max(9, int(half * 150)), dtype="f")
                xx0, yy0 = np.meshgrid(ts, offset_grid)
                lines = []
                for slope in np.arange(-0.50, 1.21, 0.025):
                    yp = yy0 + slope * (xx0 - 86)
                    g = cv.remap(gz, xx0, np.float32(y0 + sign * yp), cv.INTER_LINEAR)
                    fit = np.abs(g.mean(1)) * np.clip(1.0 - g.std(1) / 400, 0.25, 1)
                    top = fit.argmax()
                    lines.append((float(fit[top]), float(slope), int(offset_grid[top])))
                vals.append(max(lines))
            event["ray_fits"] = vals
            if min(t[0] for t in vals) > 70 and abs(vals[0][1] - vals[1][1]) < 0.28:
                slope = sum(t[1] for t in vals) * 0.5
                middle = sum(t[2] for t in vals) * 0.5
                offsets = [0, -5, 5]
                for off, anchor_shift in (
                    (d, e) for d in offsets for e in ([0, 8, 16] if slope > 0 else [0])
                ):
                    xc = 86 + off
                    height = np.abs(b - y0)
                    side = np.sign(b - y0)
                    step = np.maximum(0, xc - a)
                    if slope > 0:
                        # Keep a visible apex and let the two strips converge.
                        projected = project(np.uint8(core[sl]), cv.INTER_NEAREST)
                        anchor = np.flatnonzero(projected[y0, :75])
                        origin = int(anchor.max()) if len(anchor) else 12
                        ang = np.clip(
                            (middle + off * slope)
                            / (max(18, xc - origin - anchor_shift)),
                            0.67 * slope,
                            slope,
                        )
                        by = height + step * ang
                    else:
                        by = height + step * slope
                    bound = middle + off * slope
                    carry = np.minimum(by, bound + 21) if slope > 0 else by
                    coords = xy(
                        np.c_[np.maximum(xc, a).ravel(), (y0 + side * carry).ravel()],
                        frame,
                    ).reshape(*orig.shape[:2], 2)
                    donor = cv.remap(orig, coords, None, cv.INTER_CUBIC)
                    safe = cv.remap(support[sl], coords, None, cv.INTER_NEAREST) > 0
                    region = (
                        pool
                        & (a < xc)
                        & safe
                        & (by > 0)
                        & ((by < bound + 31) | (slope > 0))
                        & (height < half * 155)
                    )
                    # Preserve the small interior motif beyond the inner edge.
                    weight = (
                        np.clip((bound + 27 - by) / 11, 0, 1)
                        * np.clip((by - bound + 22) / 6, 0, 1)
                        * np.clip(step / 11, 0, 1)
                    )
                    if slope > 0:
                        weight = np.clip((by - bound + 20) / 8, 0, 1) * np.clip(
                            step / 11, 0, 1
                        )
                        weight *= np.clip((half * 152 - height) / 12, 0, 1)
                    else:
                        weight *= np.clip((half * 155 - height) / 9, 0, 1)
                        # Taper the narrow end at the local axis, not at a binary step.
                        weight *= np.clip(by / 4.5, 0, 1)
                    if slope > 0:
                        # Keep original transition tones where the underlying
                        # background already agrees. Do not retain orphan edges.
                        lum0 = cv.cvtColor(orig, cv.COLOR_BGR2GRAY).astype("f")
                        lum1 = cv.cvtColor(donor, cv.COLOR_BGR2GRAY).astype("f")
                        color = np.clip((np.abs(lum0 - lum1) - 32) / 28, 0, 1)
                        background = np.clip((by - bound - 16) / 8, 0, 1)
                        weight *= 1 - background * (
                            1 - cv.dilate(color, np.ones((3, 3), np.uint8))
                        )
                        weight *= np.clip((inner[sl] - 0.5) / 5, 0, 1)
                    weight *= region
                    alt = np.rint(
                        orig + (donor.astype("f") - orig) * weight[:, :, None]
                    ).astype("uint8")
                    stats2 = inspect_band(alt, frame, half * 136)
                    smooth = energy(alt)
                    merit = (prior_cost - smooth) / max(prior_cost, 1) + 0.13 * (
                        stats2["quality"] - before["quality"]
                    )
                    border = region & (inner[sl] < 2.5) & (weight > 0.15)
                    delta = 0.0
                    if border.any():

                        def boundary(im):
                            return float(
                                np.mean(
                                    np.abs(cv.Laplacian(im.astype("f"), cv.CV_32F))[
                                        border
                                    ]
                                )
                            )

                        delta = boundary(alt) - boundary(orig)
                        merit -= 0.004 * delta
                    tag = "profile_" + str(off) + "_" + str(anchor_shift)
                    event["trials"].append(
                        dict(
                            profile=tag,
                            merit=merit,
                            join_cost=delta,
                            energy=smooth,
                            **stats2
                        )
                    )

                    if (
                        delta < 10
                        and merit > max(0.04, best)
                        and min(stats2["spanning"]) >= min(before["spanning"])
                        and min(np.array(stats2["sides"]) - before["sides"]) > -0.27
                    ):
                        best = merit
                        event["selected"] = tag
                        pred[sl][pool] = alt[pool]
    return pred, results


def choose(obs, m, old, labels, baseline, foundation, d, keep):
    previous = json.loads((baseline / "regions.json").read_text())["regions"]
    log = dict(regions=[], trials=0, accepted=0, reason="retain_v240")
    pred = old.copy()
    route = np.uint8(labels > 0)
    protected = np.zeros_like(m)
    valid = labels > 0
    if any(t.get("core", 0) for t in previous):
        # Reproduce the exact star from the original masked observations.
        r = json.loads((foundation / "report.json").read_text())
        require(
            r["version"] == "2.1"
            and sha(foundation / "report.json")
            == json.loads((baseline / "previous.json").read_text())["artifacts"][
                "previous.json"
            ],
            "Wrong calibration",
        )
        f = "candidate/rotation.json"
        require(
            f in r["artifacts"] and sha(foundation / f) == r["artifacts"][f],
            "Corrupt geometry",
        )
        rr = json.loads((foundation / f).read_text())
        domain = auto_face.polygon(m.shape, rr["face"]["corners"])
        parts = cv.imread(str(baseline / "regions.png"), -1)
        require(parts is not None and np.array_equal(parts > 0, m), "Invalid partition")
        for rec in previous:
            if not rec.get("core"):
                continue
            z = parts == rec["region"]
            info = {}
            pack = center(obs, m, domain, z, rr, info)
            require(
                pack is not None
                and int(pack[2].sum()) == rec["core"]
                and info["pose"] == rec["design"]["pose"],
                "Core could not be reproduced",
            )
            star = pack[2]
            protected |= star
            row = dict(region=rec["region"], core=int(star.sum()), bands=[])
            log["regions"].append(row)
            if not rec.get("rim") or not valid[z].all() or (z & ~domain).any():
                continue
            result, events = propose(old, z, m, star, domain, valid, rr, info["pose"])
            row["bands"] = events
            log["trials"] += sum(len(e["trials"]) for e in events)
            if np.any(old[z] != result[z]):
                pred[z] = result[z]
                log["accepted"] += 1
                log["reason"] = "strip_continuation"
    changed = np.any(pred != old, 2)
    require(not changed[protected | ~valid | ~m].any(), "Modified protected pixels")
    log["protected_pixels"] = int(protected.sum())
    log["changed_in_core"] = int(changed[protected].sum())
    write_image(d / "protected.png", np.uint8(protected) * 255)
    source = labels.copy()
    source[changed] = 232
    route[changed] = 2
    return pred, source, route, log
