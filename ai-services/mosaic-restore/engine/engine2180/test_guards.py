"""Checks on small numerical arrays, without loading any photographs."""

import unittest
from unittest.mock import patch
import numpy as np
from .margins import assess_cuboid, additions, eligible


class Guards(unittest.TestCase):
    def setUp(self):
        self.owner = np.zeros((30, 30), "uint8")
        self.owner[5:9, 4:8] = 1
        self.owner[14:19, 3:6] = 2
        self.owner[14:19, 16:19] = 3
        self.core = self.owner > 0
        self.image = np.full((30, 30, 3), 170, "uint8")
        self.image[self.core] = 0
        self.faces = np.float32(
            [
                [[3, 3], [25, 3], [25, 13], [3, 13]],
                [[3, 13], [15, 13], [15, 25], [3, 25]],
                [[15, 13], [25, 13], [25, 25], [15, 25]],
            ]
        )
        self.log = dict(
            corners=self.faces.tolist(), area=dict(status="eligible", upper=0.39)
        )

    def resolve(self, mask=None):
        return additions(
            self.image,
            self.core,
            self.core if mask is None else mask,
            self.faces,
            self.owner,
        )

    def test_strict_primary(self):
        self.owner[14, 3] = 0
        with self.assertRaises(ValueError):
            self.resolve()

    def test_outside_primary(self):
        self.owner[14, 2] = 2
        self.core[14, 2] = True
        with self.assertRaises(ValueError):
            self.resolve()

    def test_outside_optional_and_shared_boundary(self):
        self.image[15, 2] = self.image[15, 15] = 0
        ids, origin, stats = self.resolve()
        np.testing.assert_array_equal(ids, self.owner)
        self.assertEqual(stats["outside"], 1)
        self.assertEqual(stats["ambiguous"], 1)

    def test_dark_wood_and_no_iterative_growth(self):
        self.image[5, 8:11] = 0
        self.image[6, 8] = 12
        self.image[7, 9] = 0
        seed = self.core.copy()
        seed[6, 8] = True
        ids, origin, stats = self.resolve(seed)
        self.assertEqual(origin[5].tolist()[8:11], [2, 2, 0])
        self.assertEqual(origin[6, 8], 0)
        self.assertEqual(origin[7, 9], 0)
        np.testing.assert_array_equal(origin == 1, self.core)

    def test_mixed(self):
        self.image[5:9, 4:8] = 3
        self.image[5, 8] = 9
        ids, origin, stats = self.resolve()
        self.assertEqual(origin[5, 8], 3)
        self.assertEqual(ids[5, 8], 1)

    def test_no_expansion_on_plain_mask(self):
        with patch(
            "engine2180.margins.detect", return_value=(self.log, self.owner)
        ), patch("engine2180.margins.additions") as ext:
            assess_cuboid(self.image, self.core, self.core, False)
            ext.assert_not_called()

    def test_stop_if_primary_unknown(self):
        self.log["area"] = dict(status="unknown", upper=0.41)
        with patch(
            "engine2180.margins.detect", return_value=(self.log, self.owner)
        ), patch("engine2180.margins.additions") as ext:
            self.assertFalse(
                eligible(
                    assess_cuboid(self.image, self.core, self.core, True)[0]["area"]
                )
            )
            ext.assert_not_called()

    def test_check_area_on_expanded_mask(self):
        self.image[5, 8] = 0
        with patch(
            "engine2180.margins.detect", return_value=(self.log, self.owner)
        ) as detector, patch(
            "engine2180.margins.estimate",
            return_value=dict(status="unknown", upper=0.40001),
        ) as check:
            gate, ids, m, origin = assess_cuboid(self.image, self.core, self.core, True)
            np.testing.assert_array_equal(detector.call_args.args[1], self.core)
            self.assertEqual(check.call_args.args[1][5, 8], 1)
            self.assertFalse(eligible(gate["area"]))
            self.assertTrue(m[5, 8])
