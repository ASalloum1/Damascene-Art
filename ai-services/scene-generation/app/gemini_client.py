import base64
import io
import logging

from google import genai
from google.genai import types
from PIL import Image

from app.config import settings

logger = logging.getLogger(__name__)

# Singleton client — reuse the same instance across requests
_client = genai.Client(api_key=settings.GEMINI_API_KEY)


def generate_image(prompt_text: str, image_bytes: bytes, image_mime: str) -> dict:
    """Call Gemini multimodal with [image, text]. Return dict with base64 image + token usage."""
    response = _client.models.generate_content(
        model=settings.GEMINI_MODEL,
        contents=[
            types.Part.from_bytes(data=image_bytes, mime_type=image_mime),
            prompt_text,
        ],
    )

    # Walk parts to find the inline image
    out_bytes: bytes | None = None
    for part in response.candidates[0].content.parts:
        inline = getattr(part, "inline_data", None)
        if inline and inline.data:
            out_bytes = inline.data
            break

    if out_bytes is None:
        raise RuntimeError("Gemini response contained no image part")

    # Defensive: verify the returned bytes are a valid image before forwarding.
    try:
        Image.open(io.BytesIO(out_bytes)).verify()
    except Exception as e:
        raise RuntimeError(f"Gemini returned invalid image bytes: {e}")

    out_b64 = base64.b64encode(out_bytes).decode("ascii")

    usage = response.usage_metadata
    return {
        "image_base64": out_b64,
        "input_tokens": getattr(usage, "prompt_token_count", 0) or 0,
        "output_tokens": getattr(usage, "candidates_token_count", 0) or 0,
    }
