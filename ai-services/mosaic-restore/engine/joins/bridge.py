"""Repair very short interruptions only where the same narrow stripe exits both sides."""

import numpy as np
import cv2 as cv


def bridge(image, labels):
    # Candidate centers must be retrieved pixels touching a different algorithm.
    can = np.isin(labels, [1, 2, 3, 6, 13])
    both = cv.erode(np.uint8(labels > 0), np.ones((3, 3), np.uint8)) > 0
    edge = cv.morphologyEx(labels, cv.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 0
    y, x = np.where(edge & can & both)
    if not len(y):
        return image, np.zeros_like(can), 0
    g = cv.cvtColor(image, cv.COLOR_BGR2GRAY).astype("f")
    dst = image.copy()
    done = np.zeros_like(can)
    found = 0
    # Compare parallel bands in a small frame straddling the join. Require the flanks
    # to agree as well as a strong contrast reversal at the interrupted center.
    for block in np.array_split(np.stack([x, y], axis=-1), 1 + len(x) // 12000):
        xy = np.float32(block)
        for t in np.arange(12) * np.pi / 12:
            v = np.float32([np.cos(t), np.sin(t)])
            w = np.float32([-v[1], v[0]])
            k = np.float32([-7, -5, -3, 3, 5, 7])
            pos = xy[:, None] + v * k[:, None]
            labs = cv.remap(labels, pos, None, cv.INTER_NEAREST)
            ok = (
                (labs[:, 0] > 0)
                & (labs[:, -1] > 0)
                & (labs[:, 0] != labs[:, -1])
                & (labs[:, :3] == labs[:, :1]).all(1)
                & (labs[:, 3:] == labs[:, -1:]).all(1)
            )
            if not ok.any():
                continue
            base = pos[ok]
            pt = xy[ok].astype(int)

            def value(shift):
                return cv.remap(g, base + w * shift, None, cv.INTER_LINEAR)

            line = value(0)
            flip = g[pt[:, 1], pt[:, 0]] - line.mean(1)
            sel = (np.abs(flip) > 58) & (np.ptp(line, axis=1) < 32)
            if not sel.any():
                continue
            pt = pt[sel]
            line = line[sel]
            base = base[sel]
            sign = np.sign(flip[sel])[:, None]
            for r in (2.5, 4.0):
                p = value(r)
                q = value(-r)
                good = (
                    (np.minimum((p - line) * sign, (q - line) * sign).min(1) > 34)
                    & (np.ptp(p, axis=1) < 49)
                    & (np.ptp(q, axis=1) < 49)
                )
                for center in pt[good]:
                    u = np.arange(-2, 3)[:, None]
                    pos1 = np.rint(center + v * u).astype(int)
                    xx, yy = pos1.T
                    lo, hi = np.rint(center + v * np.array([[-3], [3]])).astype(int)
                    a = image[lo[1], lo[0]].astype(float)
                    b = image[hi[1], hi[0]].astype(float)
                    if np.abs(a - b).max() > 28:
                        continue
                    target = a + (b - a) * (u + 3) / 6
                    fix = np.abs(image[yy, xx].astype(float) - target).mean(1) > 35
                    if (
                        not fix.any()
                        or fix.sum() > 3
                        or not can[yy[fix], xx[fix]].all()
                        or done[yy, xx].any()
                    ):
                        continue
                    if not np.all(
                        np.isin(labels[yy, xx], (labels[lo[1], lo[0]], labels[hi[1], hi[0]]))
                    ):
                        continue
                    done[yy[fix], xx[fix]] = True
                    dst[yy[fix], xx[fix]] = np.uint8(target[fix] + 0.5)
                    found += 1
    return dst, done, found
