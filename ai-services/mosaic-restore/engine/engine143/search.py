"""Find local repeats around an occlusion in a rectified panel.
All matrices map target coordinates to source coordinates. No restored pixels
are used as exemplars, including between disconnected parts of the mask.
"""

import cv2 as cv
import numpy as np
import json
from pathlib import Path

C = json.loads(Path(__file__).with_name("local.json").read_text())


def hom(A):
    return np.vstack([A, [0.0, 0.0, 1.0]])


def shift(x, y):
    return np.float64([[1, 0, x], [0, 1, y], [0, 0, 1]])


def project(H, xy):
    return cv.perspectiveTransform(
        np.ascontiguousarray(xy, dtype="f").reshape(-1, 1, 2), H
    ).reshape(-1, 2)


def rectified(a, field, mask, face):
    w, h = face["rectified_size"]
    side = C["side"]
    # Keep multiple metric hypotheses: image foreshortening leaves aspect uncertain.
    H = np.diag([(side - 1) / (w - 1), (side - 1) / (h - 1), 1.0]) @ np.float64(
        face["image_to_face"]
    )
    gray = cv.cvtColor(a, cv.COLOR_BGR2GRAY).astype("f")

    def warp(b):
        return cv.warpPerspective(np.float32(b), H, (side, side))

    g = warp(gray)
    known = warp(field & ~mask) > 0.999
    ok = cv.erode(np.uint8(known), np.ones((7, 7), "uint8"), borderValue=0) > 0
    hp = cv.GaussianBlur(g, (0, 0), 0.9) - cv.GaussianBlur(g, (0, 0), 3.7)
    hp = hp / np.sqrt(70 + cv.GaussianBlur(hp**2, (0, 0), 6))
    return H, hp, ok, warp


def transforms(ratio):
    for aspect in sorted(set([1.0, round(float(np.clip(ratio, 0.5, 2.4)), 2)])):
        B = np.diag([aspect, 1.0])
        for deg in C["angles"]:
            if aspect != 1 and deg % 180 == 0:
                continue
            A = cv.getRotationMatrix2D((0, 0), deg, 1)[:, :2]
            for flip in [False, True]:
                T = np.linalg.inv(B) @ A @ np.diag([-1 if flip else 1, 1]) @ B
                yield deg, flip, aspect, T


def search(hp, ok, loss, ratio):
    # Sliding masked normalized correlation of an observed ring or stripe.
    # Crop in template coordinates, never zero-pad an unknown donor as texture.
    dist = cv.distanceTransform(np.uint8(~loss), cv.DIST_L2, 5)
    x, y, w, h = cv.boundingRect(np.uint8(loss))
    center = np.float64([x + w * 0.5, y + h * 0.5])
    yy, xx = np.indices(ok.shape)
    train = (dist >= 10) & (dist <= 32) & ok
    scale = C["search_scale"]
    size = round(scale * hp.shape[0])
    small = lambda a: cv.resize(
        np.float32(a), (size, size), interpolation=cv.INTER_AREA
    )
    src = small(hp * ok)
    valid = small(ok)
    base = small(hp)
    sources = [src, src * src, valid]
    pad = round(90 * scale)
    sources = [
        cv.copyMakeBorder(b, pad, pad, pad, pad, cv.BORDER_CONSTANT) for b in sources
    ]
    zones = [("ring", train)]
    # Split a long stripe into two independent supports, including opposite ends.
    dx = (xx - center[0]) / max(w, 1)
    dy = (yy - center[1]) / max(h, 1)
    for name, b in [("horizontal", abs(dy) > 0.38), ("vertical", abs(dx) > 0.38)]:
        zones.append((name, train & b))
    # A unit at one end may repeat even if the rest of the stripe does not.
    for name, b in [
        ("left", dx < -0.18),
        ("right", dx > 0.18),
        ("top", dy < -0.18),
        ("bottom", dy > 0.18),
    ]:
        zones.append((name, train & b))
    options = []
    for deg, flip, aspect, T in transforms(ratio):
        c = scale * (center + 0.5) - 0.5
        R = hom(np.c_[T, -T @ c])
        corners = project(
            R,
            scale
            * np.float32(
                [
                    [x - 35, y - 35],
                    [x + w + 35, y - 35],
                    [x + w + 35, y + h + 35],
                    [x - 35, y + h + 35],
                ]
            ),
        )
        lo = np.floor(corners.min(0))
        hi = np.ceil(corners.max(0))
        dim = tuple(np.int32(hi - lo + 1))
        if max(dim) > size + pad * 2:
            continue
        M = shift(*-lo) @ R

        def map_template(q):
            return cv.warpAffine(q, M[:2], dim)

        pattern = map_template(base)
        for name, b in zones:
            if name != "ring" and deg % 90 != 0:
                continue
            weight = map_template(small(b))
            mass = weight.sum()
            if mass < 95:
                continue
            ref = pattern * weight

            def corr(a, k):
                return cv.matchTemplate(a, k, cv.TM_CCORR)

            norm = corr(sources[2], ref * pattern)
            covered = corr(sources[2], weight)
            value = corr(sources[0], ref) / np.sqrt(
                np.maximum(1, corr(sources[1], weight) * norm)
            )
            value[(covered < 0.47 * mass) | (norm < 0.38 * np.sum(ref * pattern))] = -2
            value += 0.09 * (covered / mass - 1)
            for j in range(3):
                _, v, _, (ix, iy) = cv.minMaxLoc(value)
                if v < C["coarse"]:
                    break
                value[max(0, iy - 6) : iy + 7, max(0, ix - 6) : ix + 7] = -2
                d = (np.array([ix, iy]) - pad - lo + 0.5) / scale - 0.5
                if np.linalg.norm(d - center) < min(w, h) * 0.42:
                    continue
                K = hom(np.c_[T, d - T @ center])
                options.append(
                    (
                        v,
                        K,
                        dict(
                            zone=name,
                            rotation=deg,
                            mirror=flip,
                            aspect=aspect,
                            coarse=round(v, 5),
                        ),
                    )
                )
    # Remove transforms with nearly identical texture coordinates.
    anchors = center + np.float32([[0, 0], [w * 0.4, 0], [0, h * 0.4]])
    saved = []
    ly, lx = np.where(loss)
    points = np.column_stack([lx[::8], ly[::8]])
    # Guarantee that a strong directional stripe cannot crowd out a ring hypothesis.
    from collections import Counter

    used = Counter()
    for v, K, info in sorted(options, key=lambda o: -o[0]):
        if used[info["zone"]] >= 12:
            continue
        pred = project(K, anchors)
        if any(np.linalg.norm(pred - prev, axis=1).mean() < 5 for prev in saved):
            continue
        x, y = np.int32(np.rint(project(K, points))).T
        good = (x >= 0) & (y >= 0) & (x < ok.shape[1]) & (y < ok.shape[0])
        if not good.any() or ok[y[good], x[good]].sum() < 0.18 * len(points):
            continue
        used[info["zone"]] += 1
        saved.append(pred)
        yield K, info
        if len(saved) >= C["keep"]:
            break
