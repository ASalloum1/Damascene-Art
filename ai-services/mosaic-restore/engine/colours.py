"""A star from another box, in the woods and the shell of the lid that it is laid on.

A tone laid over the whole star leaves it foreign: its red stays red on a box without red. So each
of the star's materials is replaced by one that this lid has. Two of them may become the same one,
as a lid often has fewer.
"""

from dataclasses import dataclass
from itertools import product

import cv2 as cv
import numpy as np
from repeats import spread

# Colours are in Lab: lightness from 0 to 100, then two for the hue.
# Materials nearer than this are one material.
ONE = 9
# How far a piece strays from its material's colour, and how much the same piece elsewhere counts.
SHADE, ELSEWHERE = 7, 4
# How strongly lightness counts beside the hue: light falls differently on two photos.
LIGHTNESS = np.float32([0.7, 1, 1])
# Lighter than this is glare on the varnish or a white background, not a material.
GLARE = 96
# From here on two materials are easy to tell apart. Nearer ones that touch are mostly two shades
# of one piece.
CLEAR = 25
# What counts beside another colour: a lost contrast between two pieces that touch, a new one
# between two shades of one piece, a material used much more than the lid does, and light and dark
# the other way round.
FLAT, TORN, CROWDED, TURNED = 3, 1, 25, 0.3


@dataclass
class Materials:
    colour: np.ndarray
    grain: np.ndarray  # how much one piece varies
    share: np.ndarray


def lab_of(picture):
    return cv.cvtColor(np.float32(picture) / 255, cv.COLOR_BGR2LAB)


def picture_of(lab):
    lab[..., 0] = np.clip(lab[..., 0], 0, 100)
    return np.clip(cv.cvtColor(lab, cv.COLOR_LAB2BGR), 0, 1) * 255


def materials(lab, where, count, chance=None):
    """The materials there. `chance` says how likely each pixel is looked at."""
    light, box = lab[..., 0], np.ones((3, 3), "uint8")
    # Inside a piece, away from the lines between two.
    calm = where & (cv.dilate(light, box) - cv.erode(light, box) < 7)
    if calm.sum() < 400:
        calm = where
    pixels, chance = lab[calm], None if chance is None else chance[calm] / chance[calm].sum()
    few = min(12000, len(pixels))
    pixels = pixels[np.random.default_rng(1).choice(len(pixels), few, p=chance)]
    cv.setRNGSeed(1)
    stop = (cv.TERM_CRITERIA_EPS + cv.TERM_CRITERIA_MAX_ITER, 40, 0.2)
    count = min(count, len(pixels))
    label = cv.kmeans(pixels * LIGHTNESS, count, None, stop, 3, cv.KMEANS_PP_CENTERS)[1][:, 0]
    groups = [pixels[label == i] for i in range(count) if (label == i).any()]
    while len(groups) > 1:
        apart = distances(np.float32([np.median(g, axis=0) for g in groups]))
        i, j = np.unravel_index((apart + 1e3 * np.eye(len(groups))).argmin(), apart.shape)
        if apart[i, j] > ONE:
            break
        groups[i] = np.vstack([groups[i], groups.pop(j)])
    share = np.float32([len(g) for g in groups]) / few
    kept = [(g, s) for g, s in zip(groups, share) if s > 0.01]
    colour = np.float32([np.median(g, axis=0) for g, _ in kept])
    grain = np.float32([np.abs(g - c).mean(0) for (g, _), c in zip(kept, colour)])
    share = np.float32([s for _, s in kept])
    return Materials(colour, grain, share / share.sum())


def distances(a, b=None):
    a, b = a * LIGHTNESS, (a if b is None else b) * LIGHTNESS
    return np.linalg.norm(a[..., None, :] - b, axis=-1)


def touching(label, where, count):
    """How much of all the lines between pieces runs between each two materials."""
    out = np.zeros((count, count))
    for a, b in ((np.s_[:, 3:], np.s_[:, :-3]), (np.s_[3:], np.s_[:-3])):
        both = where[a] & where[b]
        np.add.at(out, (label[a][both], label[b][both]), 1)
    out += out.T
    np.fill_diagonal(out, 0)
    return out / max(1, out.sum())


