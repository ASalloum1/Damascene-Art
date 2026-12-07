"""Image decoding shared by indexing and search.

Kept free of torch so it can be tested without model dependencies.
"""
from io import BytesIO
from pathlib import Path
from typing import Union

from PIL import Image, ImageOps

ImageInput = Union[Image.Image, str, Path, bytes]


def load_rgb_image(image: ImageInput) -> Image.Image:
    """Decode an image, apply its EXIF orientation, and return it in RGB mode.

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

    pil = ImageOps.exif_transpose(pil)

    # DINOv2 expects RGB. Convert grayscale, RGBA, etc. to RGB.
    if pil.mode != "RGB":
        pil = pil.convert("RGB")

    return pil
