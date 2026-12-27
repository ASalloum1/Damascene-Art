"""A star for a lid whose middle is gone.

The engine continues what it can see. A lost middle has nothing like it elsewhere on the lid, so
the engine leaves it open or smears it. Here the lid's own mirrored and turned parts first fill
what they can. What is lost on every side gets one whole star with its own border: of the lid's
own design when what is left of it shows that, else the one that suits it best. It is cut from
another box and laid in this lid's own woods and shell, so it is a proposal, not the star that
this box had.
"""

from dataclasses import dataclass

import colours
import cv2 as cv
import numpy as np
import stars as cut
from repeats import Lid, Surroundings, copied, repeats, small_turns, true_middle

# How far from the lid's middle the hole may begin, as a part of the lid's shorter side.
NEAR = 0.1
# Pixels of the photo. A gap that is less deep than this is closed without a star.
CLOSED = 3


@dataclass
class Laid:
    picture: np.ndarray
    hole: np.ndarray
    # What the lid shows nowhere else, and how deep that is as a part of its shorter side.
    left: np.ndarray
    lost: float
    star: str


def read(folder):
    """The stars and the wood of a folder, for `lay`."""
    return cut.read(folder), cv.imread(str(folder / "wood.png"))


def hole_in_the_middle(damage, face):
    """The damage over the lid's middle."""
    count, parts = cv.connectedComponents(np.uint8(damage))
    size = np.float64(face["rectified_size"])
    to_lid = np.float64(face["image_to_face"])
    best = 1, None
    for i in range(1, count):
        y, x = np.where(parts == i)
        on_lid = cv.perspectiveTransform(np.float32(np.c_[x, y])[None], to_lid)[0]
        away = np.linalg.norm(on_lid - size / 2, axis=1).min() / size.min()
        best = min(best, (away, i))
    hole = parts == best[1]
    if best[0] > NEAR or (hole & ~Lid(face, hole.shape).inside).sum() > 0.1 * hole.sum():
        return None
    return hole


def lay(photo, damage, face, stars, wood):
    """The photo with its lost middle filled, or None when no star is needed or none fits."""
    hole = hole_in_the_middle(damage, face)
    if hole is None:
        return None
    lid = Lid(face, hole.shape)
    grey = cv.GaussianBlur(cv.cvtColor(photo, cv.COLOR_BGR2GRAY), (0, 0), 0.6)
    grey = lid.flat(np.float32(grey))
    on_lid, free, flat_hole = (lid.flat_mask(m) for m in (lid.inside, damage, hole))
    round_hole = Surroundings(grey, on_lid & ~free, flat_hole)
    moves = repeats(lid, round_hole)
    lid.middle = true_middle(lid, moves, flat_hole)
    moves += small_turns(lid, round_hole)
    ground, left = copied(photo, lid, hole, damage, moves)
    core = lid.flat_mask(left)
    deep = cv.distanceTransform(np.uint8(np.pad(left, 1)), cv.DIST_L2, 5).max()
    if not core.any() or deep < CLOSED:
        return None
    flat_ground = lid.flat(np.float32(cv.cvtColor(ground, cv.COLOR_BGR2GRAY)))
    room = without_islands(on_lid & free, 0.004 * flat_hole.sum())
    middle = cut.Middle(lid, grey, flat_ground, core, room, on_lid & ~free)
    seen = lid.inside & ~damage
    # The best comes first. The others are there for a customer who wants to choose.
    choices = cut.choose(stars, middle, cut.tones(photo, seen))
    if not choices:
        return None
    picture = with_star(photo, damage, hole, ground, left, lid, choices[0], wood)
    return Laid(picture, hole, left, deep / shorter_side(face), choices[0].star.name)


def without_islands(room, small):
    """The room with the small seen spots in it: a star may cover those."""
    room = room.copy()
    count, parts, stats, _ = cv.connectedComponentsWithStats(np.uint8(~room))
    for i in range(1, count):
        if stats[i, cv.CC_STAT_AREA] < small:
            room[parts == i] = True
    return room


def shorter_side(face):
    corners = np.float32(face["corners"])
    if len(corners) == 4:
        return np.linalg.norm(corners - np.roll(corners, 1, 0), axis=1).min()
    return np.sqrt(cv.contourArea(corners))


