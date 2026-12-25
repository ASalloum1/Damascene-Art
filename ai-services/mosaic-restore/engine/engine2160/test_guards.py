"""Policy checks without loading any photos."""

import unittest
from .pipeline import retry
from inlay.limit import classify


class Routing(unittest.TestCase):
    def setUp(self):
        self.area = dict(
            status="eligible",
            basis="synthetic_only_one_surface",
            upper=0.4,
            other_loss_assumed_zero=True,
            side_count=4,
        )
        self.gate = dict(
            area=self.area,
            status="partial",
            coverage=0,
            unresolved_pixels=2,
            effective_pixels=2,
            restored_sha256="saved",
            quality={"status": "pass"},
            synthetic=True,
            manual_calibration=False,
            outside_changed=0,
        )

    def test_limit(self):
        self.assertTrue(retry(self.gate, None, True))
        self.assertEqual(classify(0.4, 0.4), "eligible")
        self.assertEqual(classify(0.400001, 0.400001), "outside_limit")
        self.assertEqual(classify(0.1, 0.41), "unknown")
        for change in (
            dict(upper=0.40001),
            dict(status="unknown"),
            dict(status="outside_limit"),
            dict(upper=-1),
        ):
            self.assertFalse(
                retry(dict(self.gate, area=dict(self.area, **change)), None, True)
            )

    def test_preserve(self):
        for change in (
            dict(status="complete"),
            dict(coverage=0.5),
            dict(unresolved_pixels=1),
            dict(quality=dict(status="fail")),
            dict(outside_changed=1),
            dict(manual_calibration=True),
            dict(status="unknown"),
            dict(coverage=1.0),
        ):
            self.assertFalse(retry(dict(self.gate, **change), None, True))

    def test_scope(self):
        self.assertFalse(retry(self.gate, {}, True))
        self.assertFalse(retry(self.gate, None, False))
        for change in (
            dict(basis="synthetic_closed_cuboid_three_adjacent_faces"),
            dict(side_count=8),
            dict(other_loss_assumed_zero=False),
        ):
            self.assertFalse(
                retry(dict(self.gate, area=dict(self.area, **change)), None, True)
            )


if __name__ == "__main__":
    unittest.main()
