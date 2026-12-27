"""A repeated fit inside one job is remembered. Needs torch, so laptop only."""

import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
try:
    import torch
    import field
except ImportError:
    torch = None
import numpy as np

CONFIG = dict(seed=3, steps=6, batch=64, lr=0.004, adaptive=True, folds=8)
PLANE = np.array([[30.0, 0, 32], [0, 30.0, 32], [0, 0, 1]])


def picture():
    y, x = np.indices((64, 64))
    return np.uint8(np.stack([x * 4, y * 4, (x + y) * 2], 2))


@unittest.skipUnless(torch, "needs torch")
class RepeatedFit(unittest.TestCase):
    def setUp(self):
        field.fits.clear()
        self.missing = np.zeros((64, 64), bool)
        self.missing[20:30, 20:30] = True
        self.hold = np.zeros_like(self.missing)

    def learn(self, **changes):
        return field.learn(
            picture(), self.missing, self.hold, {**CONFIG, **changes}, PLANE
        )

    def test_same_input_is_fitted_once_with_the_same_bytes(self):
        fresh = field.fit(picture(), self.missing, self.hold, CONFIG, PLANE)[0]
        with patch.object(field, "fit", wraps=field.fit) as fit:
            first = self.learn()[0]
            kept = first.copy()
            first[:] = 0  # A caller may draw on its copy.
            second = self.learn()[0]
        self.assertEqual(fit.call_count, 1)
        self.assertEqual(kept.tobytes(), fresh.tobytes())
        self.assertEqual(second.tobytes(), fresh.tobytes())

    def test_any_other_input_is_fitted_again(self):
        with patch.object(field, "fit", wraps=field.fit) as fit:
            self.learn()
            self.learn(steps=7)
            self.missing[40, 40] = True
            self.learn()
        self.assertEqual(fit.call_count, 3)


if __name__ == "__main__":
    unittest.main()
