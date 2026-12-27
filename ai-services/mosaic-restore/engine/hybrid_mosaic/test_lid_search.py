"""The lid search runs once for the same photo and damage. Needs OpenCV, so laptop only."""

import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import auto_face


class RepeatedSearch(unittest.TestCase):
    def test_once_for_the_same_input(self):
        photo = np.random.default_rng(1).integers(0, 255, (90, 120, 3), "uint8")
        mask = np.zeros((90, 120), bool)
        mask[30:40, 50:70] = True
        search = patch.object(
            auto_face, "_original_detect", wraps=auto_face._original_detect
        )
        with search as search:
            first = auto_face.detect(photo, mask)
            answer = dict(first)
            first["status"] = "changed by a caller"
            self.assertEqual(auto_face.detect(photo, mask), answer)
            self.assertEqual(search.call_count, 1)
            mask[30, 50] = False
            auto_face.detect(photo, mask)
            photo[0, 0] = 9
            auto_face.detect(photo, mask)
            self.assertEqual(search.call_count, 3)


if __name__ == "__main__":
    unittest.main()
