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


@unittest.skipUnless(importlib.util.find_spec("torch"), "needs torch")
class Restoration(unittest.TestCase):
    def test_a_stroke_over_the_rim(self):
        clean = drawn_lid()
        stroke = np.zeros(clean.shape[:2], "uint8")
        cv.line(stroke, (410, 250), (468, 262), 255, 34)
        lid = np.zeros_like(stroke)
        lid[60:460, 60:460] = 255
        broken = (stroke > 0) & (lid > 0)
        photo = clean.copy()
        photo[broken] = (62, 88, 122)
        with tempfile.TemporaryDirectory() as folder:
            job = Path(folder)
            (job / "tmp").mkdir()
            cv.imwrite(str(job / "photo.png"), photo)
            (job / "photo.png").rename(job / "photo")
            cv.imwrite(str(job / "mask.png"), stroke)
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
        # Beside the stroke, and beside the lid, nothing changed.
        around = cv.dilate(stroke, np.ones((13, 13), "uint8")) > 0
        self.assertTrue((out[~around] == photo[~around]).all())
        # The search places the rim within a few pixels of where it is drawn.
        table = cv.dilate(lid, np.ones((7, 7), "uint8")) == 0
        self.assertTrue((out[table] == photo[table]).all())
        # The pattern is back: much closer to the drawing than the broken wood was.
        error = lambda image: np.abs(image[broken].astype(float) - clean[broken]).mean()
        self.assertLess(error(out), 0.4 * error(photo))


if __name__ == "__main__":
    unittest.main()
