"""Generated numerical patterns only, no archived photographs."""

import unittest
from unittest.mock import patch
import cv2 as cv
import numpy as np
from .geometry import supported_frame, evidence
from .medallion import fit, petals, trace
from .complete import run


class Center(unittest.TestCase):
    def setUp(self):
        y, x = np.mgrid[:400, :400]
        self.u = x - 199.5
        self.v = y - 199.5
        self.distance = np.maximum(abs(self.u), abs(self.v))
        self.void = self.distance < 24
        self.panel = np.full((400, 400, 3), 20, "uint8")
        self.panel[abs(self.distance - 60) < 3] = 230
        self.ok = ~self.void
        self.strong = {
            s: dict(correlation=0.8, visible_patches=60) for s in ("90", "180", "flip")
        }

    def test_scale_from_border(self):
        f = supported_frame(self.panel, self.ok, self.void)
        self.assertAlmostEqual(f["radius"], 60, delta=4)
        self.assertAlmostEqual(f["loss_fraction"], 0.16, delta=0.03)
        for k in (1, 2):

            def resize(a):
                return cv.resize(
                    np.uint8(a), (400 * k, 400 * k), interpolation=cv.INTER_NEAREST
                )

            q = supported_frame(
                resize(self.panel), resize(self.ok) > 0, resize(self.void) > 0
            )
            self.assertAlmostEqual(f["loss_fraction"], q["loss_fraction"], delta=0.02)

    def test_no_invented_frame(self):
        with self.assertRaises(ValueError):
            supported_frame(self.panel, np.zeros_like(self.ok), self.void)
        with self.assertRaises(ValueError):
            supported_frame(self.panel * 0, self.ok, self.void)

    def test_off_center_and_disconnected(self):
        with self.assertRaises(ValueError):
            supported_frame(self.panel, self.ok, np.roll(self.void, 65, axis=0))
        v = self.void.copy()
        v[160, 160] = True
        with self.assertRaises(ValueError):
            supported_frame(self.panel, ~v, v)

    def test_reject_weak_evidence(self):
        for bad in (
            {},
            {"90": self.strong["90"]},
            dict(self.strong, flip=dict(correlation=0.8, visible_patches=0)),
        ):
            with self.assertRaises(ValueError):
                evidence(bad)
        self.assertEqual(len(evidence(self.strong)), 3)

    def test_flat_palette(self):
        with self.assertRaises(ValueError):
            fit(np.zeros((500, 2)), np.full((500, 3), 10), 0.0)

    def test_complete_adaptive_path(self):
        coords = np.float32(np.c_[self.u.ravel(), self.v.ravel()]) / 60
        a = self.panel.copy()
        gold = petals(coords, 8, 0, 0.22, 0.88, 0.24).reshape(self.ok.shape)
        a[gold > 0.5] = (42, 136, 208)
        a[self.void] = 127
        q = np.float32([[0, 0], [399, 0], [399, 399], [0, 399]])
        log = {"frame": np.eye(3).tolist(), "validation": self.strong}
        record = {}
        b = trace(a, self.void, q, self.void, log, record)
        self.assertEqual(b.shape, (self.void.sum(), 3))
        self.assertEqual(record["motif"]["order"], 8)
        self.assertGreater(b.std(), 15)
        a[self.void] = 0
        self.assertTrue(np.array_equal(b, trace(a, self.void, q, self.void, log, {})))

    def test_only_void_can_change(self):
        core = self.distance < 55
        ids = np.where(self.void[core], 0, 1501).astype("uint16")
        base = np.full((core.sum(), 3), 101, "uint8")
        fake = dict(missing=int(self.void.sum()), validation=self.strong, source={})
        with patch(
            "engine2200.complete.render_face", return_value=(base, ids, fake)
        ), patch(
            "engine2200.medallion.trace",
            return_value=np.full((self.void.sum(), 3), 95, "uint8"),
        ):
            out, src, _, _ = run(self.panel, core, core.astype("uint8"), [None])
            self.assertTrue(np.array_equal(out[~core], self.panel[~core]))
            self.assertTrue((out[core & ~self.void] == 101).all())
            self.assertTrue(np.array_equal(src == 2001, self.void))

    def test_stronger_outer_border_does_not_replace_local_one(self):
        image = self.panel.copy()
        image[abs(self.distance - 60) < 3] = 105
        image[abs(self.distance - 86) < 3] = 248
        f = supported_frame(image, self.ok, self.void)
        self.assertAlmostEqual(f["radius"], 60, delta=4)

    def test_visible_noise_is_not_a_supported_design(self):
        rng = np.random.default_rng(42)
        uv = rng.uniform(-0.85, 0.85, (2000, 2))
        with self.assertRaises(ValueError):
            fit(uv, rng.uniform(0, 255, (len(uv), 3)), 0.0)
