"""Audit rotation detail in native pixels before publishing a restoration."""

import numpy as np, cv2 as cv
from dual_face.reflection import mirrors
from auto_face import polygon


def gradients(im):
    x = cv.cvtColor(im, cv.COLOR_BGR2GRAY).astype("f")

    def energy(s):
        a = cv.GaussianBlur(x, (0, 0), s)
        return cv.magnitude(cv.Sobel(a, cv.CV_32F, 1, 0), cv.Sobel(a, cv.CV_32F, 0, 1))

    return energy(0.72), energy(2.6)


def measure(pair, inside):
    f, b = (x[inside] for x in pair)
    return float(np.percentile(f, 95)), float(
        np.linalg.norm(f) / max(1.0, np.linalg.norm(b))
    )


def assess_detail(obs, mask, proposal, src, route, face):
    obs = obs.copy()
    obs[mask] = 127
    rot = (src == 1) & np.isin(route, [124, 125]) & mask
    output = proposal.copy()
    revised = np.zeros_like(mask)
    discard = np.zeros_like(mask)
    logs = []
    if not rot.any():
        return output, revised, discard, logs
    p = np.float32(face.get("corners", []))
    region = polygon(mask.shape, p) if len(p) >= 4 else np.ones_like(mask)
    n, labels, stats, _ = cv.connectedComponentsWithStats(np.uint8(mask))
    # Work in native resolution. Keep a margin on both sides to avoid
    # measuring the seam or any of the unobserved values.
    known = (~mask) & region
    grad = gradients(proposal)
    outside = cv.distanceTransform(np.uint8(~mask), cv.DIST_L2, 5)
    candidate = None
    for i in range(1, n):
        if stats[i, -1] < 650:
            continue
        part = labels == i
        target = part & rot
        if target.sum() < 650:
            continue
        inside = cv.distanceTransform(np.uint8(target), cv.DIST_L2, 5) > 8
        margin = (
            (outside > 8)
            & known
            & (cv.distanceTransform(np.uint8(~part), cv.DIST_L2, 5) < 65)
        )
        if inside.sum() < 200 or margin.sum() < 600:
            continue
        sharp, ratio = measure(grad, inside)
        support, base = measure(grad, margin)
        row = dict(
            component=i,
            detail=[sharp, ratio],
            surround=[support, base],
            decision="preserve",
        )
        logs.append(row)
        if (
            support < 90
            or base < 1.6
            or sharp >= 0.68 * support
            or ratio >= 0.76 * base
        ):
            continue
        row["decision"] = "withhold_blurred_rotation"
        output[target] = obs[target]
        discard[target] = True
        if len(p) != 4 or not region[target].all():
            continue
        if candidate is None:
            candidate = mirrors(obs, mask, p, mask, False)
        best, trials = candidate
        row["trials"] = trials
        if best is None:
            continue
        mirror, available, method = best
        use = target & available
        # Reject small, unsupported slivers across the axis or mixed faces.
        if use.sum() < 0.25 * target.sum():
            continue
        local = cv.distanceTransform(np.uint8(use), cv.DIST_L2, 5) > 8
        if local.sum() < 200:
            continue
        a, b = measure(gradients(mirror), local)
        row["alternative"] = [a, b]
        if a < max(0.65 * support, 1.25 * sharp) or b < max(0.77 * base, 1.13 * ratio):
            continue
        output[use] = mirror[use]
        revised[use] = True
        discard[use] = False
        row["decision"] = "same_lid_mirror"
    return output, revised, discard, logs