def with_star(photo, damage, hole, ground, left, lid, choice, wood):
    star, seen = choice.star, lid.inside & ~damage
    place = lid.down @ choice.place
    edge = np.float32(cut.drawn(star.outline, place, hole.shape, fine=4))[..., None] / 255
    on = edge[..., 0] > 0.99
    lid_has = colours.lid_materials(photo, seen, hole)
    picture = colours.recoloured(star.picture, star.inside, star.fold, lid_has)
    laid = as_sharp(placed(picture, star, place, hole.shape), on, photo, seen)
    if choice.own_design:
        laid = colours.lit_like_remains(laid, photo, on & seen)
    else:
        laid = colours.lit_like_lid(laid, photo, on, seen)
    out = np.float32(ground)
    if (left & ~on).any():
        out = np.where(left[..., None], plain_wood(photo, seen, hole, wood), out)
    out = out * (1 - edge) + laid * edge
    changed = damage & (hole | on)
    result = photo.copy()
    result[changed] = np.uint8(np.clip(out, 0, 255))[changed]
    return result


def placed(picture, star, place, shape):
    move = place @ np.linalg.inv(star.to_picture)
    at = np.float64([[star.centre, star.centre]] * 3) + [[0, 0], [1, 0], [0, 1]]
    middle, right, below = cv.perspectiveTransform(at[None], move)[0]
    smaller = 1 / np.sqrt(abs(np.linalg.det([right - middle, below - middle])))
    if smaller > 1.2:
        picture = cv.GaussianBlur(picture, (0, 0), 0.45 * smaller)
    return cv.warpPerspective(
        picture, move, shape[::-1], flags=cv.INTER_CUBIC, borderMode=cv.BORDER_REPLICATE
    )


def as_sharp(star, on, photo, seen):
    """The star, blurred until it is no sharper than the photo."""

    def sharpness(picture, where):
        grey = np.float32(cv.cvtColor(np.uint8(np.clip(picture, 0, 255)), cv.COLOR_BGR2GRAY))
        lines = np.abs(cut.without_light(grey, 1.6, 6))[where].mean() + 0.5
        return np.abs(cv.Laplacian(grey, cv.CV_32F))[where].mean() / lines

    most = 1.05 * sharpness(photo, seen)
    soft = star
    for blur in (0.5, 0.65, 0.8, 1, 1.2, 1.5):
        if sharpness(soft, on) <= most:
            break
        soft = cv.GaussianBlur(star, (0, 0), blur)
    return soft


def plain_wood(photo, seen, hole, wood):
    """Wood in the colour of the calmest places near the hole, for what the star leaves open."""
    height, width = hole.shape
    grey = np.float32(cv.cvtColor(photo, cv.COLOR_BGR2GRAY))
    steps = round(0.04 * np.hypot(height, width))
    near = seen & (cv.dilate(np.uint8(hole), np.ones((3, 3)), iterations=steps) > 0)
    near = near if near.any() else seen
    pattern = cv.GaussianBlur(np.abs(grey - cv.GaussianBlur(grey, (0, 0), 4)), (0, 0), 2)[near]
    colour = np.float32(cv.cvtColor(photo, cv.COLOR_BGR2LAB)[near])
    usual = np.abs(colour[:, 0] - np.median(colour[:, 0])) < 45
    calm = colour[(pattern <= np.quantile(pattern, 0.3)) & usual]
    colour = np.median(calm if len(calm) > 50 else colour, axis=0)
    size = wood.shape[1] * height // wood.shape[0] // 2, height // 2
    grain = cv.resize(wood, size, interpolation=cv.INTER_AREA)
    grain = np.float32(cv.cvtColor(grain, cv.COLOR_BGR2LAB)[..., 0])
    grain -= cv.GaussianBlur(grain, (0, 0), height / 12)
    grain = np.vstack([np.hstack([grain, grain[:, ::-1]]), np.hstack([grain, grain[:, ::-1]])[::-1]])
    repeats_ = 1 + height // len(grain), 1 + width // grain.shape[1]
    lab = np.tile(np.float32(colour), (height, width, 1))
    lab[..., 0] += 0.8 * np.tile(grain, repeats_)[:height, :width]
    return cv.cvtColor(np.uint8(np.clip(lab, 0, 255)), cv.COLOR_LAB2BGR)
