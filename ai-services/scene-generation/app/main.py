import base64
import logging
import secrets

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.gemini_client import (
    GeneratedImage,
    SceneGenerationError,
    fit_within,
    generate_image,
    get_gemini_client,
)
from app.place_photo import PlacePhoto, UnreadablePlacePhoto, prepare_place_photo
from app.prompts import build_customer_prompt, build_place_prompt
from app.schemas import ErrorResponse, GenerateResponse, ThemesResponse
from app.themes import get_theme, list_themes

logging.basicConfig(level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO))
logger = logging.getLogger(__name__)

app = FastAPI(
    title="Damascene Art Scene Generation",
    version="1.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],   # gateway is the only public ingress; lock down origins there if needed
    allow_methods=["*"],
    allow_headers=["*"],
)

ALLOWED_MIMES = {"image/jpeg", "image/png", "image/webp"}
# Returned instead of the provider's error text, which can carry quota details.
UPSTREAM_ERROR = "upstream model error"
# The same, when Google drew nothing and bills nothing. Laravel then gives the customer the picture of the day back.
UPSTREAM_REFUSED = "upstream model refused the request"
# Laravel tells the customer that their photo is the trouble by this detail.
UNREADABLE_PLACE = "unreadable place photo"
MAX_PRODUCT_NAME_CHARS = 255


def require_api_key(x_api_key: str | None = Header(None)):
    expected = settings.SCENE_SERVICE_API_KEY
    if not x_api_key or not expected:
        raise HTTPException(status_code=401, detail="invalid or missing X-API-Key")
    if not secrets.compare_digest(x_api_key.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="invalid or missing X-API-Key")


async def read_source_image(image: UploadFile) -> bytes:
    if image.content_type not in ALLOWED_MIMES:
        raise HTTPException(422, "unsupported image type")
    raw = await image.read()
    if len(raw) > settings.MAX_IMAGE_BYTES:
        raise HTTPException(422, "image too large")
    if len(raw) == 0:
        raise HTTPException(422, "empty image")
    return raw


# The SDK call blocks for the whole generation, so routes run it in a worker thread: on the event
# loop it would hold every other request, /health and a second generation included.
def run_generation(
    route: str, prompt_text: str, raw: bytes, mime: str, model: str, thinking_level: str, client, place: PlacePhoto | None = None,
) -> GeneratedImage:
    try:
        return generate_image(
            prompt_text,
            raw,
            mime,
            model=model,
            thinking_level=thinking_level,
            client=client,
            place=place,
        )
    except SceneGenerationError as exc:
        logger.error("%s: generate_image failed (%s, status=%s)", route, exc.error_class, exc.status)
        raise HTTPException(502, UPSTREAM_REFUSED if exc.unbilled else UPSTREAM_ERROR) from None


def to_response(result: GeneratedImage, data: bytes, mime: str, model: str) -> GenerateResponse:
    return GenerateResponse(
        image_base64=base64.b64encode(data).decode("ascii"),
        image_mime=mime,
        input_tokens=result.input_tokens,
        output_tokens=result.output_tokens,
        model=model,
    )


# ── Endpoints ──────────────────────────────────────────────

@app.get("/health")
def health():
    return {"status": "ok", "model": settings.GEMINI_MODEL, "place_model": settings.GEMINI_PLACE_MODEL}


@app.get("/themes", response_model=ThemesResponse, dependencies=[Depends(require_api_key)])
def themes():
    return {"themes": list_themes()}


@app.post(
    "/customer-edit",
    response_model=GenerateResponse,
    responses={422: {"model": ErrorResponse}, 502: {"model": ErrorResponse}},
    dependencies=[Depends(require_api_key)],
)
async def customer_edit(
    image: UploadFile = File(...),
    prompt: str = Form(""),
    place: UploadFile | None = File(None),
    product_name: str = Form("", max_length=MAX_PRODUCT_NAME_CHARS),
    client=Depends(get_gemini_client),
):
    """Without `place`, `prompt` says how to change the photo `image`. With `place`, a photo of the customer's home, the
    product of `image` is put into it: `prompt` may then say where, and `product_name` which thing in `image` is meant."""
    raw = await read_source_image(image)
    if len(prompt) > settings.MAX_PROMPT_CHARS:
        raise HTTPException(422, "prompt too long")
    if place is None and not prompt.strip():
        raise HTTPException(422, "empty prompt")

    place_photo = None
    if place is not None:
        try:
            place_photo = await run_in_threadpool(prepare_place_photo, await read_source_image(place))
        except UnreadablePlacePhoto:
            raise HTTPException(422, UNREADABLE_PLACE) from None

    if place_photo:
        text, model, level = build_place_prompt(prompt, product_name), settings.GEMINI_PLACE_MODEL, settings.GEMINI_PLACE_THINKING_LEVEL
    else:
        text, model, level = build_customer_prompt(prompt), settings.GEMINI_MODEL, settings.GEMINI_THINKING_LEVEL
    result = await run_in_threadpool(run_generation, "customer_edit", text, raw, image.content_type, model, level, client, place_photo)
    # The edit is handed to the custom-order form; ADR 0026 caps its output at 2 MB.
    try:
        data, mime = fit_within(result.data, result.mime, settings.CUSTOMER_EDIT_MAX_OUTPUT_BYTES)
    except SceneGenerationError as exc:
        logger.error("customer_edit: fit_within failed (%s, status=%s)", exc.error_class, exc.status)
        raise HTTPException(502, UPSTREAM_ERROR) from None
    return to_response(result, data, mime, model)


@app.post(
    "/marketing",
    response_model=GenerateResponse,
    responses={422: {"model": ErrorResponse}, 502: {"model": ErrorResponse}},
    dependencies=[Depends(require_api_key)],
)
async def marketing(
    image: UploadFile = File(...),
    theme_id: str = Form(...),
    client=Depends(get_gemini_client),
):
    raw = await read_source_image(image)
    theme = get_theme(theme_id)
    if not theme:
        raise HTTPException(422, "unknown theme_id")

    result = await run_in_threadpool(
        run_generation,
        "marketing", theme["prompt"], raw, image.content_type, settings.GEMINI_MODEL, settings.GEMINI_MARKETING_THINKING_LEVEL, client,
    )
    return to_response(result, result.data, result.mime, settings.GEMINI_MODEL)
