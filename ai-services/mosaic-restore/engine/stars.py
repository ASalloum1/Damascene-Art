"""Stars cut from other boxes, each with its own border, and which of them suits a lid.

The pictures are not in the repository. Their folder holds square PNGs, `wood.png` for plain wood,
and `index.json`: for each star `file`, `sha`, `outline` (the corners of its border in the picture,
`[x, y]` each), `fold` (how often it looks the same in one turn) and `points` (how often what
surrounds it repeats).
"""

import json
from dataclasses import dataclass
from functools import cached_property

import cv2 as cv
import numpy as np
from repeats import about, aligned, alike, halved, without_light

# A star that continues what is still seen round the hole at least this well is the lid's own
# design: 1 would be exactly the same.
SAME = 0.45
# When another star says nearly the same, neither of them is the lid's own.
MARGIN = 0.08
# The part of the lost middle that a star of the lid's own design may leave open.
OPEN = 0.06
STEPS = 720  # directions in one turn


class Star:
    def __init__(self, folder, entry):
        self.name, self.fold, self.points = entry["file"], entry["fold"], entry["points"]
        self.picture = cv.imread(str(folder / entry["file"]))
        self.grey = cv.cvtColor(self.picture, cv.COLOR_BGR2GRAY)
        self.centre = (len(self.picture) - 1) / 2
        corners = np.array(entry["outline"], float) - self.centre
        self.radius = np.linalg.norm(corners, axis=1).max()
        # The border and the picture's place, both where the star's middle is 0 and its radius 1.
        self.outline = corners / self.radius
        half = self.centre
        self.to_picture = np.array([[self.radius, 0, half], [0, self.radius, half], [0, 0, 1]])

    @cached_property
    def inside(self):
        return drawn(self.outline, self.to_picture, self.grey.shape) > 0

    def turned(self, degrees):
        """Its outline after a turn."""
        c, s = np.cos(np.deg2rad(degrees)), np.sin(np.deg2rad(degrees))
        return self.outline @ np.array([[c, s], [-s, c]])

    def seen_on(self, place, size):
        """Its picture on the lid, as sharp as the lid is there."""
        scale = np.sqrt(abs(np.linalg.det(place[:2, :2]))) / self.radius
        grey = cv.GaussianBlur(np.float32(self.grey), (0, 0), max(0.3, 0.42 / scale))
        move = place @ np.linalg.inv(self.to_picture)
        return cv.warpPerspective(grey, move, size, borderMode=cv.BORDER_REPLICATE)


@dataclass
class Choice:
    star: Star
    # From the star's own units, in which its radius is 1, to the lid seen from above.
    place: np.ndarray
    # Whether it is the lid's own design, laid on its remains, or only one that looks alike.
    own_design: bool
    # How well it continues the remains (more is better), or its price (less is better).
    score: float


def read(folder):
    return [Star(folder, entry) for entry in json.loads((folder / "index.json").read_text())]


def drawn(outline, move, shape, fine=1):
    """The outline as a filled white shape. `fine` parts per pixel make its edge smooth."""
    corners = cv.perspectiveTransform(np.float64(outline)[None], move)[0]
    out = np.zeros((shape[0] * fine, shape[1] * fine), "uint8")
    if fine > 1:
        corners = (corners + 0.5) * fine
    cv.fillPoly(out, [np.int32(corners.round())], 255)
    return cv.resize(out, shape[::-1], interpolation=cv.INTER_AREA) if fine > 1 else out


