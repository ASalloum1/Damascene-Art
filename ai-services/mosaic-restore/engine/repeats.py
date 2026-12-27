"""The parts of a lid's pattern that repeat.

Most lids are the same on the left and on the right, and square ones after a quarter turn too.
What is lost on one side is then still there on another.
"""

from itertools import product

import cv2 as cv
import numpy as np
from auto_face import polygon

# The shorter side of the lid seen from above, in pixels. All lengths here are in these pixels.
SIDE = 440
# How well the lid has to match its own moved picture, where 1 is exactly, before a lost part is
# copied from there. A star repeats in smaller turns than its lid, and is asked for more.
KEEPS, KEEPS_SMALL = 0.3, 0.45

MIRRORS = dict(
    left=np.array([[-1, 0], [0, 1]]),
    up=np.array([[1, 0], [0, -1]]),
    half=np.array([[-1, 0], [0, -1]]),
)
# Only a square lid has these too.
SQUARE = dict(
    main=np.array([[0, 1], [1, 0]]),
    other=np.array([[0, -1], [-1, 0]]),
    quarter=np.array([[0, -1], [1, 0]]),
    back=np.array([[0, 1], [-1, 0]]),
)


def halved(picture):
    """Half as large; a mask stays a mask."""
    if picture.dtype == bool:
        return cv.resize(np.uint8(picture), None, fx=0.5, fy=0.5, interpolation=cv.INTER_NEAREST) > 0
    return cv.resize(picture, None, fx=0.5, fy=0.5, interpolation=cv.INTER_AREA)


class Lid:
    """The lid seen from above. `up` leads there from the photo, and `down` back."""

    def __init__(self, face, shape):
        size = np.array(face["rectified_size"])
        self.size = tuple(int(n) for n in np.round(size * SIDE / size.min()))
        scale = np.diag([self.size[0] / size[0], self.size[1] / size[1], 1.0])
        self.up = scale @ np.array(face["image_to_face"])
        self.down = np.linalg.inv(self.up)
        self.inside = polygon(shape, np.float32(face["corners"]))
        self.square = size.max() / size.min() < 1.12
        self.middle = (np.array(self.size) - 1) / 2

    def flat(self, picture):
        return cv.warpPerspective(picture, self.up, self.size, flags=cv.INTER_AREA)

    def flat_mask(self, mask):
        return cv.warpPerspective(np.uint8(mask), self.up, self.size, flags=cv.INTER_NEAREST) > 0


def without_light(picture, fine, coarse):
    """The pattern alone: lines and pieces between these two sizes."""
    return cv.GaussianBlur(picture, (0, 0), fine) - cv.GaussianBlur(picture, (0, 0), coarse)


def alike(a, b, where):
    """How well two patterns match there: 1 for the same, 0 for nothing in common."""
    a, b = a[where], b[where]
    return float((a * b).sum() / np.sqrt((a * a).sum() * (b * b).sum() + 1e-6))


def moved(point, move):
    return cv.perspectiveTransform(np.float64(point)[None, None], move)[0, 0]


def full(move):
    """OpenCV gives a move without its last row when that is 0, 0, 1."""
    return np.vstack([np.float64(move), [0, 0, 1]]) if len(move) == 2 else np.float64(move)


def about(centre, turn):
    return np.vstack([np.c_[turn, centre - turn @ centre], [0, 0, 1.0]])


class Surroundings:
    """What is seen of the lid round the hole, to compare with the lid's own moved pictures."""

    def __init__(self, grey, seen, hole):
        y, x = np.where(hole)
        reach = 2 * int(0.2 * max(np.ptp(x), np.ptp(y))) + 1
        ring = cv.getStructuringElement(cv.MORPH_ELLIPSE, (reach, reach))
        self.grey, self.seen = grey, seen
        self.near = seen & (cv.dilate(np.uint8(hole), ring) > 0)
        self.pattern = without_light(grey, 1.2, 9)
        self.usable = cv.erode(np.uint8(seen), np.ones((3, 3)))
        self.size = grey.shape[::-1]

    def shared(self, move):
        usable = cv.warpPerspective(self.usable, move, self.size, flags=cv.INTER_NEAREST)
        return self.near & (usable > 0)

    def score(self, move):
        return alike(
            cv.warpPerspective(self.pattern, move, self.size), self.pattern, self.shared(move)
        )

    def fit(self, move):
        """The same move, adjusted until the two pictures lie on each other."""
        best = self.score(move), move
        for blur in (5, 2, 1):
            where = self.shared(best[1])
            if where.sum() < 500:
                break
            kind, start = cv.MOTION_AFFINE, np.eye(3, dtype="f")[:2]
            if blur == 1:
                kind, start = cv.MOTION_HOMOGRAPHY, np.eye(3, dtype="f")
            other = cv.warpPerspective(self.grey, best[1], self.size)
            found = aligned(
                without_light(self.grey, blur, 14), without_light(other, blur, 14), start, kind, where
            )
            if found is not None:
                new = np.linalg.inv(found) @ best[1]
                best = max(best, (self.score(new), new), key=lambda one: one[0])
        return best

    def shifted(self, move):
        """The move, shifted to where it fits best: corners that are a little off move the copy."""
        pattern = without_light(halved(self.grey), 1.2, 9)
        seen, near = np.uint8(halved(self.seen)), halved(self.near)
        scale = np.diag([0.5, 0.5, 1.0])
        small, size = scale @ move @ np.linalg.inv(scale), pattern.shape[::-1]
        copy = cv.GaussianBlur(cv.warpPerspective(pattern, small, size), (0, 0), 1.5)
        copied = cv.warpPerspective(seen, small, size, flags=cv.INTER_NEAREST)
        pattern = cv.GaussianBlur(pattern, (0, 0), 1.5)
        best = -1, 0, 0
        for down in range(-15, 16, 2):
            for right in range(-15, 16, 2):
                if right**2 + down**2 > 230:
                    continue
                by = np.float32([[1, 0, right], [0, 1, down]])
                where = near & (cv.warpAffine(copied, by, size, flags=cv.INTER_NEAREST) > 0)
                score = alike(cv.warpAffine(copy, by, size), pattern, where)
                best = max(best, (score - 0.002 * np.hypot(right, down), right, down))
        return np.float64([[1, 0, 2 * best[1]], [0, 1, 2 * best[2]], [0, 0, 1]]) @ move


