"""Small numeric fixtures, no dataset access."""

import unittest
from unittest.mock import patch
import numpy as np
from .evidence import geometry_session, validate, reproduce, _lid_session
from .paint import restore_tips
from .pipeline import retry
from engine2160.pipeline import retry as previous_retry


class Geometry(unittest.TestCase):
    def setUp(self):
        self.area = dict(status="eligible", upper=0.40, side_count=4)
        self.face = dict(status="detected", mask_outside_face=0, side_count=4)

    def test_limit_and_consistency(self):
        self.assertIs(retry, previous_retry)
        validate(self.area, self.face, self.area)
        for changes in (dict(upper=0.40001), dict(status="unknown"), dict(upper=-1)):
            a = dict(self.area, **changes)
            with self.assertRaises(ValueError):
                validate(a, self.face, a)
        with self.assertRaises(ValueError):
            validate(dict(self.area, upper=0.399), self.face, self.area)
        for changes in (
            dict(mask_outside_face=1),
            dict(side_count=8),
            dict(status="unknown"),
        ):
            with self.assertRaises(ValueError):
                validate(self.area, dict(self.face, **changes), self.area)

    def test_isolation(self):
        before = _lid_session.get()
        with geometry_session() as outer:
            outer["a"] = 1
            with self.assertRaises(ValueError):
                with geometry_session() as inner:
                    self.assertFalse(inner)
                    raise ValueError()
            self.assertIs(_lid_session.get(), outer)
        self.assertIs(_lid_session.get(), before)

    def test_different_input(self):
        a = np.arange(3)
        m = np.array([True, False, True])
        with patch(
            "engine2170.evidence.preflight", return_value=(a, m, self.area, self.face)
        ):
            for x, y in ((a, ~m), (a + 1, m)):
                with self.assertRaisesRegex(ValueError, "input changed"):
                    reproduce(None, None, x, y, self.area)


class Tips(unittest.TestCase):
    def test_support(self):
        b = np.zeros((20, 20), "uint8")
        b[4:16, 4:16] = 255
        p = b > 0
        p[7, 3] = True
        p[3, 3] = True
        p[10, 1:4] = True
        out = restore_tips(p, b)
        self.assertEqual(out[7, 3], 255)
        self.assertEqual(np.count_nonzero(out != b), 1)
        p[5:10, 6:10] = False
        self.assertTrue(np.array_equal(restore_tips(p, b), b))

    def test_no_bridge(self):
        b = np.zeros((16, 16), "uint8")
        b[2:14, 1:6] = b[2:14, 7:14] = 255
        p = b > 0
        p[7, 6] = True
        self.assertTrue(np.array_equal(restore_tips(p, b), b))
