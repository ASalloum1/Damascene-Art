import logging
import secrets

from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Header, Depends
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.schemas import GenerateResponse, ThemesResponse, ErrorResponse
from app.themes import get_theme, list_themes
from app.prompts import build_customer_prompt
from app.gemini_client import generate_image

logging.basicConfig(level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO))
logger = logging.getLogger(__name__)

app = FastAPI(
    title="Damascene Art Scene Generation",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],   # gateway is the only public ingress; lock down origins there if needed
    allow_methods=["*"],
    allow_headers=["*"],
)

ALLOWED_MIMES = {"image/jpeg", "image/png", "image/webp"}


def require_api_key(x_api_key: str | None = Header(None)):
    expected = settings.SCENE_SERVICE_API_KEY
    if not x_api_key or not expected:
        raise HTTPException(status_code=401, detail="invalid or missing X-API-Key")
    if not secrets.compare_digest(x_api_key.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="invalid or missing X-API-Key")


# ── Endpoints ──────────────────────────────────────────────

@app.get("/health")
def health():
    return {"status": "ok", "model": settings.GEMINI_MODEL}


@app.get("/themes", response_model=ThemesResponse, dependencies=[Depends(require_api_key)])
def themes():
    return {"themes": list_themes()}


@app.post(
    "/customer-edit",
    response_model=GenerateResponse,
    responses={400: {"model": ErrorResponse}, 502: {"model": ErrorResponse}},
    dependencies=[Depends(require_api_key)],
)
async def customer_edit(
    image: UploadFile = File(...),
    prompt: str = Form(...),
):
    # Validation
    if image.content_type not in ALLOWED_MIMES:
        raise HTTPException(400, f"unsupported image type: {image.content_type}")
    raw = await image.read()
    if len(raw) > settings.MAX_IMAGE_BYTES:
        raise HTTPException(400, f"image too large: {len(raw)} bytes")
    if len(raw) == 0:
        raise HTTPException(400, "empty image")
    if len(prompt) > settings.MAX_PROMPT_CHARS:
        raise HTTPException(400, "prompt too long")
    if not prompt.strip():
        raise HTTPException(400, "empty prompt")

    full_prompt = build_customer_prompt(prompt)

    try:
        result = generate_image(full_prompt, raw, image.content_type)
    except Exception as e:
        logger.exception("gemini call failed")
        raise HTTPException(502, f"upstream model error: {e}")

    return GenerateResponse(
        image_base64=result["image_base64"],
        input_tokens=result["input_tokens"],
        output_tokens=result["output_tokens"],
        model=settings.GEMINI_MODEL,
    )


@app.post(
    "/marketing",
    response_model=GenerateResponse,
    responses={400: {"model": ErrorResponse}, 502: {"model": ErrorResponse}},
    dependencies=[Depends(require_api_key)],
)
async def marketing(
    image: UploadFile = File(...),
    theme_id: str = Form(...),
):
    if image.content_type not in ALLOWED_MIMES:
        raise HTTPException(400, f"unsupported image type: {image.content_type}")
    raw = await image.read()
    if len(raw) > settings.MAX_IMAGE_BYTES:
        raise HTTPException(400, "image too large")
    if len(raw) == 0:
        raise HTTPException(400, "empty image")

    theme = get_theme(theme_id)
    if not theme:
        raise HTTPException(400, f"unknown theme_id: {theme_id}")

    try:
        result = generate_image(theme["prompt"], raw, image.content_type)
    except Exception as e:
        logger.exception("gemini call failed")
        raise HTTPException(502, f"upstream model error: {e}")

    return GenerateResponse(
        image_base64=result["image_base64"],
        input_tokens=result["input_tokens"],
        output_tokens=result["output_tokens"],
        model=settings.GEMINI_MODEL,
    )
