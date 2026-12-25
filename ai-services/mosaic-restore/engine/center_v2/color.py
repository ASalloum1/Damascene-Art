"""Bounded Lab adjustment of the proposed center against visible native wood only."""

import numpy as np, cv2 as cv


def lab(values):
    return cv.cvtColor((np.float32(values) / 255).reshape(-1, 1, 3), cv.COLOR_BGR2LAB)[:, 0]


def balance(samples, raw, known, H, cfg):
    # Compare native pixels, avoiding interpolation at the mask edge.
    angle = np.linspace(0, 2 * np.pi, 100, endpoint=False)
    border = cv.perspectiveTransform(
        np.float32(1.61 * np.stack((np.cos(angle), np.sin(angle)), axis=1))[:, None], H
    )[:, 0]
    x, y, w, h = cv.boundingRect(border)
    x0 = max(x, 0)
    y0 = max(y, 0)
    yy, xx = np.where(known[y0 : y + h, x0 : x + w])
    yy += y0
    xx += x0
    if len(xx) < cfg["min_visible_palette"]:
        return samples, None
    xy = np.float32(np.column_stack((xx, yy)))
    r = np.linalg.norm(cv.perspectiveTransform(xy[:, None], np.linalg.inv(H))[:, 0], axis=1)
    ring = (r > 0.89) & (r < 1.6)
    if ring.sum() < cfg["min_visible_palette"]:
        return samples, None
    target = lab(raw[yy[ring], xx[ring]])
    proposed = lab(samples)
    origin = proposed.mean(0, dtype=np.float64)
    dest = target.mean(0, dtype=np.float64)
    shift = np.clip((dest - origin) * cfg["color_strength"], [-9, -5, -7], [9, 5, 7])
    gain = float(np.clip(target[:, 0].std() / max(1.0, proposed[:, 0].std()), 0.90, 1.05))
    # Limit changes close to white and black, where clipping can erase grout or sheen.
    correction = (proposed[:, 0] - origin[0]) * (gain - 1) + shift[0]
    proposed[:, 0] += np.clip(correction, -12, 12) * np.minimum(
        1, np.where(correction > 0, 100 - proposed[:, 0], proposed[:, 0]) / 14
    )
    proposed[:, 1:] += np.float32(shift[1:])
    result = cv.cvtColor(proposed.reshape(-1, 1, 3), cv.COLOR_LAB2BGR)[:, 0] * 255
    return result, dict(
        visible_lab=dest.tolist(),
        before_lab=origin.tolist(),
        shift_lab=shift.tolist(),
        gain=gain,
        after_lab=lab(result).mean(0, dtype=np.float64).tolist(),
    )