def aligned(still, moving, start, kind, where):
    """The move that lays the second picture on the first, or None when there is none."""
    stop = (cv.TERM_CRITERIA_EPS + cv.TERM_CRITERIA_COUNT, 40, 1e-4)
    try:
        return full(cv.findTransformECC(still, moving, start, kind, stop, np.uint8(where) * 255, 1)[1])
    except cv.error:
        return None


def repeats(lid, round_hole):
    """Each mirror and turn of the lid, best first: how well its pattern keeps it, its name, and
    the move itself."""
    turns = {**MIRRORS, **SQUARE} if lid.square else MIRRORS
    found = {}
    for name, turn in turns.items():
        move = about(lid.middle, turn)
        found[name] = round_hole.fit(move)
        if found[name][0] < 0.45:
            again = round_hole.fit(round_hole.shifted(move))
            found[name] = max(found[name], again, key=lambda one: one[0])
    # One that failed can be two others after each other.
    for name in list(turns) * 2:
        if found[name][0] > 0.5:
            continue
        for a, b in product(turns, repeat=2):
            same = (turns[a] @ turns[b] == turns[name]).all()
            if same and min(found[a][0], found[b][0]) > 0.45:
                both = round_hole.fit(found[a][1] @ found[b][1])
                found[name] = max(found[name], both, key=lambda one: one[0])
    return ranked(found)


def small_turns(lid, round_hole):
    found = {}
    for angle in (45, -45, 30, -30) + (() if lid.square else (90, -90)):
        c, s = np.cos(np.deg2rad(angle)), np.sin(np.deg2rad(angle))
        found[str(angle)] = round_hole.fit(about(lid.middle, np.array([[c, -s], [s, c]])))
    return [one for one in ranked(found) if one[0] >= KEEPS_SMALL]


def ranked(found):
    return sorted(((score, name, move) for name, (score, move) in found.items()), key=lambda one: -one[0])


def true_middle(lid, moves, hole):
    """The point that the lid's pattern turns about. Where the pattern does not say, the middle of
    the hole."""
    kept = {name: move for score, name, move in moves if score >= KEEPS}
    half = kept.get("half")
    if half is None and "left" in kept and "up" in kept:
        half = kept["left"] @ kept["up"]
    middle = lid.middle.copy()
    if half is not None:
        for _ in range(40):
            middle = (middle + moved(middle, half)) / 2
    else:
        y, x = np.where(hole)
        around = np.array(cv.minEnclosingCircle(np.float32(np.c_[x, y]))[0])
        middle = np.where(np.abs(around - lid.middle) < 0.04 * SIDE, lid.middle, around)
        for name, axis in (("left", 0), ("up", 1)):
            if name in kept:
                for _ in range(40):
                    middle[axis] = (middle[axis] + moved(middle, kept[name])[axis]) / 2
    return middle if np.linalg.norm(middle - lid.middle) < 0.25 * SIDE else lid.middle


def copied(picture, lid, hole, free, moves):
    """The picture with the hole filled from the lid's other sides, and what is lost on all of
    them."""
    height, width = hole.shape
    size = width, height
    out, left = picture.copy(), hole.copy()
    usable = cv.erode(np.uint8(lid.inside & ~hole), np.ones((3, 3)))
    seen = np.float32(lid.inside & ~free)
    soft = max(4, 0.025 * max(size))
    for score, _, move in moves:
        if score < KEEPS or not left.any():
            continue
        move = lid.down @ move @ lid.up
        other = cv.warpPerspective(picture, move, size, flags=cv.INTER_CUBIC)
        there = cv.warpPerspective(usable, move, size, flags=cv.INTER_NEAREST) > 0
        light = spread(np.float32(picture) - other, seen * there, soft, 0.02)
        take = left & there
        out[take] = np.uint8(np.clip(other + np.clip(light, -40, 40), 0, 255))[take]
        left &= ~take
    return out, left


def spread(values, known, soft, floor):
    """The values where they are known, blurred over the places where they are not."""
    total = cv.GaussianBlur(values * known[..., None], (0, 0), soft)
    return total / (cv.GaussianBlur(known, (0, 0), soft)[..., None] + floor)
