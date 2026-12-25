"""Estimate local axes independently of frame orientation for an explicitly aesthetic proposal."""

import cv2 as cv
import numpy as np
from auto_center import polar_grid
from auto_face import polygon
from multiscale.inlay import synthesize


def axes(photo, mask, rr, e):
    b = e["inner"]
    n = b["order"]
    P = np.array(rr["symmetry"]["plane_px"])
    gap = e["gap"][0]
    bins = 96
    grid, rad = polar_grid(P, n, bins, b["hi"] + 10)
    good = polygon(mask.shape, rr["face"]["corners"]) & ~mask
    raw = cv.cvtColor(photo, cv.COLOR_BGR2GRAY)
    raw[~good] = 0
    im = cv.remap(np.float32(raw), grid, None, cv.INTER_LINEAR)
    valid = cv.remap(np.float32(good), grid, None, cv.INTER_LINEAR) > 0.99999
    # Compare visible flanks reflected about each candidate ray. Test the reflected
    # directions across sectors, without demanding a complete visible star.
    select = (rad >= b["lo"]) & (rad <= b["hi"] + 3)
    v = valid[select]
    g = im[select]
    g -= (g * v).sum(1, keepdims=True) / np.maximum(1, v.sum(1, keepdims=True))

    def score(arr, vis):
        arr = arr.reshape(len(arr), n, bins)
        vis = vis.reshape(len(vis), n, bins)
        w = vis.sum(1)
        p = (arr * vis).sum(1) / np.maximum(1, w)
        a, b = np.indices((bins // 2, bins))
        rev = (2 * a - b) % bins
        both = (w[:, None, :] > 0) & (w[:, rev] > 0)
        q = p[:, rev]
        z = p[:, None, :]
        similarity = (2 * z * q * both).sum((0, 2)) / np.maximum(
            1, ((z * z + q * q) * both).sum((0, 2))
        )
        return similarity, p, w

    even, _, _ = score(g[::2], v[::2])
    odd, _, _ = score(g[1::2], v[1::2])
    similarity, profile, w = score(g, v)
    j = int(even.argmax())
    if odd[j] < 0.22 or odd[j] < odd.max() - 0.18:
        return None, "phase_unconfirmed"

    def contrast(index):
        a, b = (index + np.arange(-5, 6)) % bins, (index + np.r_[17:28, -27:-16]) % bins
        return float(np.mean(abs(profile[:, a].mean(1) - profile[:, b].mean(1))))

    candidates = (j, j + bins // 2)
    j = max(candidates, key=contrast)
    # Disambiguate the two mirror axes using the rectified frame. Aim the
    # valley lozenges along its sides only when they agree to 1/10 of a period.
    phase = j
    if (e.get("frame") or {}).get("order") == 4 and n % 4 == 0:
        vertex = min(candidates, key=lambda k: abs(k - bins / 2))
        if abs(vertex - bins / 2) <= bins * 0.10:
            phase = 0.50 * (vertex + bins / 2)
    j = phase
    return (
        dict(
            order=n,
            frame_order=(e.get("frame") or {}).get("order"),
            phase_rad=float(2 * np.pi * j / (n * bins)),
            phase_deg=float(360 * j / (n * bins)),
            gap_radius=gap,
            center_xy=e["center_xy"],
            plane_px=P.tolist(),
            phase_fit=float(even[int(candidates[0])]),
            phase_check=float(odd[int(candidates[0])]),
            support="local_annulus_aesthetic_only",
        ),
        None,
    )


def propose(photo, mask, pending, rr, e):
    if e["reason"]:
        return None, e["reason"]
    pose, reason = axes(photo, mask, rr, e)
    if pose is None:
        return None, reason
    data, reason = synthesize(photo, mask, pending, rr, pose)
    if data is None:
        return None, reason
    return (pose, data), None
