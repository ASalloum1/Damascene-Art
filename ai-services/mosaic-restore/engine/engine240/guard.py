"""Verify strip endpoints against measured, visible edges. No reference image."""

import cv2 as cv
import numpy as np
from engine142.score import deriv, sample


def tracks(probe):
    if not probe.n:
        return []
    ref = np.asarray(probe.refs)
    p = ref[:, :2] + (probe.z - 13)[:, None] * probe.nrm
    v = ref[:, 2:]
    options = []
    for i in range(len(p)):
        for j in np.flatnonzero((v @ v[i] < -0.987) & (probe.amp * probe.amp[i] < 0)):
            if j <= i:
                continue
            d = p[j] - p[i]
            length = np.linalg.norm(d)
            err = max(abs(d @ probe.nrm[i]), abs(d @ probe.nrm[j]))
            if d @ v[i] < 16 or err > min(6, 1.8 + length * 0.027):
                continue
            if probe.pair[i] and probe.pair[j] and abs(probe.w[i] + probe.w[j]) > 2:
                continue
            if (
                sample(probe.inner, np.linspace(p[i], p[j], 31)[1:-1, None]) > 0.6
            ).mean() < 0.94:
                continue
            options.append((err + 0.003 * length, i, int(j)))
    used = set()
    lines = []
    for _, i, j in sorted(options):
        if i in used or j in used:
            continue
        used.update((i, j))
        lines.append(
            (
                i,
                j,
                np.linspace(
                    p[i], p[j], max(10, int(np.linalg.norm(p[j] - p[i]) / 1.5))
                )[1:-1],
            )
        )
    for i in range(len(p)):
        if i in used:
            continue
        coords = p[i] + np.arange(2, 34, 1.5)[:, None] * v[i]
        n = int(np.cumprod(sample(probe.inner, coords[:, None])[:, 0] > 0.45).sum())
        if n >= 6:
            lines.append((i, None, coords[:n]))
    return lines


def evidence(image, probe, lines):
    dx, dy = deriv(image)
    vals = []
    for i, j, xy in lines:
        n = probe.nrm[i]
        sign = np.sign(probe.amp[i])
        grid = xy[:, None] + np.arange(-2, 3)[None, :, None] * n

        def quality(g, polarity):
            x = sample(dx, g)
            y = sample(dy, g)
            proj = (x * n[0] + y * n[1]) * polarity
            strength = np.clip(proj / max(44, abs(probe.amp[i]) * 0.55), 0, 1)
            angle = np.clip(proj / (np.hypot(x, y) + 1), 0, 1)
            return strength * angle**5 * np.float32([0.51, 0.87, 1, 0.87, 0.51])

        peak = quality(grid, sign)
        q = peak.max(1)
        if probe.pair[i]:
            opposite = quality(grid + probe.w[i] * n, -sign)
            q = 0.68 * q + 0.32 * np.sqrt((peak * opposite).max(1))
        count = min(6, len(q) // 2)
        vals.append(
            [q[:count].mean(), q[-count:].mean(), q.mean(), np.percentile(q, 20)]
        )
    return np.array(vals).reshape(-1, 4)


def guard(base, proposed, probe, editable):
    """Rollback both ends together. A local track terminates at the inner collar."""
    lines = tracks(probe)
    rec = dict(
        crossings=sum(j is not None for i, j, x in lines),
        local_tracks=sum(j is None for i, j, x in lines),
        rejected=[],
        fallback=False,
    )
    if not lines:
        # Without two measured ends this layer has no power to override v2.3.
        rec["decision"] = "no_verified_crossing"
        out = base.copy()
        out[editable] = proposed[editable]
        return out, rec
    through = np.array([j is not None for i, j, xy in lines])
    before = evidence(base, probe, lines)
    candidate = proposed.copy()
    candidate[~editable] = base[~editable]
    rollback = np.zeros(editable.shape, "uint8")
    for attempt in range(4):
        after = evidence(candidate, probe, lines)
        bad = ((before > 0.23) & (after < before - [0.075, 0.075, 0.045, 0.095])).any(1)
        if attempt == 0:
            rec["local_warnings"] = int((bad & ~through).sum())
        bad &= through
        rec["remaining_regressions"] = int(bad.sum())
        if not bad.any():
            break
        if attempt == 3:
            candidate = base.copy()
            rec["remaining_regressions"] = 0
            rec["fallback"] = True
            break
        for k in np.flatnonzero(bad):
            i, j, xy = lines[k]
            rec["rejected"].append(
                dict(
                    pass_id=attempt,
                    kind="through" if j is not None else "local",
                    ends=xy[[0, -1]].round(1).tolist(),
                    before=before[k].tolist(),
                    after=after[k].tolist(),
                )
            )
            radius = 5 + (abs(int(probe.w[i])) if probe.pair[i] else 0) + attempt * 3
            cv.polylines(rollback, [np.rint(xy).astype("i")], False, 1, 2 * radius + 1)
        a = np.clip(cv.distanceTransform(1 - rollback, cv.DIST_L2, 5) / 8, 0, 1)[
            editable, None
        ]
        candidate[editable] = np.rint(
            proposed[editable] * a + base[editable] * (1 - a)
        ).astype("uint8")
    rec["rolled_back_pixels"] = int((editable & np.any(proposed != candidate, 2)).sum())
    return candidate, rec
