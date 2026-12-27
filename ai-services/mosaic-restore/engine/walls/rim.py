"""Extend a selected rotation up to the visible lip and register a second donor for small gaps."""

import cv2 as cv, numpy as np
from .layout import project, polygon, CFG


def fill_lip(photo, mask, image, labels, layout, rotation):
    q, p, r = layout["front"], layout["inner"], layout["ends"]
    if not rotation.get("selected"):
        return {}
    chosen = rotation["proposals"][rotation["selected"][0]["donor_id"] - 1]
    if chosen.get("angle") != 60 or "donor_to_image" not in chosen:
        return {}
    T = np.array(chosen["donor_to_image"])
    inv = np.linalg.inv(T)
    if (
        np.max(np.linalg.norm(project(inv, p[[4, 3]]) - p[[3, 2]], axis=1))
        > 0.11 * layout["w"]
    ):
        return {}
    shape = mask.shape
    # Warp to the lip only. Fade in the correction beyond the previous outline.
    lid = polygon(shape, [p[0], p[1], r[1], q[1], q[0], r[0]])
    valid = np.float32(~mask)
    for quad, edge in (
        ([p[4], p[3], q[1], q[0]], q[1:2].tolist() + [r[1]]),
        ([p[3], p[2], r[1], q[1]], None),
    ):
        pts = mask & (labels == 0) & polygon(shape, quad)
        y, x = np.where(pts)
        if not len(x):
            continue
        xy = np.float32(np.c_[x, y])
        A = cv.getPerspectiveTransform(
            np.float32(quad), np.float32([[0, 0], [1, 0], [1, 1], [0, 1]])
        )
        uv = project(A, xy)
        # Match the arrow of the outer edge without altering the alignment at the old seam.
        ends = project(inv, quad[3:1:-1])
        if edge is None:
            unit = (p[1] - p[2]) / np.linalg.norm(p[1] - p[2])
            n = np.array([-unit[1], unit[0]])
            edge = p[[2, 1]] + 0.57 * layout["top"][0] * n
        a, b = np.array(edge)
        u = (b - a) / np.linalg.norm(b - a)
        norm = np.array([-u[1], u[0]])
        if norm @ (p.mean(0) - a) < 0:
            norm = -norm
        dist = (ends - a) @ norm
        delta = np.maximum(0, 4 - dist)
        if delta.max() > 0.72 * layout["top"][0]:
            continue
        shift = np.interp(uv[:, 0], [0, 1], delta) * np.clip(
            (uv[:, 1] - 0.52) / 0.48, 0, 1
        )
        source = np.float32(project(inv, xy) + shift[:, None] * norm)
        for idx in np.array_split(np.arange(len(x)), 1 + len(x) // 25000):
            coords = source[idx, None, :]
            ok = cv.remap(valid, coords, None, cv.INTER_LINEAR)[:, 0] > 0.99999
            z = idx[ok]
            image[y[z], x[z]] = cv.remap(photo, coords, None, cv.INTER_LINEAR)[:, 0][ok]
            labels[y[z], x[z]] = 18
    # Independent angular candidates for a hole where the original donor was itself occluded.
    gap = lid & mask & (labels == 0)
    count, comp, stats, _ = cv.connectedComponentsWithStats(np.uint8(gap))
    accepted = []
    for j in range(1, count):
        x, y, w, h, area = stats[j]
        if area < 24 or area > 0.045 * layout["w"] ** 2:
            continue
        margin = int(0.046 * layout["w"])
        x0, y0 = max(0, x - margin), max(0, y - margin)
        crop = np.s_[y0 : y + h + margin, x0 : x + w + margin]
        target = cv.cvtColor(image[crop], cv.COLOR_BGR2GRAY)
        hole = comp[crop] == j
        known = ((~mask[crop]) | (labels[crop] > 0)) & lid[crop]
        known &= cv.dilate(np.uint8(hole), np.ones((2 * margin + 1,) * 2, "uint8")) > 0
        if known.sum() < 190:
            continue
        best = None
        candidates = list(rotation["proposals"])
        for perm in (p, p[::-1]):
            for n in range(1, 6):
                H, _ = cv.findHomography(np.roll(perm, n, axis=0), p)
                candidates.append(dict(donor_to_image=H, angle=None))
        for other in candidates:
            if "donor_to_image" not in other or other["angle"] == chosen["angle"]:
                continue
            radius = round(layout["w"] * 0.056)
            mat = (
                np.array([[1, 0, radius - x0], [0, 1, radius - y0], [0, 0, 1]])
                @ other["donor_to_image"]
            )
            size = tuple(np.array(target.shape[::-1]) + 2 * radius)
            donor = cv.warpPerspective(photo, mat, size)
            good = cv.warpPerspective(valid, mat, size) > 0.99999
            g = cv.cvtColor(donor, cv.COLOR_BGR2GRAY)
            # Zero-mean normalized masked correlation on both a fit and a holdout subset.
            yy, xx = np.indices(hole.shape)
            check = ((xx // 12 + yy // 12) % 3) == 0
            train = known & ~check
            if (known & check).sum() < 60 or target[train].std() < 14:
                continue
            corr = cv.matchTemplate(
                g, target, cv.TM_CCOEFF_NORMED, mask=np.uint8(train)
            )
            corr[~np.isfinite(corr)] = -1
            dy, dx = np.unravel_index(corr.argmax(), corr.shape)
            sub = np.s_[dy : dy + target.shape[0], dx : dx + target.shape[1]]
            v = good[sub]
            test = known & check & v
            if v[hole].mean() < 0.94 or test.sum() < 60 or g[sub][test].std() < 12:
                continue
            score = min(
                float(corr[dy, dx]),
                float(np.corrcoef(g[sub][test], target[test])[0, 1]),
            )
            if score < 0.32:
                continue

            # ECC works on equal crops. Reject excessive scale, reflection and poor held-out fit.
            patch = g[sub].copy()
            matrix = np.eye(2, 3, dtype=np.float32)
            try:
                for blur in [7, 3]:
                    _, matrix = cv.findTransformECC(
                        target,
                        patch,
                        matrix,
                        cv.MOTION_AFFINE,
                        (cv.TERM_CRITERIA_COUNT | cv.TERM_CRITERIA_EPS, 75, 1e-5),
                        np.uint8(train) * 255,
                        blur,
                    )
            except cv.error:
                continue

            if np.linalg.norm(matrix[:, :2] - np.eye(2)) > 0.40:
                continue
            M = np.vstack([matrix + [[0, 0, dx], [0, 0, dy]], [0, 0, 1]])
            final = np.linalg.inv(M) @ mat
            shape2 = target.shape[::-1]
            warped = cv.warpPerspective(photo, final, shape2)
            v = cv.warpPerspective(valid, final, shape2) > 0.99999
            if not v[hole].all():
                continue
            aligned = cv.cvtColor(warped, cv.COLOR_BGR2GRAY)

            def confidence(part):
                return (
                    np.corrcoef(aligned[part], target[part])[0, 1]
                    if part.sum() > 60
                    and min(aligned[part].std(), target[part].std()) > 12
                    else 0
                )

            score = float(min(confidence(v & train), confidence(v & known & check)))
            if score < 0.35:
                continue
            filled = aligned.copy()
            filled[known & v] = target[known & v]
            flow = cv.calcOpticalFlowFarneback(
                filled, aligned, None, 0.5, 3, 17, 5, 5, 1.1, 0
            )
            scale = max(3, round(margin * 0.48))

            def blend(d):
                return cv.GaussianBlur(d, (0, 0), scale)

            weight = np.float32(known & v)
            residual = (
                blend(flow * weight[:, :, None])
                / np.maximum(0.001, blend(weight))[:, :, None]
            )
            coords = np.float32(np.stack([xx, yy], -1)) + np.clip(
                residual, -margin * 0.46, margin * 0.46
            )
            donorxy = cv.perspectiveTransform(coords, np.linalg.inv(final))
            warped = cv.remap(photo, donorxy, None, cv.INTER_LINEAR)
            v = cv.remap(valid, donorxy, None, cv.INTER_LINEAR) > 0.99999
            if not v[hole].all():
                continue
            aligned = cv.cvtColor(warped, cv.COLOR_BGR2GRAY)
            quality = float(min(confidence(v & train), confidence(v & known & check)))
            if quality > CFG["min_gap_correlation"] and (
                best is None or quality > best[0]
            ):
                best = (quality, warped, v)
        if best:
            score, donor, v = best
            take = hole & v
            image[crop][take] = donor[take]
            labels[crop][take] = 19
            accepted.append(dict(pixels=int(take.sum()), correlation=score))
    return dict(other_donors=accepted)
