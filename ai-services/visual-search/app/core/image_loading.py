"""Image decoding shared by indexing and search.

Kept free of torch so it can be tested without model dependencies.
"""
from io import BytesIO
from pathlib import Path
from typing import Union

from PIL import Image, ImageOps

ImageInput = Union[Image.Image, str, Path, bytes]

# The longest side that is kept. A part of 40% still has more pixels than the model looks at, and a phone's photo of
# 48 megapixels is read in a tenth of the time.
LONGEST = 1280


def load_rgb_image(image: ImageInput) -> Image.Image:
    """Decode an image, apply its EXIF orientation, and return it in RGB mode, at most LONGEST on a side.

    Phone photos usually store pixels sideways with an EXIF orientation tag.
    Applying the tag here keeps index and query embeddings of the same photo
    in the same orientation that a browser displays.
    """
    if isinstance(image, Image.Image):
        pil = image
    elif isinstance(image, (str, Path)):
        pil = Image.open(image)
    elif isinstance(image, bytes):
        pil = Image.open(BytesIO(image))
    else:
        raise TypeError(
            f"Unsupported image type: {type(image).__name__}. "
            "Expected PIL.Image, str, Path, or bytes."
        )

    # A JPEG can be read at a half, a quarter or an eighth of its size. Other kinds ignore this.
    pil.draft("RGB", (LONGEST, LONGEST))
    pil = ImageOps.exif_transpose(pil)

    # DINOv2 expects RGB. Convert grayscale, RGBA, etc. to RGB.
    if pil.mode != "RGB":
        pil = pil.convert("RGB")

    pil.thumbnail((LONGEST, LONGEST))
    return pil
