"""Numerical policy and dispatch checks. No photos or restoration calls."""
import unittest
from .pipeline import retry, eligible
from inlay.limit import inventory, classify


class Guards(unittest.TestCase):
    def test_exact_limit(self):
        self.assertEqual(classify(0.40, 0.40), "eligible")
        self.assertTrue(eligible(dict(status="eligible", upper=0.40)))

    def test_over_limit(self):
        self.assertEqual(classify(0.400001, 0.41), "outside_limit")
        self.assertFalse(eligible(dict(status="eligible", upper=0.400001)))

    def test_inconclusive(self):
        self.assertEqual(classify(0.2, 0.41), "unknown")
        self.assertFalse(eligible(dict(status="unknown", upper=0.41)))

    def test_unique_surfaces(self):
        faces = [dict(id=str(n), area=10, damaged_min=x, damaged_max=x)
                 for n, x in enumerate([8, 8, 8, 0, 0, 0])]
        data = dict(complete_surface_inventory=True, faces=faces)
        self.assertEqual(inventory(data)["upper"], 0.4)
        self.assertEqual(inventory(data)["status"], "eligible")
        faces[3].update(damaged_min=1, damaged_max=1)
        self.assertEqual(inventory(data)["status"], "outside_limit")
        faces.append(faces[0])
        with self.assertRaises(ValueError):
            inventory(data)

    def test_dispatch(self):
        area = dict(status="unknown", reason="cannot_confirm_single_surface")
        gate = dict(status="unknown", area=area, quality=dict(status="pass"))
        self.assertTrue(retry(gate, None, True))
        self.assertFalse(retry(gate, {}, True))
        self.assertFalse(retry(gate, None, False))
        for change in (dict(status="complete"), dict(status="outside_limit"),
                       dict(quality=dict(status="fail")), dict(restored_sha256="hash"),
                       dict(area=dict(area, upper=0.41)), dict(front_error="40 percent gate")):
            with self.subTest(change=change):
                self.assertFalse(retry(dict(gate, **change), None, True))


if __name__ == "__main__":
    unittest.main()
