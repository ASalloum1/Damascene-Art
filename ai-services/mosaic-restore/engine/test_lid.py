"""Marked corners, and strokes that cross the rim. Needs OpenCV, so laptop only."""

import unittest
from unittest.mock import patch
import cv2 as cv
import numpy as np
import lid
from inlay.limit import assess
from engine2110.edges import recover

SHAPE = (480, 640)
QUAD = [[120, 90], [520, 80], [560, 400], [90, 410]]
# A bevelled lid seen at an angle.
OCTAGON = [[176, 104], [449, 101], [554, 143], [571, 240], [469, 326], [149, 326], [49, 241], [68, 146]]


def photo():
    y, x = np.indices(SHAPE)
    tiles = np.uint8(60 + 120 * ((x // 14 + y // 14) % 2))
    return np.stack([tiles, tiles, np.uint8(tiles * 0.8)], 2)


def box(x0, y0, x1, y1):
    m = np.zeros(SHAPE, bool)
    m[y0:y1, x0:x1] = True
    return m


class Corners(unittest.TestCase):
    def test_any_start_and_direction_is_the_same_lid(self):
        for points in (QUAD, OCTAGON):
            expected = lid.from_corners(SHAPE, points)
            for start in range(len(points)):
                turned = points[start:] + points[:start]
                for order in (turned, turned[::-1]):
                    self.assertEqual(lid.from_corners(SHAPE, order), expected)

    def test_corners_touched_in_no_order(self):
        for points, order in ((QUAD, (0, 2, 1, 3)), (OCTAGON, (0, 4, 1, 5, 2, 6, 3, 7))):
            self.assertEqual(
                lid.from_corners(SHAPE, [points[i] for i in order]),
                lid.from_corners(SHAPE, points),
            )

    def test_number_of_sides(self):
        self.assertEqual(lid.from_corners(SHAPE, QUAD)["side_count"], 4)
        self.assertEqual(lid.from_corners(SHAPE, OCTAGON)["side_count"], 8)

    def test_unusable_corners(self):
        for points in (
            QUAD[:3],
            OCTAGON[:6],
            [[10, 10], [500, 12], [250, 11], [100, 13]],
            [[120, 90], [520, 80], [300, 200], [90, 410]],
            [[120, 90], [120, 90], [560, 400], [90, 410]],
            [[120, 90], [float("nan"), 80], [560, 400], [90, 410]],
        ):
            with self.assertRaises(ValueError):
                lid.from_corners(SHAPE, points)

    def test_the_marked_lid_replaces_the_search(self):
        m = box(200, 200, 260, 260)
        face = lid.from_corners(SHAPE, QUAD)
        with lid.known(face):
            area, used = assess(photo(), m, synthetic=True)
        self.assertEqual(used["corners"], face["corners"])
        self.assertEqual(area["status"], "eligible")
        # The next job searches again.
        self.assertNotEqual(
            (assess(photo(), m, synthetic=True)[1] or {}).get("corners"),
            face["corners"],
        )


class Rim(unittest.TestCase):
    def test_stroke_over_the_edge_is_cut_to_the_lid(self):
        stroke = box(60, 200, 200, 260)
        face = lid.from_corners(SHAPE, QUAD)
        with lid.known(face):
            self.assertEqual(assess(photo(), stroke, synthetic=True)[0]["status"], "unknown")
            cut = lid.cut(stroke, face)
            self.assertEqual(assess(photo(), cut, synthetic=True)[0]["status"], "eligible")
        self.assertFalse((cut & ~stroke).any())
        self.assertFalse(cut[:, :90].any())
        # Nothing that matters is lost: the lid starts near x = 104 here.
        self.assertTrue(cut[210:250, 112:200].all())

    def test_the_engine_may_widen_a_cut_stroke(self):
        # It takes a dark line beside a square mark as leftover paint and adds it.
        flat = [[100, 100], [500, 100], [500, 400], [100, 400]]
        image = np.full((*SHAPE, 3), 236, "uint8")
        image[100:401, 100:501] = photo()[100:401, 100:501]
        image[:, 501] = 40
        face = lid.from_corners(SHAPE, flat)
        damage = lid.cut(box(440, 200, 560, 260), face)
        image[damage] = 0
        wider, _ = recover(image, damage)
        with lid.known(face):
            self.assertEqual(assess(image, wider, synthetic=True)[0]["status"], "eligible")

    def test_damage_mostly_beside_the_lid(self):
        face = lid.from_corners(SHAPE, QUAD)
        with self.assertRaises(lid.Refused) as caught:
            lid.prepare(photo(), box(5, 200, 140, 260), QUAD)
        self.assertEqual(caught.exception.reason, "outside_lid")

    def test_a_found_lid_is_fixed_when_its_area_cannot_be_confirmed(self):
        # The search has more ways to find a lid than the area check has to confirm it.
        # Without a share, nothing would have checked how much of the lid is damaged.
        flat = [[100, 100], [500, 100], [500, 400], [100, 400]]
        face = lid.from_corners(SHAPE, flat)
        with patch.object(lid, "find", return_value=face):
            job = lid.prepare(photo(), box(200, 200, 260, 250))
            self.assertAlmostEqual(job.share, 60 * 50 / (400 * 300), delta=0.01)
            self.assertIs(job.face, face)
            with self.assertRaises(lid.Refused) as no:
                lid.prepare(photo(), box(110, 110, 300, 390))
        self.assertEqual(no.exception.reason, "area_limit")

    def test_share_is_measured_on_the_lid(self):
        # A flat, square-on lid of 400 x 300 with 60 x 50 of it damaged.
        flat = [[100, 100], [500, 100], [500, 400], [100, 400]]
        job = lid.prepare(photo(), box(200, 200, 260, 250), flat)
        self.assertAlmostEqual(job.share, 3000 / 120000, delta=0.001)
        with self.assertRaises(lid.Refused) as caught:
            lid.prepare(photo(), box(100, 100, 300, 375), flat)
        self.assertEqual(caught.exception.reason, "area_limit")
        self.assertAlmostEqual(caught.exception.share, 0.45, delta=0.02)


if __name__ == "__main__":
    unittest.main()
