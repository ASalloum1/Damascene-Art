"""Look for nested lozenges between opposed holes. All coordinates come from visible edges."""

from pathlib import Path
import cv2 as cv
import numpy as np
import json

cfg = json.loads(Path(__file__).with_name("config.json").read_text())


def pairs(mask, left):
    n, cc, stat, centers = cv.connectedComponentsWithStats(mask.astype("uint8"))
    areas = stat[:, 4]
    candidates = [
        j
        for j in range(1, n)
        if areas[j] >= cfg["min_unit_px"] ** 2
        and (left & (cc == j)).sum() >= areas[j] * cfg["min_pending_fraction"]
    ]
    if len(candidates) != 2:
        return None
    i, j = candidates
    if min(areas[i], areas[j]) < max(areas[i], areas[j]) * cfg["min_relative_area"]:
        return None
    delta = centers[j] - centers[i]
    distance = np.linalg.norm(delta)
    rel = np.sqrt(areas[candidates] / np.pi) / distance
    if min(rel) < 0.075 or max(rel) > 0.22:
        return None
    axis = delta / distance
    basis = np.stack([[axis[1], -axis[0]], axis])
    return np.isin(cc, candidates), centers[candidates].mean(0), basis, distance


def sample(im, xy, mode=cv.INTER_LINEAR):
    xy = np.ascontiguousarray(xy, dtype="f")
    flat = xy.reshape(-1, 1, 2)
    result = np.concatenate(
        [
            cv.remap(im, g, None, mode, borderMode=cv.BORDER_CONSTANT)[:, 0]
            for g in np.array_split(flat, 1 + len(flat) // 28000)
        ]
    )
    return result.reshape(xy.shape[:-1] + im.shape[2:])


def candidates(raw, mask, center, B, D):
    # Project into pair coordinates with a common scale. Never sample past the lid's central panel.
    S = 800
    M = np.column_stack([B * S / D, np.array([S * 0.25, S * 0.5]) - B @ center * S / D])
    panel = cv.warpAffine(raw, M, (S // 2, S), borderValue=(127, 127, 127))
    ok = cv.warpAffine(np.float32(~mask), M, (S // 2, S)) > 0.999
    g = cv.cvtColor(panel, cv.COLOR_BGR2GRAY)
    h = int(S * 0.5)
    gx = cv.GaussianBlur(g, (0, 0), 0.9)
    quads = []
    for im in [
        cv.Canny(gx, 35, 95),
        *(np.uint8(gx > t) * 255 for t in range(45, 236, 10)),
    ]:
        for c in cv.findContours(im, cv.RETR_LIST, cv.CHAIN_APPROX_NONE)[0]:
            area = cv.contourArea(c) / S**2
            if not 0.007 < area < 0.165:
                continue
            q = cv.approxPolyDP(c, 0.019 * cv.arcLength(c, 1), True)[:, 0]
            if len(q) != 4 or not cv.isContourConvex(q):
                continue
            v = q[
                [q[:, 1].argmin(), q[:, 0].argmax(), q[:, 1].argmax(), q[:, 0].argmin()]
            ]
            if len(set(map(tuple, v))) != 4:
                continue
            p = c[:, 0].astype(float)
            # Fit using the central span of each side. Check on distinct end segments.
            lines = []
            errs = []
            for a, b in zip(v, np.roll(v, -1, axis=0)):
                d = b - a
                t = (p - a) @ d / (d @ d)
                close = np.linalg.norm(p - a - t[:, None] * d, axis=1) < 0.022 * S
                fit = (t > 0.21) & (t < 0.79) & close
                hold = ((t > 0.06) & (t < 0.20) | (t > 0.8) & (t < 0.94)) & close
                if fit.sum() < 22 or hold.sum() < 9:
                    break
                dx, dy, x, y = cv.fitLine(
                    np.float32(p[fit]), cv.DIST_HUBER, 0, 0.01, 0.01
                ).ravel()
                line = np.float64([dy, -dx, -dy * x + dx * y])
                errs.append(np.median(np.abs(p[hold] @ line[:2] + line[2])) / S)
                lines.append(line)
            if len(lines) != 4 or max(errs) > 0.005:
                continue
            vv = np.cross(np.roll(lines, 1, axis=0), lines)
            if np.min(abs(vv[:, 2])) < 0.18:
                continue
            u = (vv[:, :2] / vv[:, 2, None] - [S * 0.25, h]) / S
            m = u.mean(0)
            w = (u[1, 0] - u[3, 0]) / 2
            l = (u[2, 1] - u[0, 1]) / 2
            if np.linalg.norm(m) > cfg["max_center_offset"] or min(w, l) < 0.045:
                continue
            if (
                max(np.linalg.norm(u - m - [[0, -l], [w, 0], [0, l], [-w, 0]], axis=1))
                > 0.022
            ):
                continue
            if not 0.87 < area / (2 * w * l) < 1.13:
                continue
            quads.append(dict(points=u, mid=m, w=w, l=l, err=max(errs)))
    return quads


def detect(raw, mask, left):
    pair = pairs(mask, left)
    if pair is None:
        return None, "no_pending_pair"
    region, center, B, D = pair
    quads = candidates(raw, mask, center, B, D)
    outer = [q for q in quads if 0.225 < q["l"] < 0.42 and 1.65 < q["l"] / q["w"] < 4]
    tiles = [
        q for q in quads if 0.058 < q["l"] < 0.16 and 0.86 < q["l"] / q["w"] < 1.17
    ]
    if not outer or not tiles:
        return None, "no_nested_unit"
    frame = max(outer, key=lambda a: a["l"])
    inset = [
        q
        for q in outer
        if 0.63 < q["l"] / frame["l"] < 0.90
        and 0.62 < q["w"] / frame["w"] < 0.91
        and np.linalg.norm(q["mid"] - frame["mid"]) < 0.022
    ]
    if not inset:
        return None, "no_inset"
    inner = min(inset, key=lambda a: abs(a["w"] / frame["w"] - a["l"] / frame["l"]))
    tile = max(tiles, key=lambda q: q["w"])
    if (
        np.linalg.norm(tile["mid"] - frame["mid"]) > 0.018
        or tile["w"] > frame["w"] * 0.86
    ):
        return None, "off_axis_unit"
    if not any(
        0.7 < q["w"] / tile["w"] < 0.94
        and np.linalg.norm(q["mid"] - tile["mid"]) < 0.009
        for q in tiles
    ):
        return None, "no_nested_outline"

    def native(q):
        return center + D * q["points"] @ B

    return (region, D, B, native(frame), native(inner), native(tile)), None


def extended(raw, mask, left):
    """Recover an interrupted outer rail using visible spans of a closed inset."""
    pair = pairs(mask, left)
    if pair is None:
        return None
    region, c, b, d = pair
    quads = candidates(raw, mask, c, b, d)
    inner = [q for q in quads if 0.20 < q["l"] < 0.35 and 1.65 < q["l"] / q["w"] < 4]
    tile = [q for q in quads if 0.058 < q["l"] < 0.16 and 0.86 < q["l"] / q["w"] < 1.17]
    if not inner or not tile:
        return None
    t = max(tile, key=lambda q: q["w"])
    if not any(
        0.7 < q["w"] / t["w"] < 0.94 and np.linalg.norm(q["mid"] - t["mid"]) < 0.009
        for q in tile
    ):
        return None
    # Prefer the interior contour observed across multiple thresholds.
    cluster = max(inner, key=lambda q: sum(abs(z["l"] - q["l"]) < 0.006 for z in inner))
    I = c + d * cluster["points"] @ b
    T = c + d * t["points"] @ b
    if np.linalg.norm(I.mean(0) - T.mean(0)) > 0.018 * d or t["w"] > cluster["w"]:
        return None
    g = cv.cvtColor(raw, cv.COLOR_BGR2GRAY).astype("f")
    mid = I.mean(0)
    lines = []
    for i in range(4):
        span = np.linspace(0.24, 0.76, 13)[:, None, None]
        pts = I[i] * (1 - span) + I[(i + 1) % 4] * span
        xy = mid + (pts - mid) * np.linspace(1.13, 1.52, 98)[None, :, None]
        if sample(np.float32(~mask), xy).min() < 0.999:
            return None
        values = sample(g, xy)
        slopes = values[:, :-10] - values[:, 10:]
        peaks = np.flatnonzero(
            (slopes[::2].mean(0) > 34)
            & (
                slopes[::2].mean(0)
                == cv.dilate(slopes[::2].mean(0)[:, None], np.ones((13, 1), "uint8"))[
                    :, 0
                ]
            )
        )
        if not len(peaks):
            return None
        k = peaks[-1]
        idx = np.arange(len(span))
        js = np.clip(np.arange(k - 6, k + 7), 0, slopes.shape[1] - 1)
        j = js[slopes[:, js].argmax(1)]
        measured = xy[idx, j + 5]
        dx, dy, x, y = cv.fitLine(
            np.float32(measured[::2]), cv.DIST_HUBER, 0, 0.01, 0.01
        ).ravel()
        line = np.float64([dy, -dx, -dy * x + dx * y])
        errors = np.abs(measured[1::2] @ line[:2] + line[2])
        if np.median(errors) > 0.003 * d or np.sum(slopes[idx, j][1::2] > 28) < 5:
            return None
        lines.append(line)
    hh = np.cross(np.roll(lines, 1, axis=0), lines)
    if np.min(abs(hh[:, 2])) < 0.18:
        return None
    F = hh[:, :2] / hh[:, 2, None]
    if np.linalg.norm(F.mean(0) - mid) > 0.02 * d or not cv.isContourConvex(
        np.float32(F)
    ):
        return None
    return region, d, b, F, I, T