class Middle:
    """The lost middle of a lid seen from above.

    `ground` is the lid with its own repeating parts copied into the hole, `core` what they do not
    fill, `room` where a star may lie, and `seen` what the photo itself shows."""

    def __init__(self, lid, photo, ground, core, room, seen):
        self.lid, self.ground, self.core, self.room, self.seen = lid, ground, core, room, seen
        self.photo, self.known = photo, lid.flat_mask(lid.inside) & ~core
        y, x = np.where(core)
        self.lost = np.c_[x, y] - lid.middle
        border = self.border(np.ones(2))
        self.radius = float(np.median(border) or np.median(border[border > 0]))
        self.repeats = self.count_repeats()

    def border(self, aspect):
        """How far the lost part reaches in each direction, where the star is round."""
        x, y = (self.lost / aspect).T
        out = np.zeros(STEPS)
        np.maximum.at(out, direction(x, y), np.hypot(x, y))
        return out

    def free(self, aspect):
        """How far a star may reach in each direction."""
        angle = np.arange(STEPS) * 2 * np.pi / STEPS
        way = np.c_[np.cos(angle), np.sin(angle)] * aspect
        steps = np.arange(1, max(self.room.shape))
        points = (self.lid.middle + way[:, None] * steps[None, :, None]).round().astype(int)
        x, y = points[..., 0], points[..., 1]
        on_lid = (x >= 0) & (y >= 0) & (x < self.room.shape[1]) & (y < self.room.shape[0])
        open_ = on_lid & self.room[np.where(on_lid, y, 0), np.where(on_lid, x, 0)]
        return np.where(open_.all(1), len(steps), (~open_).argmax(1)).astype(float)

    def count_repeats(self):
        """How often the pattern round the lost middle repeats in one turn: 8, 10 or 12 times, or
        None when it does not say."""
        angle = np.arange(STEPS) * 2 * np.pi / STEPS
        away = np.linspace(1.03, 1.12, 26)[:, None] * self.radius
        x = np.float32(self.lid.middle[0] + away * np.cos(angle))
        y = np.float32(self.lid.middle[1] + away * np.sin(angle))
        ring = cv.remap(cv.GaussianBlur(self.ground, (0, 0), 2.5), x, y, cv.INTER_LINEAR)
        known = cv.remap(np.uint8(self.known), x, y, cv.INTER_NEAREST) > 0
        ring = ring - cv.blur(ring, (121, 1))
        score = {}
        for n in (8, 10, 12):
            turns = [round(STEPS / n) * i for i in range(1, n) if round(STEPS / n) * i % (STEPS / 4)]
            score[n] = np.mean(
                [alike(ring, np.roll(ring, t, 1), known & np.roll(known, t, 1)) for t in turns]
            )
        second, best = sorted(score, key=score.get)[-2:]
        return best if score[best] > 0.3 and score[best] - score[second] > 0.15 else None


def direction(x, y):
    return np.round(np.arctan2(y, x) / 2 / np.pi * STEPS).astype(int) % STEPS


def choose(stars, middle, tone):
    """The stars that suit the lost middle, best first."""
    own = [
        one
        for one in same_design(stars, middle)
        if middle.repeats in (None, one.star.points) and uncovered(middle.core, one) < OPEN
    ]
    others = [one.score for one in own if one.star.name != own[0].star.name]
    known = own and own[0].score >= max([SAME, *(score + MARGIN for score in others)])
    return (own[:1] if known else []) + look_alikes(stars, middle, tone)


def uncovered(core, one):
    return (core & (drawn(one.star.outline, one.place, core.shape) == 0)).sum() / core.sum()


# ---------------------------------------------------------------- a star of the lid's own design


def fine_lines(picture):
    return without_light(picture, 1.8, 8)


def same_design(stars, middle):
    """How well each star continues what is seen round the hole, and where it does that best."""
    lid = middle.lid
    lines = fine_lines(middle.ground)
    small, known = halved(lines), halved(middle.known)
    least = middle.radius * (1 if lid.square else 0.8)
    most = min(min(lid.size) * 0.49, least * 2.3)
    sizes = np.exp(np.arange(np.log(least * 1.02), np.log(most), 0.03))
    found = []
    for star in stars:
        turns = (0, 45) if star.fold == 4 else (0, 180 / star.points)
        tries = [
            (score, about_middle(lid, radius, turn))
            for radius in sizes
            for score, turn in rough(star, radius, turns, small, known, lid.middle / 2)
        ]
        if tries:
            found.append((*max(tries, key=lambda one: one[0]), star))
    found.sort(key=lambda one: -one[0])
    best = [Choice(star, *settled(star, place, middle, lines)) for _, place, star in found[:4]]
    return sorted(best, key=lambda one: -one.score)


def about_middle(lid, radius, turn, aspect=(1, 1)):
    move = about(np.zeros(2), rotation(turn)) * [[radius], [radius], [1]]
    move[:2] *= np.array(aspect)[:, None]
    move[:2, 2] = lid.middle
    return move


def rotation(degrees):
    c, s = np.cos(np.deg2rad(degrees)), np.sin(np.deg2rad(degrees))
    return np.array([[c, -s], [s, c]])


def rough(star, radius, turns, lines, known, middle):
    """The score of each turn at this size, at half scale."""
    scale = radius / star.radius
    grey = cv.resize(np.float32(star.grey), None, fx=scale, fy=scale, interpolation=cv.INTER_AREA)
    own = halved(fine_lines(cv.GaussianBlur(grey, (0, 0), 0.3)))
    centre, size = (len(own) - 1) / 2, lines.shape[::-1]
    to_own = np.array([[radius / 2, 0, centre], [0, radius / 2, centre], [0, 0, 1]])
    shape = drawn(star.outline, to_own, own.shape)
    for turn in turns:
        move = cv.getRotationMatrix2D((centre, centre), -turn, 1)
        move[:, 2] += middle - centre
        inside = cv.warpAffine(shape, move, size, flags=cv.INTER_NEAREST) > 0
        where = inside & known
        if where.sum() >= max(150, 0.15 * inside.sum()):
            yield alike(cv.warpAffine(own, move, size), lines, where), turn


