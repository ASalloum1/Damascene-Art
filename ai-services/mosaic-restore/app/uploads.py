"""Reads what a request sends and refuses, with a code, what the engine could not use."""
import io
import json
import math

from PIL import Image

from app.config import Settings

# The engine restores at most 40% of what it sees of the box (engine/active.py). Damage over 40%
# of the whole picture is over that for every lid in it, so it is refused without a run.
MAX_DAMAGE_SHARE = 0.40
DAMAGED_FROM = 128
EXIF_ORIENTATION = 0x0112


class Refused(Exception):
    """`image_unsuitable` and `damage_too_large` are about the customer's picture; `error` means
    the caller broke the interface."""

    def __init__(self, code: str, detail: str):
        super().__init__(f"{code}: {detail}")
        self.code = code
        self.detail = detail


def _open(raw: bytes, formats: tuple[str, ...], refusal: Refused) -> Image.Image:
    try:
        return Image.open(io.BytesIO(raw), formats=formats)
    except Image.DecompressionBombError:
        raise Refused("error", "too_large") from None
    except Exception:  # Pillow's decoders raise almost anything on a broken file.
        raise refusal from None


def check_photo(raw: bytes, settings: Settings) -> tuple[int, int]:
    """The photo's size, once it is known to be one whole, upright, opaque picture within the limits.

    Laravel shrinks every photo below these limits, so one above them is Laravel's mistake. Another photo of
    the customer's would end the same way."""
    invalid = Refused("image_unsuitable", "invalid_image")
    if len(raw) > settings.MOSAIC_MAX_IMAGE_BYTES:
        raise Refused("error", "too_large")
    with _open(raw, ("JPEG", "PNG"), invalid) as photo:
        # From the header, before any pixel is decoded.
        if max(photo.size) > settings.MOSAIC_MAX_IMAGE_SIDE:
            raise Refused("error", "too_large")
        if getattr(photo, "is_animated", False):
            raise invalid
        try:
            photo.load()
            turned = photo.getexif().get(EXIF_ORIENTATION) in range(2, 9)
            transparent = photo.has_transparency_data and photo.convert("RGBA").getchannel("A").getextrema()[0] < 255
        except Exception:
            raise invalid from None
        # The engine would turn the photo by its tag, and the mask and corners would no longer fit it.
        if turned:
            raise Refused("image_unsuitable", "not_upright")
        if transparent:
            raise Refused("image_unsuitable", "transparent")
        return photo.size


def check_mask(raw: bytes, size: tuple[int, int], settings: Settings) -> None:
    invalid = Refused("error", "invalid_mask")
    if len(raw) > settings.MOSAIC_MAX_IMAGE_BYTES:
        raise invalid
    with _open(raw, ("PNG",), invalid) as mask:
        if mask.size != size:
            raise Refused("error", "mask_size")
        try:
            levels = mask.convert("L").histogram()
        except Exception:
            raise invalid from None
    damaged = sum(levels[DAMAGED_FROM:])
    if not damaged:
        raise Refused("error", "empty_mask")
    if damaged > MAX_DAMAGE_SHARE * size[0] * size[1]:
        raise Refused("damage_too_large", "picture")


def read_corners(text: str | None, size: tuple[int, int]) -> list[list[float]] | None:
    """The lid's 4 or 8 corners, or None when the engine has to find the lid itself."""
    if text is None:
        return None
    try:
        corners = json.loads(text)
    except (ValueError, RecursionError):
        corners = None
    if not (isinstance(corners, list) and len(corners) in (4, 8) and all(_is_point(corner, size) for corner in corners)):
        raise Refused("error", "invalid_corners")
    return corners


def _is_point(corner, size: tuple[int, int]) -> bool:
    return (
        isinstance(corner, list) and len(corner) == 2
        and all(type(value) in (int, float) and math.isfinite(value) and 0 <= value <= limit for value, limit in zip(corner, size))
    )
