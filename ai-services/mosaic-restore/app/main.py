"""The restoration engine's HTTP service. Laravel is its only caller, on this machine.

It answers with codes, never with text for people: the site writes that in the customer's language.
"""
import ipaddress
import logging
import re
import secrets
import sys
from contextlib import asynccontextmanager

from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response

from app.config import BASE_DIR, Settings
from app.restorer import Busy, Restorer
from app.uploads import Refused, check_mask, check_photo, read_corners

# -I and -B: the worker imports only its own packages and leaves no bytecode in the engine's folder.
WORKER = [sys.executable, "-I", "-B", str(BASE_DIR / "app" / "worker.py")]
LOCAL_HOST = re.compile(r"(127\.0\.0\.1|localhost|\[::1\])(:\d+)?", re.IGNORECASE)


def _is_local(request: Request) -> bool:
    """From this machine, and addressed to it: a web page whose domain points at 127.0.0.1
    reaches the port too, and only its Host header gives it away."""
    try:
        caller = ipaddress.ip_address(request.client.host if request.client else "")
    except ValueError:
        return False
    return caller.is_loopback and LOCAL_HOST.fullmatch(request.headers.get("host", "")) is not None


def create_app(settings: Settings, worker: list[str] = WORKER) -> FastAPI:
    logging.basicConfig(level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO))
    restorer = Restorer(settings, worker)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        try:
            restorer.open()
            yield
        finally:
            restorer.close()

    app = FastAPI(title="Damascene Art Mosaic Restoration", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    # A photo and a mask of the largest size each, and room for the form around them.
    largest_request = 2 * settings.MOSAIC_MAX_IMAGE_BYTES + 100_000

    # Before the body is read, so a refused caller cannot fill the disk with an upload.
    @app.middleware("http")
    async def guard(request: Request, call_next):
        given, expected = request.headers.get("x-api-key", ""), settings.MOSAIC_SERVICE_API_KEY
        if not _is_local(request):
            response = JSONResponse({"code": "error", "detail": "not_local"}, 403)
        elif request.url.path != "/health" and not secrets.compare_digest(given.encode(), expected.encode()):
            response = JSONResponse({"code": "error", "detail": "invalid_key"}, 401)
        elif int(request.headers.get("content-length", 0)) > largest_request:
            response = JSONResponse({"code": "image_unsuitable", "detail": "too_large"}, 422)
        else:
            response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.get("/health")
    def health():
        if not restorer.healthy():
            return JSONResponse({"status": "engine_mismatch"}, 503)
        return {"status": "ok", **restorer.identity(), "busy": restorer.busy}

    @app.exception_handler(Refused)
    def refused(_: Request, error: Refused):
        return JSONResponse({"code": error.code, "detail": error.detail}, 422)

    @app.exception_handler(RequestValidationError)
    def invalid_request(_: Request, __: RequestValidationError):
        return JSONResponse({"code": "error", "detail": "invalid_request"}, 422)

    @app.exception_handler(Busy)
    def is_busy(_: Request, __: Busy):
        return JSONResponse({"code": "busy"}, 409)

    @app.post("/restorations", status_code=202)
    def submit(image: UploadFile = File(...), mask: UploadFile = File(...), corners: str | None = Form(None)):
        if not restorer.healthy():
            raise Refused("error", "engine_mismatch")
        if restorer.busy:
            raise Busy
        photo, damage = image.file.read(), mask.file.read()
        size = check_photo(photo, settings)
        check_mask(damage, size, settings)
        return {"id": restorer.start(photo, damage, read_corners(corners, size)), "status": "running"}

    @app.get("/restorations/{restoration}")
    def status(restoration: str):
        return restorer.status(restoration) or JSONResponse({"code": "unknown"}, 404)

    @app.get("/restorations/{restoration}/image")
    def restored(restoration: str):
        picture = restorer.picture(restoration)
        if picture:
            return Response(picture, media_type="image/png")
        known = restorer.status(restoration)
        return JSONResponse(known or {"code": "unknown"}, 409 if known else 404)

    @app.delete("/restorations/{restoration}", status_code=204)
    def forget(restoration: str):
        restorer.forget(restoration)

    return app


app = create_app(Settings())
