"""Numerical fixtures only, without dataset or user photos."""

import unittest
from unittest.mock import patch
import numpy as np
from .complete import run
from engine2190.strips import fold, rails, strip_bounds
from .cuboid import restore
from pathlib import Path


class Guard(unittest.TestCase):
    def setUp(self):
        self.owner = np.zeros((80, 80), "uint8")
        for i in range(1, 4):
            self.owner[15 * i : 15 * i + 10, 10:20] = i
        self.r = self.owner > 0
        self.s = np.full((80, 80, 3), 97, "uint8")
        self.faces = np.zeros((3, 4, 2), "f")

    def baseline(self, missing):
        def simulate(s, r, q, take, lid):
            ids = np.full(int(take.sum()), 1501, "uint16")
            ids[:missing] = 0
            return (
                np.full((len(ids), 3), 77, "uint8"),
                ids,
                dict(
                    missing=missing,
                    source={},
                    validation={"flip": {"correlation": 0.8}},
                ),
            )

        return simulate

    def execute(self):
        return run(self.s, self.r, self.owner, self.faces)

    def test_face_failure_isolated(self):
        def no_lid(s, r, q, take, lid):
            if lid:
                raise ValueError("No validation")
            return self.baseline(0)(s, r, q, take, lid)

        with patch("engine2200.complete.render_face", side_effect=no_lid):
            a, src, gaps, info = self.execute()
            self.assertEqual(info["1"]["unresolved"], 100)
            self.assertTrue(np.all(src[self.owner > 1] == 1501))
            self.assertTrue(np.all(src[self.owner == 1] == 0))

    def test_existing_success_unchanged(self):
        with patch(
            "engine2200.complete.render_face", side_effect=self.baseline(0)
        ), patch("engine2200.complete.repeat") as repeat:
            out, src, gaps, info = self.execute()
            self.assertFalse(gaps.any())
            repeat.assert_not_called()
            self.assertTrue(np.all(out[self.r] == 77))
            self.assertTrue(np.all(out[~self.r] == 97))

    def test_fills_gaps_only(self):
        block = np.full((1, 3), 113, "uint8")
        with patch(
            "engine2200.complete.render_face", side_effect=self.baseline(1)
        ), patch(
            "engine2200.complete.repeat", return_value=(block, np.ones(1, bool), None)
        ), patch(
            "engine2200.complete.patch", return_value=(block, None)
        ):
            out, src, gaps, info = self.execute()
            self.assertTrue(np.all(out[gaps > 0] == 113))
            self.assertEqual((src >= 1901).sum(), 3)
            self.assertTrue(np.all(out[self.r & (gaps == 0)] == 77))
            self.assertTrue(np.all(out[~self.r] == 97))

    def test_no_large_lid_quilt(self):
        with patch(
            "engine2200.complete.render_face", side_effect=self.baseline(30)
        ), patch(
            "engine2200.complete.repeat", side_effect=ValueError("No rails")
        ), patch(
            "engine2200.complete.patch"
        ) as local:
            _, src, _, info = self.execute()
            self.assertEqual(info["1"]["unresolved"], 30)
            self.assertEqual((src > 0).sum(), 210)
            local.assert_not_called()

    def test_no_release_on_missing(self):
        from . import cuboid
        from tempfile import TemporaryDirectory

        with TemporaryDirectory() as name, patch.object(
            cuboid, "sha", return_value="abc"
        ), patch.object(cuboid.prior, "restore", return_value={}), patch.object(
            cuboid,
            "examine",
            return_value=(
                {
                    "quality": {"status": "pass"},
                    "area": {"status": "eligible", "upper": 0.40},
                    "registration": {"corners": self.faces},
                },
                (self.s, self.r, self.r, self.s, self.owner, self.owner),
            ),
        ), patch(
            "engine2200.complete.render_face", side_effect=ValueError("no donor")
        ):
            dest = Path(name) / "out"
            result = restore("x", "y", dest, synthetic=True)
            self.assertEqual(result["missing_samples"], 300)
            self.assertFalse(dest.exists())

    def test_refuse_over_limit_before_transfer(self):
        from . import cuboid

        with patch.object(cuboid, "sha", return_value="x"), patch.object(
            cuboid.prior, "restore", return_value={}
        ), patch.object(
            cuboid,
            "examine",
            return_value=({"area": {"status": "eligible", "upper": 0.4001}}, ()),
        ), patch(
            "engine2200.complete.run"
        ) as transfer:
            restore("x", "y", None, synthetic=True)
            transfer.assert_not_called()

    def test_fold_bounded_and_continuous(self):
        values = fold(np.arange(-200, 200), 17, 36)
        self.assertTrue(np.all((values >= 17) & (values <= 36)))
        self.assertEqual(abs(np.diff(values)).max(), 1)

    def test_decline_flat_and_unseen(self):
        g = np.full((200, 1000), 98, "uint8")
        with self.assertRaises(ValueError):
            strip_bounds(g, g > 0)
        with self.assertRaises(ValueError):
            strip_bounds(g, g == 0)
        with self.assertRaises(ValueError):
            rails(g, g > 0)
