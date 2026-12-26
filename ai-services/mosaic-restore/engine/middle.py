"""A star for a lid whose middle is gone.

The engine continues what it can see. A lost middle has nothing like it elsewhere on the lid,
so it stays open. Then it gets a star cut from another box, straightened to this lid and in its
tones. That is a proposal, not the star this box had.

The pictures are not in the repository. Their folder holds `index.json` with the fields that
`inlay/paint.py` reads too: `file`, `size`, `aspect`, `tone`, `sha`, and `tips`, the left, top,
right and bottom end of the star in its picture.
"""

import json
import cv2 as cv
import numpy as np
from auto_face import polygon

# How far from the lid's middle the hole may begin, and how large the star may get (its radius),
# as parts of the lid's shorter side. A long hole stretches the star, by this much at most.
NEAR, LARGEST, STRETCH = 0.1, 0.48, 1.4
# Pixels over which the star blends into what surrounds it.
SOFT = 3


def tones(picture, where):
    """Dark, middle and light tones of a part of a picture, in Lab."""
    lab = cv.cvtColor(picture, cv.COLOR_BGR2LAB)[where].astype("f")
    return np.percentile(lab, [10, 50, 90], axis=0)


def disc(size):
    y, x = np.mgrid[:size, :size] - (size - 1) / 2
    return np.hypot(x, y) < size / 2 - 1


def hole_in_the_middle(holes, face):
    """The hole over the lid's middle, with the star's centre and its two radii on the
    straightened lid."""
    count, parts = cv.connectedComponents(np.uint8(holes))
    size = np.float64(face["rectified_size"])
    best = None
    for i in range(1, count):
        y, x = np.where(parts == i)
        on_lid = cv.perspectiveTransform(
            np.float32(np.c_[x, y])[None], np.float64(face["image_to_face"])
        )[0]
        away = np.linalg.norm(on_lid - size / 2, axis=1).min() / size.min()
        if best is None or away < best[0]:
            best = away, parts == i, on_lid
    if best is None or best[0] > NEAR:
        return None
    away, hole, on_lid = best
    if (hole & ~polygon(hole.shape, np.float32(face["corners"]))).sum() > 0.1 * hole.sum():
        return None
    centre = size / 2 if away * size.min() < 2 else on_lid.mean(0)
    reach = np.percentile(np.abs(on_lid - centre), 95, axis=0)
    shape = np.sqrt(np.clip(reach[0] / reach[1], 1 / STRETCH, STRETCH)) ** np.array([1, -1])
    radius = np.linalg.norm((on_lid - centre) / shape, axis=1).max()
    return hole, centre, np.minimum(radius * shape, LARGEST * size)


def choose(folder, around, across):
    """The star nearest to the lid in tone and colour that is sharp enough at this size."""
    best = None
    for unit in json.loads((folder / "index.json").read_text()):
        star = cv.imread(str(folder / unit["file"]))
        if star is None or star.shape[0] != star.shape[1] or not 0.8 < unit["aspect"] < 1.25:
            continue
        own = tones(star, disc(len(star)))
        cost = np.abs(own - around).mean(0) @ [0.5, 1, 1] / 20
        cost += 0.6 * max(0, np.log(across / len(star)))
        if best is None or cost < best[0]:
            best = cost, star, own
    return best and best[1:]


def toned(star, own, around):
    lab = cv.cvtColor(star, cv.COLOR_BGR2LAB).astype("f")
    light = (around[2, 0] - around[0, 0]) / max(1, own[2, 0] - own[0, 0])
    shift = around[1] - own[1]
    lab[..., 0] = (lab[..., 0] - own[1, 0]) * np.clip(light, 0.8, 1.2) + own[1, 0]
    lab[..., 0] += 0.7 * np.clip(shift[0], -25, 25)
    lab[..., 1:] += 0.6 * np.clip(shift[1:], -12, 12)
    return cv.cvtColor(np.uint8(np.clip(lab, 0, 255)), cv.COLOR_LAB2BGR)


def lay(picture, holes, mask, face, folder):
    """The picture with a star over the lid's lost middle, and the pixels of the hole that it
    fills. None when no hole covers the middle or no star fits."""
    found = hole_in_the_middle(holes, face)
    if found is None:
        return None
    hole, centre, radii = found
    back = np.float64(face["face_to_image"])
    ends = np.float32([[centre - [radii[0], 0], centre + [radii[0], 0]]])
    across = np.linalg.norm(np.diff(cv.perspectiveTransform(ends, back)[0], axis=0))
    seen = polygon(mask.shape, np.float32(face["corners"])) & ~mask
    around = tones(picture, seen)
    chosen = choose(folder, around, across)
    if chosen is None:
        return None
    star, own = chosen
    star = toned(star, own, around)
    size = len(star)
    if size > 1.2 * across:
        star = cv.GaussianBlur(star, (0, 0), 0.42 * size / across)
    step, corner = 2 * radii / size, centre - radii
    place = back @ np.float64([[step[0], 0, corner[0]], [0, step[1], corner[1]], [0, 0, 1]])
    shape = mask.shape[::-1]
    round_ = cv.warpPerspective(np.uint8(disc(size)), place, shape) > 0
    # The whole star, wherever the box was damaged: half of one under a ragged edge looks torn.
    zone = round_ & (mask | hole)
    depth = cv.distanceTransform(np.uint8(np.pad(zone, 1)), cv.DIST_L2, 5)[1:-1, 1:-1]
    blend = np.clip(depth / SOFT, 0, 1)[..., None]
    ground = cv.inpaint(picture, np.uint8(hole), 3, cv.INPAINT_TELEA)
    laid = cv.warpPerspective(star, place, shape, flags=cv.INTER_CUBIC)
    out = picture.copy()
    out[zone] = np.uint8(np.clip(ground * (1 - blend) + laid * blend, 0, 255))[zone]
    return out, hole & round_
