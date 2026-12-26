"""Release invariants without photographs."""

import unittest
from unittest.mock import patch
import active


def report(**changes):
    base = dict(
        version=active.VERSION,
        status="complete",
        restored_sha256="hash",
        manual_calibration=False,
        outside_changed=0,
        coverage=1,
        area={"status": "eligible", "upper": 0.4},
        quality={"status": "pass"},
    )
    return {**base, **changes}


class Binding(unittest.TestCase):
    def test_pinned_engine(self):
        engine, _ = active.load()
        self.assertEqual(engine.VERSION, active.VERSION)
        self.assertTrue(active.matches(active.identity()))

    def test_old_report(self):
        with self.assertRaises(active.ReleaseError):
            active.validate(report(version="2.20-rc"))

    def test_mixed_installation(self):
        real = active.digest
        with patch.object(
            active,
            "digest",
            side_effect=lambda p: "other" if p.name == "pipeline.py" else real(p),
        ):
            with self.assertRaises(active.ReleaseError):
                active.load()

    def test_limit(self):
        self.assertIsNone(active.rejection_code(active.validate(report())))
        high = {"status": "outside_limit", "upper": 0.400001}
        with self.assertRaises(ValueError):
            active.validate(report(area=high))
        self.assertEqual(
            active.rejection_code(report(area=high, restored_sha256=None)), "area_limit"
        )

    def test_invalid_result(self):
        for changes in (
            dict(manual_calibration=True),
            dict(outside_changed=1),
            dict(quality={"status": "fail"}),
        ):
            with self.assertRaises(ValueError):
                active.validate(report(**changes))

    def test_decision_is_final(self):
        engine, _ = active.load()
        final = report(
            status="partial",
            coverage=0.82,
            panel_stage="geometry",
            reason="Incomplete boundary support",
        )
        with patch.object(engine, "restore", return_value=final) as restore:
            answer = active.run(
                "restore", "photo", "mask", "dest", synthetic=True, painted=True
            )
            restore.assert_called_once_with(
                "photo", "mask", "dest", keep=False, synthetic=True, painted=True
            )
        self.assertTrue(active.matches(answer))
        self.assertIsNone(answer["code"])
        self.assertEqual(answer["status"], "partial")
        self.assertEqual(
            active.rejection_code(
                report(
                    restored_sha256=None,
                    coverage=0,
                    status="needs_review",
                    reason="Incomplete boundary support",
                )
            ),
            "boundary",
        )
