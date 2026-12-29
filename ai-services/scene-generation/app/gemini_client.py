"""Gemini image generation behind one function, with the SDK client built lazily.

`generate_image` takes the model, thinking level and client explicitly so the HTTP
routes (which read them from settings) and the live comparison helper (which runs
several models) share the same request and response handling. Tests pass a fake
client; nothing here builds a real client at import time.
"""
import io
import logging
import time
from dataclasses import dataclass
from functools import lru_cache

import httpx
from google import genai
from google.genai import types
from PIL import Image, UnidentifiedImageError

from app.config import settings
from app.photo import Photo

logger = logging.getLogger(__name__)

_FORMAT_MIMES = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}


class SceneGenerationError(Exception):
    """The model call failed or returned no usable image. Callers answer with a generic
    error and log only `error_class` and `status`, never the message. `unbilled`: Google answered with an
    HTTP error, for which it bills nothing (its billing page), or was never reached."""

    def __init__(self, message: str, *, error_class: str | None = None, status: int | None = None, unbilled: bool = False):
        super().__init__(message)
        self.error_class = error_class or type(self).__name__
        self.status = status
        self.unbilled = unbilled


class GenerationUnavailable(SceneGenerationError):
    """Service access was refused. Never pass the provider's explanation on."""


def access_refused(exc: Exception, status: int | None) -> bool:
    if status in (401, 402, 403, 429):
        return True
    if status != 400:
        return False
    # A bad request can also mean a malformed prompt or a model setting. Only recognise access errors.
    body = getattr(exc, "details", None)
    error = body.get("error", body) if isinstance(body, dict) else {}
    details = error.get("details") if isinstance(error, dict) else None
    if isinstance(details, list) and any(
        isinstance(item, dict) and item.get("reason") in {"API_KEY_INVALID", "API_KEY_EXPIRED", "BILLING_DISABLED"}
        for item in details
    ):
        return True
    message = str(getattr(exc, "message", "")).lower()
    return "billing" in message or (
        "api key" in message and any(term in message for term in ("not valid", "invalid", "expired", "revoked"))
    )


@dataclass(frozen=True)
class GeneratedImage:
    data: bytes
    mime: str
    input_tokens: int
    output_tokens: int


@lru_cache(maxsize=1)
def get_gemini_client():
    """The shared SDK client, created on first use (a FastAPI dependency)."""
    return genai.Client(
        api_key=settings.GEMINI_API_KEY,
        http_options=types.HttpOptions(
            timeout=settings.GEMINI_TIMEOUT_SECONDS * 1000,
            retry_options=types.HttpRetryOptions(attempts=1),
        ),
    )


def generation_config(thinking_level: str, aspect_ratio: str | None = None) -> types.GenerateContentConfig | None:
    parts = {}
    if thinking_level and thinking_level != "off":
        parts["thinking_config"] = types.ThinkingConfig(thinking_level=types.ThinkingLevel(thinking_level.upper()))
    if aspect_ratio:
        # The size is said too: a larger default of another model would cost more than three times as much.
        parts["image_config"] = types.ImageConfig(aspect_ratio=aspect_ratio, image_size="1K")
    return types.GenerateContentConfig(**parts) if parts else None


def image_mime(data: bytes) -> str:
    """The real type of image bytes (the model may label JPEG output as PNG)."""
    try:
        with Image.open(io.BytesIO(data)) as image:
            image.load()
            fmt = image.format
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as exc:
        raise SceneGenerationError(f"model returned invalid image bytes ({type(exc).__name__})") from exc
    mime = _FORMAT_MIMES.get(fmt or "")
    if mime is None:
        raise SceneGenerationError(f"model returned an unsupported image format: {fmt}")
    return mime


def fit_within(data: bytes, mime: str, max_bytes: int) -> tuple[bytes, str]:
    """Re-encode as JPEG (and downscale if needed) until the image fits `max_bytes`."""
    if len(data) <= max_bytes:
        return data, mime
    with Image.open(io.BytesIO(data)) as source:
        image = source.convert("RGB")
    while True:
        for quality in (90, 82, 74, 66):
            buffer = io.BytesIO()
            image.save(buffer, format="JPEG", quality=quality, optimize=True)
            if buffer.tell() <= max_bytes:
                return buffer.getvalue(), "image/jpeg"
        if max(image.size) <= 256:
            raise SceneGenerationError("could not fit the generated image within the size limit")
        image = image.resize((max(1, int(image.width * 0.8)), max(1, int(image.height * 0.8))), Image.LANCZOS)


def generate_image(
    prompt_text: str,
    image_bytes: bytes,
    source_mime: str,
    *,
    model: str,
    thinking_level: str,
    client=None,
    place: Photo | None = None,
    aspect_ratio: str | None = None,
    deadline: int | None = None,
) -> GeneratedImage:
    """Send [image, prompt] to Gemini and return the final (non-thought) image it produced.

    With `place`, the request is [image, place, prompt]. `aspect_ratio` asks for a format and for the size 1K. With one
    image the model keeps the format of that image by itself; with two, Google does not say which one it follows.
    """
    client = client or get_gemini_client()
    config = generation_config(thinking_level, aspect_ratio)
    if deadline is not None:
        # Include upload, photo preparation and waiting for a worker. Leave time to encode and return the picture.
        remaining = min(settings.GEMINI_TIMEOUT_SECONDS, deadline - time.time() - 5)
        if remaining <= 0:
            raise SceneGenerationError("caller deadline reached", unbilled=True)
        config = config or types.GenerateContentConfig()
        config.http_options = types.HttpOptions(timeout=max(1, int(remaining * 1000)))
    try:
        response = client.models.generate_content(
            model=model,
            contents=[
                types.Part.from_bytes(data=image_bytes, mime_type=source_mime),
                *([types.Part.from_bytes(data=place.data, mime_type=place.mime)] if place else []),
                prompt_text,
            ],
            config=config,
        )
    except Exception as exc:  # the SDK raises APIError subclasses and transport errors
        status = getattr(exc, "code", None)
        if not isinstance(status, int):
            status = None
        failure = GenerationUnavailable if access_refused(exc, status) else SceneGenerationError
        raise failure(
            f"model call failed ({type(exc).__name__}, status={status})",
            error_class=type(exc).__name__,
            status=status,
            unbilled=status is not None or isinstance(exc, (httpx.ConnectError, httpx.ConnectTimeout)),
        ) from exc

    out_bytes: bytes | None = None
    candidates = getattr(response, "candidates", None) or []
    parts = (getattr(candidates[0].content, "parts", None) or []) if candidates and candidates[0].content else []
    for part in parts:
        inline = getattr(part, "inline_data", None)
        # Thinking models may stream interim "thought" images before the final one.
        if inline and inline.data and not getattr(part, "thought", False):
            out_bytes = inline.data
    if out_bytes is None:
        # A blocked prompt has no candidates. A SAFETY finish after processing can cost input tokens.
        blocked = not candidates and getattr(getattr(response, "prompt_feedback", None), "block_reason", None)
        raise SceneGenerationError("model response contained no image part", unbilled=bool(blocked))

    usage = getattr(response, "usage_metadata", None)
    return GeneratedImage(
        data=out_bytes,
        mime=image_mime(out_bytes),
        input_tokens=getattr(usage, "prompt_token_count", 0) or 0,
        output_tokens=getattr(usage, "candidates_token_count", 0) or 0,
    )
