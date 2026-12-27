"""Extract painted black losses, not textured low-light pixels."""

import cv2 as cv
import numpy as np


def get_mask(image, *, audit=None):
    value = image.max(axis=2)
    minimum = max(100, value.size * 0.0003)
    kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, (5, 5))
    broad = cv.morphologyEx(np.uint8(value < 16), cv.MORPH_OPEN, kernel)
    _, cc, stats, _ = cv.connectedComponentsWithStats(broad)
    good = np.flatnonzero(stats[:, 4] >= minimum)
    candidates = np.uint8(np.isin(cc, good[good != 0]))
    mask = np.zeros_like(broad)
    for c in cv.findContours(candidates, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)[0]:
        x, y, w, h = cv.boundingRect(c)
        roi = np.s_[y : y + h, x : x + w]
        component = np.zeros((h, w), "uint8")
        cv.drawContours(component, [c], -1, 1, cv.FILLED, offset=(-x, -y))
        v = value[roi]
        n = int(component.sum())
        fraction = float(((v <= 3) & (component != 0)).sum() / n)
        # A thick shadow is still a shadow. Preserve the old shape for dense
        # black marks. For a mark touching a shadow, isolate its flat core.
        keep = np.zeros_like(component)
        if fraction >= 0.60 and np.mean(v[component != 0] < 16) >= 0.95:
            keep = component
        else:
            flat = cv.morphologyEx(
                np.uint8((v <= 3) & (component != 0)),
                cv.MORPH_OPEN,
                cv.getStructuringElement(cv.MORPH_ELLIPSE, (9, 9)),
            )
            for island in cv.findContours(
                flat, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE
            )[0]:
                if cv.contourArea(island) < minimum:
                    continue
                inside = cv.drawContours(
                    np.zeros_like(flat), [island], -1, 1, cv.FILLED
                )
                vals = v[inside != 0]
                if np.mean(vals <= 3) < 0.95 or np.mean(vals == 0) < 0.65:
                    continue
                near = cv.dilate(inside, kernel) & component
                keep |= inside | (near & (v < 16))
        mask[roi] |= 255 * keep
        if audit is not None:
            audit.append(
                dict(
                    box=[x, y, w, h],
                    pixels=n,
                    flat_ratio=fraction,
                    accepted=int(keep.sum()),
                )
            )
    return mask