def settled(star, place, middle, lines):
    """The place, adjusted until the star lies on the lid's remains, and its score there."""
    size, grey = middle.lid.size, middle.ground

    def where(place):
        return (drawn(star.outline, place, grey.shape) > 0) & middle.known

    def score(place):
        return alike(fine_lines(star.seen_on(place, size)), lines, where(place))

    best = score(place), place
    for blur in (4, 2, 1.2):
        still, moving = (without_light(p, blur, 14) for p in (grey, star.seen_on(best[1], size)))
        found = aligned(still, moving, np.eye(3, dtype="f")[:2], cv.MOTION_AFFINE, where(best[1]))
        if found is None:
            break
        new = np.linalg.inv(found) @ best[1]
        long, short = np.linalg.svd(new[:2, :2])[1]
        if long / short > 1.3:
            break
        best = max(best, (score(new), new), key=lambda one: one[0])
    return best[1], True, best[0]


# ------------------------------------------------------------------------ one that looks alike


def busy(grey, where):
    """How small the pieces are, whether the photo is sharp or not."""
    lines = without_light(grey, 1.6, 6)
    slope = sum(np.abs(cv.Sobel(lines, cv.CV_32F, *way))[where].mean() for way in ((1, 0), (0, 1)))
    return float(slope) / float(np.abs(lines[where]).mean() + 1)


def look_alikes(stars, middle, tone):
    """Each star as large as the hole takes it, by its price: another colour, a part of the hole
    left open, pieces of another size, another count of points, and a stretch."""
    lid = middle.lid
    wide, high = np.percentile(np.abs(middle.lost), 97, axis=0)
    ratio = float(np.clip(wide / high, 1 / 1.5, 1.5))
    longer = not lid.square and (ratio > 1) == (lid.size[0] > lid.size[1])
    ratios = {1.0, ratio} if longer and abs(np.log(ratio)) > 0.12 else {1.0}
    pieces = busy(middle.photo, cv.erode(np.uint8(middle.seen), np.ones((5, 5))) > 0)
    best = {}
    for ratio in ratios:
        aspect = np.array([np.sqrt(ratio), 1 / np.sqrt(ratio)])
        free, border = middle.free(aspect), middle.border(aspect)
        for star in stars:
            for turn in (0, 45) if star.fold == 4 else (0,):
                outline = star.turned(turn)
                radius = largest(outline, free, border)
                if radius < 14:
                    continue
                place = about_middle(lid, radius, turn, aspect)
                one = Choice(star, place, False, 0)
                at = max(radius, 95)
                coarse = np.log(busy(*reduced(star, at)) / pieces * at / radius)
                one.score = (
                    0.9 * float(np.abs(star_tones(star) - tone).mean(0) @ [0.5, 1, 1]) / 20
                    + 3 * uncovered(middle.core, one)
                    + (1.2 * coarse if coarse > 0 else -5 * coarse)
                    + 0.7 * (middle.repeats not in (None, star.points))
                    + 0.4 * abs(np.log(ratio))
                )
                if id(star) not in best or one.score < best[id(star)].score:
                    best[id(star)] = one
    return sorted(best.values(), key=lambda one: one.score)


def largest(outline, free, border):
    """The radius at which the star covers the lost part, or the largest that fits."""
    points = np.concatenate(
        [np.linspace(a, b, 40, endpoint=False) for a, b in zip(outline, np.roll(outline, -1, 0))]
    )
    way, away = direction(*points.T), np.linalg.norm(points, axis=1)
    fits = np.sort(free[way] / away)[int(0.03 * len(points))]
    order = np.argsort(way)
    way, away = way[order], away[order]
    own = np.interp(
        np.arange(STEPS), np.r_[way - STEPS, way, way + STEPS], np.r_[away, away, away]
    )
    return min(fits, np.sort(border / own)[int(0.985 * STEPS)] * 1.01)


def reduced(star, radius):
    scale = radius / star.radius
    grey = cv.resize(star.grey, None, fx=scale, fy=scale, interpolation=cv.INTER_AREA)
    centre = (len(grey) - 1) / 2
    move = np.array([[radius, 0, centre], [0, radius, centre], [0, 0, 1]])
    return np.float32(grey), drawn(star.outline, move, grey.shape) > 0


def star_tones(star):
    return tones(star.picture, star.inside)


def tones(picture, where):
    """Dark, middle and light tones of a part of a picture, in Lab."""
    lab = cv.cvtColor(picture, cv.COLOR_BGR2LAB)[where].astype("f")
    return np.percentile(lab, [10, 50, 90], axis=0)
