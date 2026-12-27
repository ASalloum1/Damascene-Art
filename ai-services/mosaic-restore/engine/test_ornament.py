"""One large hole over the middle of a panel. Needs OpenCV, so laptop only."""

import unittest
from unittest.mock import patch
import cv2 as cv
import numpy as np
import lid
from inlay import pipeline

SHAPE = (480, 640)


class BorrowedOrnament(unittest.TestCase):
    def test_a_hole_over_the_middle_stays_open_without_the_ornament_pictures(self):
        """The delivered engine fills it with a picture from its `library`, which was not delivered."""
        photo = np.full((*SHAPE, 3), 120, np.uint8)
        hole = np.zeros(SHAPE, np.uint8)
        cv.circle(hole, (320, 240), 130, 1, -1)
        hole = hole > 0
        face = lid.from_corners(SHAPE, [[120, 60], [520, 60], [520, 420], [120, 420]])
        face["mask_outside_face"] = 0
        width, height = face["rectified_size"]
        panel = np.float32([width / 2, height / 2, width * 0.4, height * 0.4, 0])
        facts = {}
        with (
            patch.object(pipeline, "geom", return_value=panel),
            patch.object(pipeline, "refine", return_value=panel),
        ):
            out, changed = pipeline.propose(photo, hole, photo, hole, face, facts)
        self.assertEqual(facts["decision"], "no_library")
        self.assertFalse(changed.any())
        self.assertIs(out, photo)


if __name__ == "__main__":
    unittest.main()
