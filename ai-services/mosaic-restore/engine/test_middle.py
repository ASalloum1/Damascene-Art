"""A star over a lost middle, on drawn lids. Needs OpenCV, so laptop only."""

import unittest
import unittest.mock
from pathlib import Path
import cv2 as cv
import numpy as np
import lid
import colours
import middle
import repeats
import stars

SHAPE = (480, 480)
CORNERS = [[40, 40], [440, 40], [440, 440], [40, 440]]
CREAM, BROWN, RED = (140, 200, 225), (35, 60, 95), (40, 40, 170)
WOOD = np.full((60, 40, 3), BROWN, "uint8")


def drawn_star(points, colour, heart, size=301, reach=140):
    """A picture of a star with a heart, and its entry in the index."""
    centre = (size - 1) / 2
    turn = np.arange(2 * points) * np.pi / points
    away = np.where(np.arange(2 * points) % 2, 0.6 * reach, reach)
    outline = centre + away[:, None] * np.c_[np.cos(turn), np.sin(turn)]
    picture = np.full((size, size, 3), 128, "uint8")
    cv.fillPoly(picture, [np.int32(outline.round())], colour, cv.LINE_AA)
    for angle in turn[::2]:
        tip = centre + 0.7 * reach * np.array([np.cos(angle), np.sin(angle)])
        cv.circle(picture, tuple(int(n) for n in tip.round()), reach // 12, heart, -1, cv.LINE_AA)
    cv.circle(picture, (int(centre), int(centre)), reach // 4, heart, -1, cv.LINE_AA)
    return picture, dict(file=f"{points}.png", outline=outline.tolist(), fold=points, points=points)


def star(picture, entry):
    made = stars.Star.__new__(stars.Star)
    with unittest.mock.patch.object(stars.cv, "imread", return_value=picture):
        made.__init__(Path("."), entry)
    return made


def lid_with(picture=None, radius=70):
    """A lid of cream and brown frames, with this star in its middle."""
    y, x = np.indices(SHAPE)
    frame = np.maximum(np.abs(x - 239.5), np.abs(y - 239.5)) // 14
    out = np.uint8(np.where((frame % 2)[..., None], CREAM, BROWN))
    if picture is not None:
        scale = radius / 140
        small = cv.resize(picture, None, fx=scale, fy=scale, interpolation=cv.INTER_AREA)
        on = np.any(np.abs(np.int32(small) - 128) > 6, 2)
        corner = 240 - len(small) // 2
        out[corner : corner + len(small), corner : corner + len(small)][on] = small[on]
    grain = np.random.default_rng(2).normal(0, 2, (*SHAPE, 1))
    return np.uint8(np.clip(out + grain, 0, 255))


def circle(x, y, radius):
    out = np.zeros(SHAPE, "uint8")
    cv.circle(out, (x, y), radius, 1, -1)
    return out > 0


class LostMiddle(unittest.TestCase):
    def setUp(self):
        self.face = lid.from_corners(SHAPE, CORNERS)

    def spoiled(self, photo, damage):
        out = photo.copy()
        out[damage] = 0
        return out

    def test_the_lids_other_side_fills_what_it_shows(self):
        # The damage reaches over the middle to the right only. The left side shows the same.
        photo = lid_with()
        damage = circle(240, 240, 30) | circle(300, 240, 45)
        spoiled = self.spoiled(photo, damage)
        flat = repeats.Lid(self.face, SHAPE)
        grey = flat.flat(np.float32(cv.cvtColor(spoiled, cv.COLOR_BGR2GRAY)))
        seen = flat.flat_mask(flat.inside) & ~flat.flat_mask(damage)
        around = repeats.Surroundings(grey, seen, flat.flat_mask(damage))
        found = repeats.repeats(flat, around)
        out, left = repeats.copied(spoiled, flat, damage, damage, found)
        self.assertTrue(left[235:245, 235:245].all())
        self.assertFalse(left[:, 290:].any())
        filled = damage & ~left
        self.assertLess(np.abs(np.int32(out) - photo)[filled].mean(), 6)

    def test_a_star_of_the_lids_own_design_lies_on_its_remains(self):
        own, other = drawn_star(8, RED, CREAM), drawn_star(12, RED, CREAM)
        photo = lid_with(own[0])
        damage = circle(250, 245, 48)
        choices = []
        with unittest.mock.patch.object(
            stars, "choose", side_effect=lambda *a: choices.extend(choose(*a)) or choices
        ):
            laid = middle.lay(self.spoiled(photo, damage), damage, self.face, [star(*other), star(*own)], WOOD)
        self.assertEqual((laid.star, choices[0].own_design), ("8.png", True))
        self.assertLess(np.abs(np.int32(laid.picture) - photo)[damage].mean(), 15)
        self.assertTrue((laid.picture == photo)[~damage].all())

    def test_no_star_for_a_middle_that_is_there(self):
        beside, over = circle(110, 110, 30), circle(230, 250, 30)
        self.assertIsNone(middle.hole_in_the_middle(beside, self.face))
        self.assertTrue((middle.hole_in_the_middle(beside | over, self.face) == over).all())


choose = stars.choose


class Colours(unittest.TestCase):
    def setUp(self):
        photo = lid_with()
        seen = repeats.Lid(lid.from_corners(SHAPE, CORNERS), SHAPE).inside
        self.lid = colours.lid_materials(photo, seen, circle(240, 240, 40))

    def recoloured(self, picture, entry):
        made = star(picture, entry)
        return colours.recoloured(made.picture, made.inside, made.fold, self.lid), made.inside

    def far_from_the_lid(self, picture, where):
        lab = colours.lab_of(picture)[where]
        return float((colours.distances(lab, self.lid.colour).min(1) > 20).mean())

    def test_the_star_gets_the_lids_materials(self):
        picture, entry = drawn_star(8, (200, 60, 30), (60, 220, 90))  # blue and green
        out, inside = self.recoloured(picture, entry)
        self.assertGreater(self.far_from_the_lid(picture, inside), 0.9)
        # Only the lines between two pieces are neither one nor the other.
        self.assertLess(self.far_from_the_lid(out, inside), 0.05)
        # Its light pieces are still the light ones.
        light = colours.lab_of(out)[..., 0]
        self.assertGreater(light[150, 150], light[150, 205] + 30)

    def test_two_shades_of_one_piece_stay_one_material(self):
        middling = 95, 128, 152
        picture, entry = drawn_star(8, middling, CREAM)
        y, x = np.indices(picture.shape[:2])
        shade = np.int32(26 * np.sign(np.sin(x / 9) * np.sin(y / 9)))[..., None]
        wood = np.all(np.abs(np.int32(picture) - middling) < 3, 2, keepdims=True)
        picture = np.uint8(np.clip(picture + shade * wood, 0, 255))
        out, _ = self.recoloured(picture, entry)
        light = [np.ptp(np.percentile(colours.lab_of(p)[wood[..., 0]][:, 0], [5, 95])) for p in (picture, out)]
        self.assertLess(light[1], 1.4 * light[0])

    def test_glare_is_not_a_material(self):
        photo = lid_with()
        photo[60:140, 60:420] = 255
        seen = repeats.Lid(lid.from_corners(SHAPE, CORNERS), SHAPE).inside
        found = colours.lid_materials(photo, seen, circle(240, 240, 40))
        self.assertLess(found.colour[:, 0].max(), 90)


if __name__ == "__main__":
    unittest.main()
