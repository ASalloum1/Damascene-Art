"""The worker's contract with the service, seen from its job folder. Laptop only."""

import hashlib
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import cv2 as cv
import numpy as np
import active
import lid
from auto_face import _known_lid

WORKER = active.ROOT.parent / "app/worker.py"
spec = importlib.util.spec_from_file_location("mosaic_worker", WORKER)
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)

FLAT = [[100, 100], [500, 100], [500, 400], [100, 400]]


def photo():
    y, x = np.indices((480, 640))
    tiles = np.uint8(60 + 120 * ((x // 14 + y // 14) % 2))
    return np.stack([tiles, tiles, np.uint8(tiles * 0.8)], 2)


CREAM, BROWN = (140, 200, 225), (35, 60, 95)


def wooden():
    """A lid of cream and brown frames, one in another, with a little grain."""
    y, x = np.indices((480, 640))
    frame = np.maximum(np.abs(x - 299.5) / 20, np.abs(y - 249.5) / 15).astype(int)
    out = np.where((frame % 2)[..., None], CREAM, BROWN)
    grain = np.random.default_rng(1).normal(0, 2, (480, 640, 1))
    return np.uint8(np.clip(out + grain, 0, 255))


def box(x0, y0, x1, y1):
    m = np.zeros((480, 640), "uint8")
    m[y0:y1, x0:x1] = 255
    return m


class Engine:
    """Stands in for the restoration itself: fills the mask that it is given."""

    def __init__(self, gaps=None, **report):
        self.gaps, self.report = gaps, report

    def __call__(self, action, image, mask, dest, **options):
        self.options = options
        self.image, self.mask = cv.imread(str(image)), cv.imread(str(mask), 0) > 0
        report = dict(status="complete", code=None, coverage=1.0, version=active.VERSION)
        report.update(self.report)
        if report["code"] is None:
            out = self.image.copy()
            out[self.mask] = (10, 200, 30)
            missing = np.zeros_like(self.mask)
            if self.gaps is not None:
                missing = self.mask & (self.gaps > 0)
                out[missing] = 127
            dest.mkdir(parents=True)
            cv.imwrite(str(dest / "restored.png"), out)
            cv.imwrite(str(dest / "unresolved_final.png"), np.uint8(missing) * 255)
        return report


class Worker(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.job = Path(folder.name)

    def run_job(self, engine, mask, corners=None, image=None):
        # Every job has its own folder, so clear what an earlier one in this test left.
        shutil.rmtree(self.job / "tmp", ignore_errors=True)
        (self.job / "restored.png").unlink(missing_ok=True)
        ok, data = cv.imencode(".png", photo() if image is None else image)
        (self.job / "photo").write_bytes(data.tobytes())
        cv.imwrite(str(self.job / "mask.png"), mask)
        if corners:
            (self.job / "corners.json").write_text(json.dumps(corners))
        with patch.object(worker.active, "run", side_effect=engine):
            worker.main([str(self.job)])
        answer = json.loads((self.job / "response.json").read_text())
        self.assertEqual(
            set(answer),
            {"code", "detail", "coverage", "damage_share", "width", "height", "version", "build"},
        )
        self.assertEqual((answer["version"], answer["build"]), (active.VERSION, active.BUILD))
        self.assertEqual((self.job / "restored.png").exists(), answer["code"] == "ready")
        return answer

    def test_ready(self):
        engine = Engine()
        answer = self.run_job(engine, box(200, 200, 260, 250), FLAT)
        self.assertEqual(answer["code"], "ready")
        self.assertEqual((answer["width"], answer["height"], answer["coverage"]), (640, 480, 1.0))
        self.assertAlmostEqual(answer["damage_share"], 0.03, delta=0.01)
        out = cv.imread(str(self.job / "restored.png"))
        changed = np.any(out != photo(), 2)
        self.assertTrue(changed[200:250, 200:260].all())
        # The damage grows by a few pixels, and the rest of the photo stays as it was.
        self.assertTrue(changed[197:253, 197:263].any(1).all())
        changed[190:260, 190:270] = False
        self.assertFalse(changed.any())
        # The engine sees the damage as pure black paint, and nothing else painted.
        self.assertTrue((engine.image[engine.mask] == 0).all())
        self.assertTrue((engine.image[~engine.mask] == photo()[~engine.mask]).all())
        self.assertTrue(engine.options["synthetic"] and engine.options["painted"])

    def test_black_in_the_photo_is_not_damage(self):
        image = photo()
        image[300:340, 300:340] = 0
        engine = Engine()
        self.run_job(engine, box(200, 200, 260, 250), FLAT, image)
        self.assertFalse(engine.mask[295:345, 295:345].any())

    def test_stroke_over_the_rim_changes_only_the_lid(self):
        answer = self.run_job(Engine(), box(60, 200, 140, 260), FLAT)
        self.assertEqual(answer["code"], "ready")
        out = cv.imread(str(self.job / "restored.png"))
        self.assertTrue((out[:, :100] == photo()[:, :100]).all())
        self.assertTrue(np.any(out != photo(), 2)[205:255, 104:138].all())

    def test_stray_specks_beside_a_stroke(self):
        # The engine accepts 64 separate marks at most.
        mask = box(200, 200, 400, 300)
        mask[350, 110:490:20] = mask[370, 110:490:20] = 255
        mask[120, 110:490:20] = mask[140, 110:490:20] = 255
        engine = Engine()
        with patch.object(worker, "WIDTHS", (1,)):
            answer = self.run_job(engine, mask, FLAT)
        self.assertEqual(answer["code"], "ready")
        self.assertLessEqual(cv.connectedComponents(np.uint8(engine.mask))[0] - 1, 64)
        self.assertTrue(engine.mask[200:300, 200:400].all())

    def test_cloud_of_dots(self):
        mask = np.zeros((480, 640), "uint8")
        mask[120:380:20, 120:480:20] = 255
        answer = self.run_job(Engine(), mask, FLAT)
        self.assertEqual((answer["code"], answer["detail"]), ("image_unsuitable", "too_many_marks"))

    def test_codes(self):
        small, corners = box(200, 200, 260, 250), FLAT
        for reason, marked, code in (
            ("geometry", False, "corners_not_found"),
            ("geometry", True, "image_unsuitable"),
            ("area_limit", True, "damage_too_large"),
            ("uncertain_area", True, "damage_too_large"),
            ("quality", True, "image_unsuitable"),
            ("boundary", True, "image_unsuitable"),
            ("no_match", True, "image_unsuitable"),
            ("no_match", False, "image_unsuitable"),
        ):
            with self.subTest(reason=reason, marked=marked):
                (self.job / "corners.json").unlink(missing_ok=True)
                # Without corners, the search finds the same lid here.
                with patch.object(lid, "find", return_value=lid.from_corners((480, 640), FLAT)):
                    answer = self.run_job(
                        Engine(code=reason), small, corners if marked else None
                    )
                self.assertEqual((answer["code"], answer["detail"]), (code, reason))

    def test_nothing_found_tries_another_width(self):
        # The engine can miss a pattern at one mask width and find it at the next.
        masks = []

        def moody(action, image, mask, dest, **options):
            masks.append(int((cv.imread(str(mask), 0) > 0).sum()))
            engine = Engine(code="no_match") if len(masks) == 1 else Engine()
            return engine(action, image, mask, dest, **options)

        answer = self.run_job(moody, box(200, 200, 260, 250), FLAT)
        self.assertEqual(answer["code"], "ready")
        self.assertEqual(len(masks), 2)
        self.assertNotEqual(*masks)
        self.assertGreater(min(masks), 60 * 50)

    def test_thin_gaps_are_closed(self):
        gaps = box(200, 200, 260, 202) | box(230, 210, 231, 240)
        answer = self.run_job(Engine(gaps, status="partial", coverage=0.95), box(200, 200, 260, 250), FLAT)
        self.assertEqual((answer["code"], answer["detail"]), ("ready", "partial"))
        out = cv.imread(str(self.job / "restored.png"))
        # The gap takes the colours beside it. No grey pixel is left.
        self.assertFalse((out[gaps > 0] == 127).all(1).any())
        self.assertLess(np.abs(out[210:240, 230] - np.array([10.0, 200, 30])).max(), 12)

    def test_a_larger_photo_gets_a_wider_margin(self):
        # One pixel of the small preview that the customer paints on covers more of it.
        grown = []
        for scale in (1, 3.5):
            size = int(640 * scale), int(480 * scale)
            big = cv.resize(photo(), size, interpolation=cv.INTER_NEAREST)
            mask = cv.resize(box(200, 200, 260, 250), size, interpolation=cv.INTER_NEAREST)
            corners = [[int(x * scale), int(y * scale)] for x, y in FLAT]
            engine = Engine()
            self.assertEqual(self.run_job(engine, mask, corners, big)["code"], "ready")
            grown.append(int(mask.argmax(1).max() - engine.mask.argmax(1)[engine.mask.any(1)].min()))
        # 640 px keeps the smallest margin, 4 px; 2240 px is twice the 1120 px it is set for.
        self.assertEqual(grown, [4, 8])

    def slits(self, *widths):
        """The engine leaves a slit this wide at each try, and covers less when it is wider."""
        tries = [
            Engine(box(200, 200, 200 + w, 250), status="partial", coverage=(100 - w) / 100)
            for w in widths
        ]
        answer = self.run_job(
            lambda *a, **k: tries.pop(0)(*a, **k), box(200, 200, 260, 250), FLAT
        )
        return answer, len(widths) - len(tries)

    def test_a_slit_along_the_rim_is_closed_at_once(self):
        # Seven pixels is what a good result left on a real box, beside the rim.
        answer, tries = self.slits(7, 1, 1)
        self.assertEqual((answer["code"], answer["coverage"], tries), ("ready", 0.93, 1))

    def test_a_wider_slit_is_closed_when_no_width_leaves_less(self):
        answer, tries = self.slits(13, 9, 11)
        self.assertEqual((answer["code"], answer["coverage"], tries), ("ready", 0.91, 3))
        self.assertFalse((cv.imread(str(self.job / "restored.png")) == 127).all(2).any())
        answer, tries = self.slits(13, 1, 1)
        self.assertEqual((answer["code"], answer["coverage"], tries), ("ready", 0.99, 2))
        answer, tries = self.slits(17, 19, 17)
        self.assertEqual((answer["code"], answer["detail"], tries), ("image_unsuitable", "partial", 3))

    def test_a_grey_hole_is_never_ready(self):
        hole = box(220, 210, 240, 230)
        answer = self.run_job(Engine(hole, status="partial", coverage=0.9), box(200, 200, 260, 250), FLAT)
        self.assertEqual((answer["code"], answer["detail"]), ("image_unsuitable", "partial"))

    def test_a_hole_in_large_damage_is_about_the_damage(self):
        # Another photo of the same box would not help.
        hole = box(220, 210, 240, 230)
        answer = self.run_job(Engine(hole, status="partial", coverage=0.9), box(150, 150, 350, 250), FLAT)
        self.assertEqual((answer["code"], answer["detail"]), ("damage_too_large", "partial"))

    def test_a_hole_at_one_width_and_none_at_the_next(self):
        answers = [Engine(box(220, 210, 240, 230), status="partial", coverage=0.9), Engine()]
        answer = self.run_job(
            lambda *a, **k: answers.pop(0)(*a, **k), box(200, 200, 260, 250), FLAT
        )
        self.assertEqual((answer["code"], answer["detail"]), ("ready", "complete"))

    def test_a_wider_mask_that_is_too_large_leaves_the_narrower_one(self):
        answers = [Engine(code="no_match"), Engine(code="area_limit"), Engine()]
        answer = self.run_job(
            lambda *a, **k: answers.pop(0)(*a, **k), box(200, 200, 260, 250), FLAT
        )
        self.assertEqual(answer["code"], "ready")
        # The first reason is the one to report: the damage itself is not too large.
        answers = [Engine(code="no_match"), Engine(code="area_limit"), Engine(code="no_match")]
        answer = self.run_job(
            lambda *a, **k: answers.pop(0)(*a, **k), box(200, 200, 260, 250), FLAT
        )
        self.assertEqual((answer["code"], answer["detail"]), ("image_unsuitable", "no_match"))

    def stars(self):
        """A folder with one drawn star: eight blue points round a yellow middle."""
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        folder = Path(folder.name)
        turn = np.arange(16) * np.pi / 8
        points = 100 + np.where(np.arange(16) % 2, 70, 98)[:, None] * np.c_[np.cos(turn), np.sin(turn)]
        star = np.full((201, 201, 3), 40, "uint8")
        cv.fillPoly(star, [np.int32(points.round())], (200, 120, 30))
        cv.circle(star, (100, 100), 25, (30, 200, 220), -1)
        cv.imwrite(str(folder / "star.png"), star)
        cv.imwrite(str(folder / "wood.png"), np.full((60, 40, 3), (60, 90, 130), "uint8"))
        unit = dict(
            file="star.png", outline=points.tolist(), fold=8, points=8,
            sha=hashlib.sha256((folder / "star.png").read_bytes()).hexdigest(),
        )
        (folder / "index.json").write_text(json.dumps([unit]))
        return folder

    def lost(self, engine, folder, *holes):
        """The answer for this damage on a lid of cream and brown frames, and the picture."""
        mask = np.maximum.reduce([box(*hole) for hole in holes])
        named = patch.dict(os.environ, {"MOSAIC_ORNAMENTS_DIR": str(folder)} if folder else {})
        with named:
            if folder is None:
                os.environ.pop("MOSAIC_ORNAMENTS_DIR", None)
            answer = self.run_job(engine, mask, FLAT, wooden())
        return answer, cv.imread(str(self.job / "restored.png"))

    def test_a_lost_middle_gets_a_star_before_the_engine_is_asked(self):
        engine = Engine()
        answer, out = self.lost(engine, self.stars(), (260, 210, 340, 290))
        self.assertEqual((answer["code"], answer["detail"]), ("ready", "star"))
        self.assertAlmostEqual(answer["damage_share"], 0.065, delta=0.01)
        self.assertFalse(hasattr(engine, "mask"))
        changed = np.any(out != wooden(), 2)
        self.assertTrue(changed[215:285, 265:335].mean() > 0.95)
        changed[200:300, 250:350] = False
        self.assertFalse(changed.any())

    def test_the_star_is_made_of_what_the_lid_has(self):
        _, out = self.lost(Engine(), self.stars(), (260, 210, 340, 290))
        heart, point = (np.int32(out[250, x]) for x in (300, 270))
        # The star was blue with a yellow heart. The lid is brown and cream.
        self.assertLess(np.abs(heart - CREAM).max(), 25, heart)
        self.assertLess(np.abs(point - BROWN).max(), 25, point)

    def test_the_engine_does_the_damage_beside_the_middle(self):
        engine = Engine()
        answer, out = self.lost(engine, self.stars(), (260, 210, 340, 290), (130, 130, 160, 160))
        self.assertEqual((answer["code"], answer["detail"]), ("ready", "star"))
        self.assertTrue(engine.mask[130:160, 130:160].all())
        self.assertFalse(engine.mask[200:300, 250:350].any())
        # It continues a lid that has its star already.
        self.assertTrue(np.any(engine.image != wooden(), 2)[250, 300])
        self.assertTrue((out[130:160, 130:160] == (10, 200, 30)).all())
        self.assertFalse((out[210:290, 260:340] == (10, 200, 30)).all(2).any())

    def test_no_result_when_the_other_damage_stays_open(self):
        holes = (260, 210, 340, 290), (130, 130, 160, 160)
        answer, _ = self.lost(Engine(code="no_match"), self.stars(), *holes)
        self.assertEqual((answer["code"], answer["detail"]), ("image_unsuitable", "no_match"))

    def test_a_small_lost_middle_is_the_engines_first(self):
        small = 290, 240, 310, 260
        answer, out = self.lost(Engine(), self.stars(), small)
        self.assertEqual(answer["detail"], "complete")
        self.assertTrue((out[240:260, 290:310] == (10, 200, 30)).all())
        answer, out = self.lost(Engine(code="no_match"), self.stars(), small)
        self.assertEqual((answer["code"], answer["detail"]), ("ready", "star"))
        # Another photo is the answer when the engine cannot read this one.
        answer, _ = self.lost(Engine(code="quality"), self.stars(), small)
        self.assertEqual((answer["code"], answer["detail"]), ("image_unsuitable", "quality"))

    def test_without_the_stars_the_engine_works_alone(self):
        for folder in (None, self.job / "nowhere"):
            with self.subTest(folder=folder):
                answer, _ = self.lost(Engine(), folder, (260, 210, 340, 290))
                self.assertEqual((answer["code"], answer["detail"]), ("ready", "complete"))

    def test_a_hole_beside_the_middle_gets_no_star(self):
        answer, _ = self.lost(Engine(code="no_match"), self.stars(), (130, 130, 180, 180))
        self.assertEqual((answer["code"], answer["detail"]), ("image_unsuitable", "no_match"))

    def test_the_engine_does_not_see_the_stars(self):
        # Its own way lays one of them as it is, in the other box's colours.
        seen = []

        def engine(*arguments, **options):
            seen.append(os.environ.get("MOSAIC_ORNAMENTS_DIR"))
            return Engine()(*arguments, **options)

        self.lost(engine, self.stars(), (130, 130, 180, 180))
        self.assertEqual(seen, [None])

    def test_a_star_takes_more_than_the_engine_does(self):
        engine = Engine()
        answer, _ = self.lost(engine, self.stars(), (185, 160, 415, 340))
        self.assertEqual((answer["code"], answer["detail"]), ("ready", "star"))
        self.assertAlmostEqual(answer["damage_share"], 0.37, delta=0.02)
        self.assertFalse(hasattr(engine, "mask"))
        answer, _ = self.lost(engine, self.stars(), (160, 145, 440, 355))
        self.assertEqual((answer["code"], answer["detail"]), ("damage_too_large", "area_limit"))

    def large(self, engine, corners=FLAT, tall=2):
        """The same box in a photo longer than SIDE, so that a smaller try is possible."""
        size = 640 * tall, 480 * tall
        image = cv.resize(photo(), size, interpolation=cv.INTER_NEAREST)
        mask = cv.resize(box(200, 200, 260, 250), size, interpolation=cv.INTER_NEAREST)
        corners = [[x * tall, y * tall] for x, y in corners]
        return self.run_job(engine, mask, corners, image), image, mask > 0

    def sizes(self, *reasons):
        """The engine refuses for these reasons in turn, then finishes. Returns the sizes it saw."""
        seen, reasons = [], list(reasons)

        def moody(action, image, mask, dest, **options):
            seen.append(cv.imread(str(image)).shape[1])
            engine = Engine(code=reasons.pop(0)) if reasons else Engine()
            return engine(action, image, mask, dest, **options)

        return moody, seen

    def test_a_large_photo_is_tried_smaller_before_it_is_refused(self):
        engine, seen = self.sizes("no_match", "boundary", "no_match")
        answer, image, damaged = self.large(engine)
        self.assertEqual((answer["code"], answer["width"], answer["height"]), ("ready", 1280, 960))
        self.assertEqual(seen, [1280, 1280, 1280, worker.SIDE])
        # The customer gets the photo back at its own size, changed only at the damage.
        out = cv.imread(str(self.job / "restored.png"))
        self.assertEqual(out.shape, image.shape)
        changed = np.any(out != image, 2)
        self.assertTrue(changed[damaged].all())
        self.assertFalse((changed & (cv.dilate(np.uint8(damaged), np.ones((25, 25))) == 0)).any())

    def test_a_smaller_try_that_fails_too_keeps_the_first_reason(self):
        engine, seen = self.sizes("no_match", "no_match", "no_match", "boundary", "boundary")
        answer, _, _ = self.large(engine)
        self.assertEqual((answer["code"], answer["detail"]), ("image_unsuitable", "no_match"))
        self.assertEqual(seen, [1280] * 3 + [worker.SIDE] * 2)

    def test_a_slow_job_gets_no_further_width(self):
        # The smaller tries count from the start of the job too, so that it ends in time.
        engine, seen = self.sizes(*["no_match"] * 5)
        clock = iter(range(0, 10000, worker.LAST_TRY + 1))
        with patch.object(worker.time, "monotonic", side_effect=lambda: next(clock)):
            self.large(engine)
        self.assertEqual(seen, [1280, worker.SIDE])

    def test_the_second_smaller_try_may_start_later(self):
        # On a busy machine the large tries alone take nearly LAST_TRY seconds.
        engine, seen = self.sizes(*["no_match"] * 4)
        clock = iter([0, 80, 160, 235, 300, 370])
        with patch.object(worker.time, "monotonic", side_effect=lambda: next(clock)):
            answer, _, _ = self.large(engine)
        self.assertEqual(seen, [1280] * 3 + [worker.SIDE] * 2)
        self.assertEqual(answer["code"], "ready")

    def test_no_smaller_try_when_it_cannot_help(self):
        for reason in ("geometry", "quality", "area_limit"):
            engine, seen = self.sizes(reason)
            self.assertNotEqual(self.large(engine)[0]["code"], "ready")
            self.assertEqual(seen, [1280], reason)

    def test_no_second_try_when_it_cannot_help(self):
        for reason in ("geometry", "quality", "area_limit"):
            calls = []

            def refuse(*args, **options):
                calls.append(1)
                return dict(status="x", code=reason)

            self.run_job(refuse, box(200, 200, 260, 250), FLAT)
            self.assertEqual(len(calls), 1, reason)

    def test_large_damage_stops_before_the_engine(self):
        engine = Engine()
        answer = self.run_job(engine, box(100, 100, 300, 375), FLAT)
        self.assertEqual(answer["code"], "damage_too_large")
        self.assertAlmostEqual(answer["damage_share"], 0.46, delta=0.02)
        self.assertFalse(hasattr(engine, "mask"))

    def test_damage_beside_the_lid(self):
        answer = self.run_job(Engine(), box(5, 200, 120, 260), FLAT)
        self.assertEqual((answer["code"], answer["detail"]), ("image_unsuitable", "outside_lid"))

    def seen(self, *codes):
        """The engine answers with these codes in turn. Keeps what it was given each time."""
        runs, codes = [], list(codes)

        def engine(action, image, mask, dest, **options):
            runs.append((cv.imread(str(mask), 0) > 0, _known_lid.get()))
            return Engine(code=codes.pop(0))(action, image, mask, dest, **options)

        return engine, runs

    def test_damage_on_a_side_reaches_the_engine_whole(self):
        # The engine restores the box's sides too. Only it can say what it cannot do.
        engine, runs = self.seen(None)
        side = box(60, 420, 300, 460)
        with patch.object(lid, "find", return_value=lid.from_corners((480, 640), FLAT)):
            answer = self.run_job(engine, side)
        self.assertEqual((answer["code"], answer["damage_share"]), ("ready", None))
        (mask, face), = runs
        self.assertIsNone(face)
        self.assertTrue(mask[side > 0].all())
        out = cv.imread(str(self.job / "restored.png"))
        self.assertTrue(np.any(out != photo(), 2)[side > 0].all())

    def test_the_lid_is_a_help_for_what_the_engine_cannot_place(self):
        engine, runs = self.seen("geometry", None)
        with patch.object(lid, "find", return_value=lid.from_corners((480, 640), FLAT)):
            answer = self.run_job(engine, box(60, 200, 140, 260))
        self.assertEqual(answer["code"], "ready")
        self.assertAlmostEqual(answer["damage_share"], 0.02, delta=0.01)
        (whole, none), (cut, face) = runs
        self.assertIsNone(none)
        self.assertTrue(whole[205:255, 62:138].all())
        self.assertEqual(face["corners"], lid.from_corners((480, 640), FLAT)["corners"])
        self.assertFalse(cut[:, :100].any())
        self.assertTrue(cut[205:255, 104:138].all())

    def test_a_mask_over_the_boxs_outline_is_cut_to_its_sides(self):
        # Three sides of a box seen from a corner, and a stroke that leaves the photo's box.
        sides = np.float32(
            [
                [[320, 60], [520, 150], [320, 240], [120, 150]],
                [[120, 150], [320, 240], [320, 400], [120, 310]],
                [[320, 240], [520, 150], [520, 310], [320, 400]],
            ]
        )
        engine, runs = self.seen("geometry", None)
        with patch.object(lid, "three_sides", return_value=sides):
            answer = self.run_job(engine, box(80, 200, 200, 260))
        self.assertEqual((answer["code"], len(runs)), ("ready", 2))
        (whole, _), (cut, face) = runs
        self.assertIsNone(face)
        self.assertTrue(whole[205:255, 82:198].all())
        self.assertFalse(cut[:, :120].any())
        self.assertTrue(cut[205:240, 124:198].all())
        # Beside the box, the photo stays as it was.
        out = cv.imread(str(self.job / "restored.png"))
        self.assertTrue((out[:, :120] == photo()[:, :120]).all())

    def test_other_refusals_are_the_engines_last_word(self):
        for reason in ("area_limit", "quality"):
            engine, runs = self.seen(reason)
            self.run_job(engine, box(60, 200, 140, 260))
            self.assertEqual(len(runs), 1, reason)

    def test_damage_beside_a_found_lid_needs_no_corners(self):
        # The lid is known already, so its corners would not help.
        engine, _ = self.seen("geometry")
        with patch.object(lid, "find", return_value=lid.from_corners((480, 640), FLAT)):
            answer = self.run_job(engine, box(60, 420, 300, 460))
        self.assertEqual((answer["code"], answer["detail"]), ("image_unsuitable", "outside_lid"))

    def test_no_lid_in_the_photo_asks_for_corners(self):
        engine, runs = self.seen("geometry")
        plain = np.full((480, 640, 3), 90, "uint8")
        answer = self.run_job(engine, box(200, 200, 260, 250), image=plain)
        self.assertEqual((answer["code"], answer["detail"]), ("corners_not_found", "geometry"))
        self.assertEqual(len(runs), 1)

    def test_unusable_corners(self):
        answer = self.run_job(Engine(), box(200, 200, 260, 250), [[1, 1], [9, 1], [9, 2], [1, 2]])
        self.assertEqual((answer["code"], answer["detail"]), ("image_unsuitable", "corners"))

    def test_failures_still_answer(self):
        answer = self.run_job(Engine(), box(0, 0, 0, 0), FLAT)
        self.assertEqual((answer["code"], answer["detail"]), ("error", "missing_mask"))
        answer = self.run_job(Engine(), np.zeros((10, 10), "uint8"), FLAT)
        self.assertEqual((answer["code"], answer["detail"]), ("error", "invalid_mask"))

        def broken(*args, **options):
            raise ValueError("Invalid coverage")

        answer = self.run_job(broken, box(200, 200, 260, 250), FLAT)
        self.assertEqual((answer["code"], answer["detail"]), ("error", "processing"))

        def mixed(*args, **options):
            raise active.ReleaseError("Release mismatch")

        answer = self.run_job(mixed, box(200, 200, 260, 250), FLAT)
        self.assertEqual((answer["code"], answer["detail"]), ("error", "engine_mismatch"))

    def test_unreadable_photo(self):
        (self.job / "photo").write_bytes(b"not a picture")
        cv.imwrite(str(self.job / "mask.png"), box(1, 1, 9, 9))
        worker.main([str(self.job)])
        answer = json.loads((self.job / "response.json").read_text())
        self.assertEqual((answer["code"], answer["detail"]), ("image_unsuitable", "invalid_image"))

    def test_probe(self):
        out = subprocess.run(
            [sys.executable, "-I", "-B", str(WORKER), "--probe"],
            capture_output=True, text=True, check=True, cwd=self.job,
        )
        self.assertEqual(json.loads(out.stdout), active.identity())

    def test_working_copies_stay_in_the_job(self):
        self.run_job(Engine(), box(200, 200, 260, 250), FLAT)
        self.assertIn(self.job.resolve(), Path(os.environ["MOSAIC_RESULTS"]).resolve().parents)


if __name__ == "__main__":
    unittest.main()