def match(star, lid, lines):
    """For each material of the star, the one of the lid that takes its place."""
    count = len(star.share)
    price = distances(star.colour, lid.colour) + 5 * np.maximum(0, np.log(0.05 / lid.share))
    # The four nearest of each: more never win, and all of them are too many to try.
    nearest = np.argsort(price, axis=1)[:, :4]
    picks = np.array(list(product(range(nearest.shape[1]), repeat=count)), "uint8")
    picks = np.take_along_axis(nearest.T, picks, axis=0)
    # A small piece in a strong colour is seen too.
    weight = star.share / 2 + np.sqrt(star.share) / np.sqrt(star.share).sum() / 2
    total = price[np.arange(count), picks] @ weight
    apart, apart_after = distances(star.colour), distances(lid.colour)
    light, light_after = star.colour[:, 0], lid.colour[:, 0]
    for i, j in product(range(count), repeat=2):
        a, b = picks[:, i], picks[:, j]
        if i < j and lines[i, j] > 0.002:
            if apart[i, j] >= CLEAR:
                change = FLAT * np.maximum(0, CLEAR - apart_after[a, b])
            else:
                change = TORN * np.maximum(0, apart_after[a, b] - apart[i, j] - 5)
            total += lines[i, j] * change
        if light[i] > light[j] + 5:
            much = TURNED * np.sqrt(star.share[i] * star.share[j])
            total += much * np.maximum(0, light_after[b] - light_after[a])
    for i, share in enumerate(lid.share):
        total += CROWDED * np.maximum(0, (picks == i) @ star.share - 2 * share - 0.05)
    return picks[total.argmin()]


def lid_materials(photo, seen, hole):
    """The lid's materials, those near the hole first of all: a border often has others."""
    lab = lab_of(photo)
    away = cv.distanceTransform(np.uint8(~hole), cv.DIST_L2, 5)
    chance = np.exp(-away / (0.25 * np.sqrt((seen | hole).sum())))
    return materials(lab, seen & (lab[..., 0] < GLARE), 9, chance)


def parts(lab, inside, fold):
    """The star's materials, and how much of each every pixel is.

    Two shades within one piece can look like two materials. A star is the same after each of its
    turns, so what the same piece is elsewhere decides between such near ones."""
    own = materials(lab, inside, 8)
    away = distances(lab, own.colour)
    part = np.exp((away.min(-1, keepdims=True) ** 2 - away**2) / (2 * SHADE**2))
    part /= part.sum(-1, keepdims=True)
    size = inside.shape[::-1]
    middle = (size[0] - 1) / 2, (size[1] - 1) / 2
    turned = np.zeros_like(part)
    for i in range(fold):
        turn = cv.getRotationMatrix2D(middle, 360 * i / fold, 1)
        for first in range(0, part.shape[-1], 4):  # OpenCV turns four layers at once
            layers = np.s_[..., first : first + 4]
            turned[layers] += cv.warpAffine(part[layers], turn, size).reshape(turned[layers].shape)
    turned = cv.GaussianBlur(turned / fold, (0, 0), 2).reshape(part.shape)
    part *= (turned + 0.01) ** ELSEWHERE
    part /= part.sum(-1, keepdims=True)
    label = part.argmax(-1)
    share = np.bincount(label[inside], minlength=len(own.share)) / inside.sum()
    own.share = np.maximum(np.float32(share), 0.001)
    return own, part, label


def recoloured(picture, inside, fold, lid):
    """The star's picture in the lid's materials, with the grain of its own pieces."""
    lab = lab_of(picture)
    own, part, label = parts(lab, inside, fold)
    taken = match(own, lid, touching(label, inside, len(own.share)))
    grain = np.clip((lid.grain[taken] + 1) / (own.grain + 1), [0.6, 0.3, 0.3], [1.3, 1, 1])
    out = np.zeros_like(lab)
    for i, new in enumerate(taken):
        out += part[..., i, None] * ((lab - own.colour[i]) * grain[i] + lid.colour[new])
    return picture_of(out)


def lit_like_remains(star, photo, both):
    """The star in the light and colour of the lid's own remains under it."""
    y, x = np.where(both)
    soft = 0.09 * np.hypot(np.ptp(x), np.ptp(y))
    light = spread(np.float32(photo) - star, np.float32(both), soft, 0.05)
    return star + np.clip(light, -30, 30)


def lit_like_lid(star, photo, on, seen):
    """The star with the lid's fall of light from one side to the other."""
    grey = np.float32(cv.cvtColor(cv.GaussianBlur(photo, (0, 0), 9), cv.COLOR_BGR2GRAY))
    y, x = np.where(seen)
    some = slice(None, None, max(1, len(y) // 20000))
    plane = np.c_[x, y, np.ones(len(x))][some]
    right, down, _ = np.linalg.lstsq(plane, grey[seen][some], rcond=None)[0]
    rows, columns = np.indices(seen.shape)
    middle = np.argwhere(on).mean(0)
    light = right * (columns - middle[1]) + down * (rows - middle[0])
    return star * (1 + np.clip(light, -22, 22) / max(60.0, grey[seen].mean()))[..., None]
