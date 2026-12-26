"""Small, smooth displacement confined to the inside of a mask boundary."""

import cv2 as cv
import numpy as np
from engine142.score import deriv, profile, sample


def align(photo, z, allowed, probe):
    if probe.n < 5:
        return None
    # Fit offsets on just two of the inner profiles. The other rows and seam
    # remain available for the regional comparison; this is not a blind benchmark.
    xy = probe.xy[:, [0, 2]]

    def pull(b):
        return sample(b, xy.reshape(-1, 27, 2)).reshape(probe.n, 2, 27)

    dx, dy = deriv(photo)
    x, y = pull(dx), pull(dy)
    normal = probe.nrm
    v = profile(x, y, normal) * np.sign(probe.amp[:, None, None])
    valid = pull(np.float32(allowed & z)) > 0.999
    delta = np.arange(27)[None, None, :] - probe.z[:, None, None]
    strength = np.clip(v / (abs(probe.amp[:, None, None]) * 0.75), 0, 1.3)
    direction = np.clip(v / (np.hypot(x, y) + 1), 0, 1) ** 4
    likelihood = strength * direction * valid * np.exp(-0.5 * (delta / 3.2) ** 2)
    hits = likelihood.argmax(2)
    offsets = hits - probe.z[:, None]
    conf = likelihood.max(2).min(1)
    ok = (
        (abs(offsets).max(1) <= 4)
        & (abs(np.diff(offsets, axis=1)[:, 0]) <= 1)
        & (conf > 0.28)
    )
    if ok.sum() < 4:
        return None
    bbox = cv.boundingRect(np.uint8(z))
    x0, y0, w, h = bbox
    sl = np.s_[y0 : y0 + h, x0 : x0 + w]
    # Spatially regularised least squares on edge normals, with a bounded displacement.
    field = np.zeros((h, w, 5), np.float32)
    for a, n, u, c in zip(xy[ok], normal[ok], offsets[ok].mean(1), conf[ok]):
        x, y = np.rint(a[:, 13].mean(0)).astype(int)
        if not (x0 <= x < x0 + w and y0 <= y < y0 + h):
            continue
        i, j = n
        field[y - y0, x - x0] += c * np.float32([i * i, i * j, j * j, u * i, u * j])
    sigma = 12.0
    xx, xy, yy, bx, by = cv.split(
        cv.GaussianBlur(field, (0, 0), sigma, borderType=cv.BORDER_CONSTANT)
        * float(2 * np.pi * sigma * sigma)
    )
    xx += 0.23
    yy += 0.23
    det = xx * yy - xy * xy
    u = (bx * yy - by * xy) / det
    v = (by * xx - bx * xy) / det
    scale = np.minimum(1, 2.7 / np.maximum(np.hypot(u, v), 0.001)) * np.clip(
        (30 - probe.inner[sl]) / 14, 0, 1
    )
    v *= scale
    u *= scale
    j, i = np.indices((h, w), np.float32)
    i += x0 + u
    j += y0 + v
    inside = (
        cv.remap(
            np.float32(
                cv.erode(np.uint8(allowed), np.ones((5, 5), "uint8"), borderValue=0)
            ),
            i,
            j,
            cv.INTER_LINEAR,
        )
        > 0.9999
    )
    take = z[sl] & inside & (np.hypot(u, v) > 0.09)
    if not take.any():
        return None
    out = photo.copy()
    out[sl][take] = cv.remap(photo, i, j, cv.INTER_CUBIC)[take]
    return out, dict(
        anchors=int(ok.sum()),
        displaced=int(take.sum()),
        max_shift=float(np.hypot(u, v)[take].max()),
    )


def finish_design(draw, use, obs, old, ids, star, probe):
    # Match the edge spread of photographed inlay. Limit overshoot and keep
    # the designed medallion distinct from the original perimeter.
    gray = cv.cvtColor(draw, cv.COLOR_BGR2GRAY).astype("f")
    residual = gray - cv.GaussianBlur(gray, (0, 0), 1.35)
    sharp = np.clip(
        draw.astype("f") + np.clip(residual * 1.25, -31, 31)[:, :, None], 0, 255
    )
    result = obs.copy()
    result[use] = np.rint(sharp[use]).astype("uint8")
    # Preserve the measured outer strip and blend only in compatible areas.
    weight = np.clip((probe.inner - 3) / 10, 0, 1)
    weight[(ids == 0) | star] = 1
    joined = use & (weight < 1)
    hybrid = result.copy()
    hybrid[joined] = np.rint(
        old[joined] * (1 - weight[joined, None]) + sharp[joined] * weight[joined, None]
    ).astype("uint8")
    return result, hybrid
