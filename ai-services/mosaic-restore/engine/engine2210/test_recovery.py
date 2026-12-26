"""Small synthetic arrays only. No dataset or user uploads."""

import unittest
from unittest.mock import patch, Mock
import numpy as np
from .pipeline import allowed
from .local import complete, fringe, rim, bridge


class Recovery(unittest.TestCase):
    def setUp(self):
        self.m = np.zeros((96, 100), bool)
        self.m[15:42, 12:44] = True
        self.m[49:79, 54:85] = True
        self.r = self.m.copy()
        self.r[79, 54:85] = True
        self.s = np.full((*self.r.shape, 3), 163, np.uint8)
        self.s[self.r] = 127
        self.pred = self.s.copy()
        self.pred[self.m] = 111
        self.ids = self.m.astype("uint16")
        self.q = np.float32([[0, 0], [99, 0], [99, 95], [0, 95]])

    def apply(self, renderer):
        return complete(
            self.s, self.m, self.r, self.q, self.pred, self.ids, {}, renderer
        )

    def test_limit(self):
        g = dict(
            status="eligible",
            synthetic=True,
            mode="existing",
            quality=dict(status="pass"),
            area=dict(
                upper=0.40,
                status="eligible",
                basis="synthetic_only_one_surface",
                other_loss_assumed_zero=True,
            ),
        )
        self.assertTrue(allowed(g))
        for upper in [0.400001, 0.59, 1.0, -0.01]:
            self.assertFalse(allowed(dict(g, area=dict(g["area"], upper=upper))))
        self.assertFalse(allowed(dict(g, quality=dict(status="fail"))))
        self.assertFalse(allowed(dict(g, synthetic=False)))
        self.assertFalse(allowed(dict(g, status="unknown")))

    def test_success_same_as_legacy(self):
        f = Mock(side_effect=AssertionError)
        out, src = self.apply(f)
        np.testing.assert_array_equal(out, bridge(self.pred, self.m, self.r))
        np.testing.assert_array_equal(src > 0, self.r)
        f.assert_not_called()

    def test_partial_distant_void_preserves_good_edge(self):
        self.ids[17:30, 13:29] = 0
        out, src = self.apply(Mock(side_effect=ValueError("no symmetry")))
        self.assertTrue((src[self.r & ~self.m] == 1110).all())
        self.assertTrue((out[self.r & (src == 0)] == 127).all())
        np.testing.assert_array_equal(out[~self.r], self.s[~self.r])
        np.testing.assert_array_equal(out[self.ids > 0], self.pred[self.ids > 0])

    def test_unsupported_neighbors_remain_flagged(self):
        self.ids[70:79, 56:65] = 0
        src = self.ids.copy()
        out = rim(self.pred, src, self.m, self.r)
        self.assertEqual(src[79, 60], 0)
        self.assertEqual(src[79, 81], 1110)
        self.assertTrue((out[79, 60] == 127).all())

    def test_component_separation(self):
        self.ids[24:27, 25:28] = 0

        def render(s, r, q, t, lid):
            return (
                np.full((r.sum(), 3), 163, "uint8"),
                np.full(r.sum(), 1501, "uint16"),
                dict(
                    validation={
                        k: dict(correlation=0.8, visible_patches=60)
                        for k in ("90", "180")
                    }
                ),
            )

        out, src = self.apply(render)
        self.assertTrue((src[self.r] > 0).all())
        np.testing.assert_array_equal(out[49:79], self.pred[49:79])
        self.assertTrue((out[24:27, 25:28] == 163).all())

    def test_separate_patches_and_rejection(self):
        self.ids[24:27, 25:28] = 0
        self.ids[55:58, 65:68] = 0
        with patch(
            "engine2210.local.patch",
            side_effect=[(np.full((9, 3), 65, "uint8"), None), ValueError("weak")],
        ) as p, patch("engine2210.local.quilt", side_effect=ValueError("weak")):
            out, src = self.apply(Mock(side_effect=ValueError("no alignment")))
            self.assertEqual(p.call_count, 2)
            self.assertTrue((src[24:27, 25:28] == 1901).all())
            self.assertTrue((src[55:58, 65:68] == 0).all())
            self.assertTrue((out[55:58, 65:68] == 127).all())

    def test_no_shadow_or_iterative_expansion(self):
        a = self.s.copy()
        a[:, 0:11] = 6
        a[14, 12:44] = [5, 4, 19]
        a[42, 20] = 0
        result = fringe(a, self.m, self.r)
        self.assertTrue(result[14, 24])
        self.assertFalse(result[42, 20])
        self.assertFalse(result[:, :11].any())
        self.assertFalse(result[13].any())
        self.assertTrue(result[self.r].all())
