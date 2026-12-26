"""Look for a complete ring of six similarly sized chromatic tiles near the missing center."""

import cv2 as cv
import numpy as np
from .geometry import project, sample


def inner_unit(photo, known, H, R):
    chroma = np.ptp(photo, axis=2)
    if not known.any():
        return None
    threshold = max(15, cv.threshold(chroma[known], 0, 255, cv.THRESH_OTSU)[0])
    _, labels, stats, centers = cv.connectedComponentsWithStats(
        np.uint8(known & (chroma > threshold))
    )
    q = project(np.linalg.inv(H), centers)
    det = abs(np.linalg.det(H / H[2, 2]))
    areas = stats[:, -1] / max(det, 1e-6) / R**2
    good = (areas > 0.021) & (areas < 0.21) & (np.linalg.norm(q, axis=1) < 3.65 * R)
    q = q[good]
    areas = areas[good]
    if not 6 <= len(q) <= 75:
        return None
    options = []
    v = np.arange(6) * np.pi / 3
    for j, p in enumerate(q):
        for other in q[:j]:
            # Opposite triangles propose the center. The remaining four verify it.
            m = (p + other) / 2
            rad = np.linalg.norm(p - m)
            if not (0.45 * R < rad < 0.89 * R and 1.4 * R < np.linalg.norm(m) < 2.9 * R):
                continue
            t = np.arctan2(*(p - m)[::-1])
            ideal = m + rad * np.stack([np.cos(v + t), np.sin(v + t)], axis=1)
            dist = np.linalg.norm(ideal[:, None] - q[None], axis=-1)
            ids = dist.argmin(1)
            if len(np.unique(ids)) < 6 or dist.min(1).max() > 0.32 * rad:
                continue
            if areas[ids].max() > areas[ids].min() * 2:
                continue
            data = q[ids]
            center = data.mean(0)
            offset = data - center
            z = (offset[:, 0] + 1j * offset[:, 1]) * np.exp(-1j * v)
            radius = abs(z.mean())
            err = np.max(abs(z - z.mean())) / radius
            if err > 0.2:
                continue
            # Verify chromatic agreement independently of the shape fit.
            colors = sample(photo, H, data).astype(float)
            if np.linalg.norm(colors - np.median(colors, axis=0), axis=1).max() > 48:
                continue
            support = 1.38 * radius
            ang = np.linspace(0, 2 * np.pi, 144, endpoint=False)
            border = center + support * np.column_stack((np.cos(ang), np.sin(ang)))
            # Keep a fully observed core. Permit a clipped tip only with a visible opposite.
            vmap = np.float32(known)
            if sample(vmap, H, center + 0.82 * (border - center)).min() < 0.99999:
                continue
            safe = sample(vmap, H, border) > 0.99999
            if safe.mean() < 0.8 or not (safe | np.roll(safe, 72)).all():
                continue
            options.append(
                dict(
                    error=float(err), xy=center.tolist(), radius=float(support), tiles=data.tolist()
                )
            )
    return min(options, key=lambda o: o["error"]) if options else None
