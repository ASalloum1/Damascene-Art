"""Registered transfers on each physical plane. Always sample the observed image."""

from .register import alignments
import json
import cv2 as cv, numpy as np
from auto_face import polygon
from auto_rotation import native
from refine_rotation import CONFIG


def hypotheses(side):
    yield "mirror_x", np.float64([[-1, 0, 1], [0, 1, 0], [0, 0, 1]])
    if side:
        return
    yield "mirror_y", np.float64([[1, 0, 0], [0, -1, 1], [0, 0, 1]])
    yield "half", np.float64([[-1, 0, 1], [0, -1, 1], [0, 0, 1]])
    yield "cw", np.float64([[0, -1, 1], [1, 0, 0], [0, 0, 1]])
    yield "ccw", np.float64([[0, 1, 0], [-1, 0, 1], [0, 0, 1]])
    yield "diag", np.float64([[0, 1, 0], [1, 0, 0], [0, 0, 1]])
    yield "anti", np.float64([[0, -1, 1], [-1, 0, 1], [0, 0, 1]])


def transfer(photo, mask, labels, faces):
    cfg = json.loads(CONFIG.read_text())
    cfg["maximum_color_grid_side"] = 190
    obs = photo.copy()
    obs[mask] = 127
    out = obs.copy()
    code = np.zeros(mask.shape, "uint8")
    logs = []
    for i, face in enumerate(faces, 1):
        field = polygon(mask.shape, face["corners"])
        part = labels == i
        if not part.any():
            continue
        side = i > 1
        H = np.diag([1 / (n - 1) for n in face["rectified_size"]] + [1]) @ np.float64(
            face["image_to_face"]
        )
        img = obs.copy()
        img[~field] = 127
        n, regions = cv.connectedComponents(np.uint8(part))
        for j in range(1, n):
            target = regions == j
            if target.sum() < 100:
                continue
            options = []
            choices = [(name, R, 0.0) for name, R in hypotheses(side)]
            choices.extend(alignments(img, mask, field, target, H, side, hypotheses))
            for name, R, train in choices:
                idx = [
                    "mirror_x",
                    "mirror_y",
                    "half",
                    "cw",
                    "ccw",
                    "diag",
                    "anti",
                    "slide",
                ].index(name)
                K = np.linalg.inv(H) @ R @ H
                roi, take, patch, info = native(img, mask, field, target, K, cfg)
                corr = info["correlation"][int(info["alignment_used"])] or 0
                fraction = float(take.sum() / target.sum())
                row = dict(
                    matrix=K.tolist(),
                    train=train,
                    face=i,
                    component=j,
                    method=name,
                    score=corr,
                    coverage=fraction,
                    details=info,
                )
                logs.append(row)
                if fraction < 0.1 or info["check_pixels"] < 80:
                    continue
                if corr < 0.32 or (info["matches"] < 6 and corr < 0.55):
                    continue
                inside = (
                    cv.erode(np.uint8(take), np.ones((9, 9), "uint8"), borderValue=0)
                    > 0
                )
                border = (
                    cv.dilate(np.uint8(target[roi]), np.ones((45, 45), "uint8")) > 0
                ) & (
                    cv.erode(
                        np.uint8(field[roi] & ~mask[roi]),
                        np.ones((9, 9), "uint8"),
                        borderValue=0,
                    )
                    > 0
                )
                sharp = 1.0
                if inside.sum() > 300 and border.sum() > 300:

                    def detail(a, sel):
                        gray = cv.GaussianBlur(
                            cv.cvtColor(a, cv.COLOR_BGR2GRAY), (3, 3), 0.65
                        )
                        return float(
                            np.percentile(abs(cv.Laplacian(gray, cv.CV_32F))[sel], 92)
                        )

                    sharp = min(
                        1.0, detail(patch, inside) / max(1.0, detail(img[roi], border))
                    )
                    row["relative_detail"] = sharp
                    if sharp < 0.27:
                        continue
                quality = (
                    corr
                    + 0.45 * fraction
                    + 0.16 * sharp
                    + 0.14 * (name == "slide")
                    + 0.04 * train
                )
                options.append((quality, idx, roi, take, patch, row))
            for _, idx, roi, take, patch, row in sorted(options, key=lambda o: -o[0]):

                use = take & (code[roi] == 0)
                if not use.any():
                    continue
                out[roi][use] = patch[use]
                code[roi][use] = idx + 1
                row["used"] = int(use.sum())
        # A fractional inverse warp can leave a one-pixel open seam at the rim.
        # Extend only a nearly complete face, by at most sqrt(5) pixels,
        # never sourcing from a different plane or recursively propagating.
        missing = part & (code == 0)
        if 0 < missing.sum() <= min(150, 0.01 * part.sum()):
            from scipy.spatial import cKDTree

            good = np.argwhere(part & (code > 0))
            pos = np.argwhere(missing)
            distance, near = cKDTree(good).query(pos)
            close = distance <= 5**0.5
            dst = tuple(pos[close].T)
            out[dst] = out[tuple(good[near[close]].T)]
            code[dst] = 9
            logs.append(dict(face=i, method="rim_extension", used=int(close.sum())))
    return out, code, logs
