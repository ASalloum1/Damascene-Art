"""A photo made ready for the model: of the customer's place, or of a product. It lives in memory only: never saved, never logged."""
import io
import math
from dataclasses import dataclass

from PIL import Image, ImageOps, UnidentifiedImageError

# The formats that every image model of Gemini lists (docs, "Aspect ratios and image size"). Any other is refused with
# 400 INVALID_ARGUMENT, and some models know a few more (1:4, 1:8 and their opposites).
ASPECT_RATIOS = ("1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9")

# More than the model looks at: its picture has about 1K, and the upload stays small.
PLACE_LONGEST_SIDE = 2048
# As in the trial of the product wishes (docs/academic/product-wish): a larger photo costs more, and was not tried.
PRODUCT_LONGEST_SIDE = 1400

# A small file can unpack to gigabytes. A JPEG is read at a fraction of its size, so a phone's 108 MP pass.
MAX_PIXELS = 60_000_000


class UnreadablePhoto(Exception):
    """The bytes are no photo that can be opened."""


@dataclass(frozen=True)
class Photo:
    data: bytes
    mime: str
    aspect_ratio: str


def nearest_aspect_ratio(width: int, height: int) -> str:
    def distance(name: str) -> float:
        across, down = map(int, name.split(":"))
        return abs(math.log(width / height) - math.log(across / down))

    return min(ASPECT_RATIOS, key=distance)


def prepare_photo(raw: bytes, longest_side: int) -> Photo:
    """Upright, at most `longest_side`, and without what the phone wrote into it (where and when it was taken).

    A phone stores a photo on its side with a note which way is up. The sides are read after turning it, because the
    answer has to have the format that the customer sees.
    """
    try:
        with Image.open(io.BytesIO(raw)) as source:
            source.draft("RGB", (longest_side, longest_side))
            if source.width * source.height > MAX_PIXELS:
                raise UnreadablePhoto("too many pixels")
            colours = source.info.get("icc_profile")
            image = ImageOps.exif_transpose(source).convert("RGB")
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, SyntaxError, ValueError) as exc:
        raise UnreadablePhoto(type(exc).__name__) from None
    image.thumbnail((longest_side, longest_side), Image.LANCZOS)
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=92, icc_profile=colours, exif=b"")
    return Photo(buffer.getvalue(), "image/jpeg", nearest_aspect_ratio(*image.size))
