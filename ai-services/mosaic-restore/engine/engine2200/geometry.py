"""Measure the nearest evidenced four-sided border in the fitted artwork plane."""

import numpy as np
import cv2 as cv
from engine2150.symmetry import require


def evidence(validation):
    strong = {
        k
        for k, v in validation.items()
        if v.get("correlation", 0) >= 0.60 and v.get("visible_patches", 0) >= 20
    }
    require(
        bool(strong & {"90", "270"})
        and any(k.startswith("flip") for k in strong)
        and len(strong) >= 3,
        "Insufficient independent lid symmetries",
    )
    return sorted(strong)


def rotate(uv, theta):
    c, s = np.cos(theta), np.sin(theta)
    return uv @ np.float32([[c, s], [-s, c]])


def supported_frame(image, valid, void):
    """Test aligned and diagonal squares. Measure light fillets against both flanks.

    Only direct observations are counted. The fitted artwork plane already
    normalizes the directions of the two axes and the rotation center.
    """
    g = cv.cvtColor(image, cv.COLOR_BGR2GRAY).astype("f")
    size = len(g)
    center = np.full(2, (size - 1) / 2, dtype="f")
    y, x = np.where(void)
    pts = np.float32(np.c_[x, y]) - center
    require(
        len(pts) > 0
        and void[size // 2, size // 2]
        and np.linalg.norm(pts.mean(0)) < 0.035 * size,
        "Gap not centered",
    )
    require(cv.connectedComponents(np.uint8(void))[0] == 2, "Disconnected void")
    require(len(pts) < 0.045 * size**2, "Unbounded center")
    candidates = []
    for angle in [0.0, np.pi / 4]:
        axis = rotate(pts, -angle)
        bound = np.max(abs(axis), axis=1)
        low = max(round(0.035 * size), int(np.quantile(bound, 0.95) * 0.91))
        high = min(round(0.24 * size), int(np.sqrt(len(pts) / (4 * 0.025))))
        if high <= low:
            continue
        side = np.linspace(-0.9, 0.9, 121, dtype="f")
        sides = np.stack(
            [
                rotate(np.c_[np.ones_like(side), side], angle + i * np.pi / 2)
                for i in range(4)
            ]
        )
        radii = np.arange(low, high + 1, dtype="f")
        # The flank samples are taken along the side normal, not radially.
        P = center + sides[None, :, :, :] * radii[:, None, None, None]
        normal = sides[:, len(side) // 2]
        delta = np.clip(0.14 * radii, 7, 18)[:, None, None, None] * normal[:, None, :]

        def read(p):
            z = np.float32(p.reshape(len(radii), -1, 2))
            return (
                cv.remap(g, z, None, cv.INTER_LINEAR).reshape(p.shape[:-1]),
                cv.remap(valid.astype("f"), z, None, cv.INTER_LINEAR).reshape(
                    p.shape[:-1]
                )
                > 0.999,
            )

        mid, m = read(P)
        a, ka = read(P + delta)
        b, kb = read(P - delta)
        ok = m & ka & kb
        contrast = np.minimum(mid - a, mid - b)
        for k, r in enumerate(radii):
            seen = ok[k]
            if seen.mean() < 0.09:
                continue
            hit = (contrast[k] > 32) & seen
            # At least two adjacent directions must be visible.
            support = hit.mean(1)
            if not any((support > 0.08) & (np.roll(support, 1) > 0.08)):
                continue
            strength = float(np.mean(np.clip(contrast[k][seen], -50, 110)))
            consistency = float(hit.sum() / seen.sum())
            if strength < 22 or consistency < 0.38:
                continue
            score = strength * consistency * np.sqrt(seen.mean())
            candidates.append(
                (score, float(r), angle, strength, consistency, float(seen.mean()))
            )
    require(candidates, "No visible enclosing frame")
    # Resolve line thickness around the first supported course. A more
    # distant bright frame cannot change the denominator for this gap.
    first = min(z[1] for z in candidates)
    chosen = max((z for z in candidates if z[1] <= first * 1.14), key=lambda z: z[0])
    score, r, angle, contrast, support, visible = chosen
    ratio = len(pts) / (4 * r * r)
    reach = float(np.quantile(np.max(abs(rotate(pts, -angle)), axis=1), 0.99) / r)
    require(0.025 <= ratio <= 0.65 and reach <= 1.12, "Loss does not fit its module")
    return dict(
        radius=r,
        angle=angle,
        contrast=contrast,
        support=support,
        visible=visible,
        loss_fraction=ratio,
        reach=reach,
    )
