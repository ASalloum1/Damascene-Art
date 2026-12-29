"""What the model gets to see of a photo: the whole of it, and its parts (ADR 0069).

Kept free of torch so it can be tested without model dependencies.
"""
from typing import Iterator

from PIL import Image, ImageOps

# The side of the square the model sees. Twice the standard 224, because the shop's pieces differ in their pattern.
SIDE = 448
# Around a photo that is not square: the mean colour the model was trained on, which says nothing to it.
GROUND = (124, 116, 104)

# Names what stands above and in `square`. Fingerprints of two preparations cannot be compared: change the name with
# them, and the index starts over (visual_search_service.py).
PREPARATION = "whole photo on 448 x 448"


def square(photo: Image.Image) -> Image.Image:
    """The whole photo on the square of the model. Nothing is cut away."""
    return ImageOps.pad(photo, (SIDE, SIDE), method=Image.Resampling.BICUBIC, color=GROUND)


def parts(photo: Image.Image) -> Iterator[Image.Image]:
    """Thirteen parts that overlap: four of 60% of each side, then nine of 40%. A small piece fills one of them."""
    width, height = photo.size
    for share, steps in ((0.6, 2), (0.4, 3)):
        w, h = width * share, height * share
        for row in range(steps):
            for column in range(steps):
                left, top = (width - w) * column / (steps - 1), (height - h) * row / (steps - 1)
                # At least one pixel, also of a photo that has no more.
                yield photo.crop((int(left), int(top), max(int(left) + 1, int(left + w)), max(int(top) + 1, int(top + h))))
