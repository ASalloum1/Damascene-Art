"""The real engine on a lid drawn here, started as the service starts it. Laptop only:
it needs torch and OpenCV, and may take a minute."""

import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
import cv2 as cv
import numpy as np
import active


def drawn_lid(size=520, lid=400):
    """An inlaid square lid, seen from above on a light table. No photo is involved."""
    y, x = np.mgrid[0:lid, 0:lid] - (lid - 1) / 2
    ring = np.maximum(abs(x), abs(y)) / (lid / 2)
    angle, radius = np.arctan2(y, x), np.hypot(x, y) / (lid / 2)
    wood, dark, bone, red = np.float32(
        [[60, 95, 140], [35, 45, 60], [205, 225, 235], [45, 40, 150]]
    )
    out = np.tile(wood, (lid, lid, 1))
    along = np.where(abs(x) > abs(y), y, x)
    for inner, outer, step, a, b in (
        (0.90, 0.97, 16, bone, dark),
        (0.72, 0.86, 40, red, bone),
        (0.62, 0.67, 12, dark, bone),
    ):
        band = (ring > inner) & (ring <= outer)
        tile = ((along + 1000 * step) // step % 2 < 1)[..., None]
        out[band] = np.where(tile, a, b)[band]
    for scale, a, b in (
        (0.56, bone, dark),
        (0.40, red, bone),
        (0.24, dark, bone),
        (0.12, bone, red),
    ):
        wave = abs((angle * 4 / np.pi) % 1 - 0.5) * 2
        star = radius < scale * (0.62 + 0.38 * wave)
        half = ((angle * 8 / np.pi) // 1 % 2 < 1)[..., None]
        out[star] = np.where(half, a, b)[star]
    for edge in (0.60, 0.69, 0.88, 0.985):
        out[abs(ring - edge) < 0.008] = dark
    table = np.full((size, size, 3), 236, np.float32)
    at = (size - lid) // 2
    table[at : at + lid, at : at + lid] = out
    grain = np.random.default_rng(4).normal(0, 4, (size, size, 1))
    return np.uint8(np.clip(cv.GaussianBlur(table, (0, 0), 0.7) + grain, 0, 255))


def drawn_side(width=800, height=190, motifs=8):
    """One side of the same box: a row of lozenges between two chequered rails."""
    wood, dark, bone, red = np.float32(
        [[60, 95, 140], [35, 45, 60], [205, 225, 235], [45, 40, 150]]
    )
    out = np.tile(wood, (height, width, 1))
    y, x = np.mgrid[0:height, 0:width]
    pitch = width / motifs
    along = (x % pitch) - pitch / 2
    away = abs(along) + abs(y - height / 2)
    for size, tone in ((60, dark), (54, bone), (44, red), (30, dark), (18, bone)):
        out[away < size] = tone
    for top in (6, height - 18):
        rail = (y >= top) & (y < top + 12)
        out[rail] = np.where((x // 14 % 2 < 1)[..., None], bone, dark)[rail]
    out[(y < 5) | (y >= height - 5) | (abs(along) > pitch / 2 - 3)] = dark
    return out


LID = [[458, 64], [908, 212], [610, 549], [92, 293]]
LEFT = [[92, 293], [610, 549], [599, 736], [133, 471]]
RIGHT = [[610, 549], [908, 212], [873, 385], [599, 736]]


def onto(corners, shape):
    h, w = shape[:2]
    return cv.getPerspectiveTransform(
        np.float32([[0, 0], [w, 0], [w, h], [0, h]]), np.float32(corners)
    )


def drawn_box(size=(1000, 800), fine=3):
    """The lid and two sides of a box, seen from a corner."""
    lid = drawn_lid(404)[2:402, 2:402]
    canvas = tuple(fine * n for n in size)
    out = np.full((*canvas[::-1], 3), 236, "uint8")
    for corners, face, light in (
        (LID, lid, 1),
        (LEFT, drawn_side(), 0.8),
        (RIGHT, drawn_side(), 0.6),
    ):
        H = onto(fine * np.float32(corners), face.shape)
        seen = cv.warpPerspective(np.full(face.shape[:2], 255, "uint8"), H, canvas) > 127
        out[seen] = cv.warpPerspective(np.uint8(face * light), H, canvas)[seen]
    out = cv.resize(out, size, interpolation=cv.INTER_AREA)
    grain = np.random.default_rng(4).normal(0, 3, (*size[::-1], 1))
    return np.uint8(np.clip(out + grain, 0, 255))


def damage_on(corners, x0, y0, x1, y1, size=(1000, 800)):
    """A rectangle of a face, given in parts of it, where it lies in the picture."""
    H = onto(corners, (1, 1))
    spot = cv.perspectiveTransform(np.float32([[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]]), H)
    return cv.fillConvexPoly(np.zeros(size[::-1], "uint8"), np.int32(np.rint(spot[0])), 255) > 0


@unittest.skipUnless(importlib.util.find_spec("torch"), "needs torch")
class Restoration(unittest.TestCase):
    def restore(self, photo, mask):
        with tempfile.TemporaryDirectory() as folder:
            job = Path(folder)
            (job / "tmp").mkdir()
            cv.imwrite(str(job / "photo.png"), photo)
            (job / "photo.png").rename(job / "photo")
            cv.imwrite(str(job / "mask.png"), mask)
            subprocess.run(
                [sys.executable, "-I", "-B", str(active.ROOT.parent / "app/worker.py"), folder],
                env=dict(os.environ, TMPDIR=str(job / "tmp"), OMP_NUM_THREADS="2"),
                check=True,
                timeout=600,
            )
            answer = json.loads((job / "response.json").read_text())
            self.assertEqual(answer["code"], "ready", answer)
            out = cv.imread(str(job / "restored.png"))
        self.assertEqual(list((active.ROOT / "results").glob("*")), [])
        # Beside the stroke nothing changed.
        around = cv.dilate(mask, np.ones((13, 13), "uint8")) > 0
        self.assertTrue((out[~around] == photo[~around]).all())
        return out

    def assertBack(self, out, photo, clean, broken):
        """The pattern is back: much closer to the drawing than the broken wood was."""
        error = lambda image: np.abs(image[broken].astype(float) - clean[broken]).mean()
        self.assertLess(error(out), 0.4 * error(photo))

    def test_damage_on_the_sides_of_a_box(self):
        clean = drawn_box()
        side = damage_on(LEFT, 0.40, 0.2, 0.52, 0.8)
        top = damage_on(LID, 0.62, 0.3, 0.78, 0.48)
        for name, faces in (("one side", [side]), ("a side and the lid", [side, top])):
            with self.subTest(name):
                broken = np.any(faces, axis=0)
                photo = clean.copy()
                photo[broken] = (62, 88, 122)
                out = self.restore(photo, np.uint8(broken) * 255)
                for face in faces:
                    self.assertBack(out, photo, clean, face)

    def test_a_stroke_over_the_rim(self):
        clean = drawn_lid()
        stroke = np.zeros(clean.shape[:2], "uint8")
        cv.line(stroke, (410, 250), (468, 262), 255, 34)
        lid = np.zeros_like(stroke)
        lid[60:460, 60:460] = 255
        broken = (stroke > 0) & (lid > 0)
        photo = clean.copy()
        photo[broken] = (62, 88, 122)
        out = self.restore(photo, stroke)
        # The search places the rim within a few pixels of where it is drawn.
        table = cv.dilate(lid, np.ones((7, 7), "uint8")) == 0
        self.assertTrue((out[table] == photo[table]).all())
        self.assertBack(out, photo, clean, broken)


if __name__ == "__main__":
    unittest.main()
