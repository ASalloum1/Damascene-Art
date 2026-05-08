"""
Single-port launcher for the chatbot, visual-search, and scene-generation services.

Each service runs as its own subprocess (with its own Python interpreter, since
they share the package name `app` and have different deps). A small FastAPI
reverse proxy binds port 8000 and forwards by path prefix:

    /chatbot/<path>        -> http://127.0.0.1:18001/<path>
    /visual-search/<path>  -> http://127.0.0.1:18002/<path>
    /scene/<path>          -> http://127.0.0.1:18003/<path>
    /                      -> service index
    /health                -> aggregated health

Run from anywhere:

    py -3.12 ai-services/serve_all.py

Stop with Ctrl+C — all subprocesses are terminated on shutdown.
"""
from __future__ import annotations

import asyncio
import os
import signal
import subprocess
import sys
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
import uvicorn
from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse

ROOT = Path(__file__).resolve().parent
CHATBOT_DIR = ROOT / "damascene-chatbot"
VS_DIR = ROOT / "visual-search"
VS_PYTHON = VS_DIR / ".venv" / "Scripts" / "python.exe"
SCENE_DIR = ROOT / "scene-generation"
SCENE_PYTHON = SCENE_DIR / ".venv" / "Scripts" / "python.exe"

PUBLIC_HOST = os.getenv("PUBLIC_HOST", "0.0.0.0")
PUBLIC_PORT = int(os.getenv("PUBLIC_PORT", "8000"))
CHATBOT_PORT = int(os.getenv("CHATBOT_PORT", "18001"))
VS_PORT = int(os.getenv("VS_PORT", "18002"))
SCENE_PORT = int(os.getenv("SCENE_PORT", "18003"))

CHATBOT_BASE = f"http://127.0.0.1:{CHATBOT_PORT}"
VS_BASE = f"http://127.0.0.1:{VS_PORT}"
SCENE_BASE = f"http://127.0.0.1:{SCENE_PORT}"

_procs: list[subprocess.Popen] = []


def _spawn_subservices() -> None:
    if not VS_PYTHON.exists():
        sys.exit(f"Visual-search venv python not found: {VS_PYTHON}")
    if not SCENE_PYTHON.exists():
        sys.exit(f"Scene-generation venv python not found: {SCENE_PYTHON}")

    chatbot_cmd = [
        sys.executable, "-m", "uvicorn", "app.main:app",
        "--host", "127.0.0.1", "--port", str(CHATBOT_PORT),
    ]
    vs_cmd = [
        str(VS_PYTHON), "-m", "uvicorn", "app.main:app",
        "--host", "127.0.0.1", "--port", str(VS_PORT),
    ]
    scene_cmd = [
        str(SCENE_PYTHON), "-m", "uvicorn", "app.main:app",
        "--host", "127.0.0.1", "--port", str(SCENE_PORT),
    ]

    creationflags = 0
    if os.name == "nt":
        # New process group so Ctrl+C in the parent doesn't double-deliver.
        creationflags = subprocess.CREATE_NEW_PROCESS_GROUP

    print(f"[serve_all] starting chatbot          -> {CHATBOT_BASE}")
    _procs.append(subprocess.Popen(
        chatbot_cmd, cwd=str(CHATBOT_DIR), creationflags=creationflags,
    ))

    print(f"[serve_all] starting visual-search    -> {VS_BASE}")
    _procs.append(subprocess.Popen(
        vs_cmd, cwd=str(VS_DIR), creationflags=creationflags,
    ))

    print(f"[serve_all] starting scene-generation -> {SCENE_BASE}")
    _procs.append(subprocess.Popen(
        scene_cmd, cwd=str(SCENE_DIR), creationflags=creationflags,
    ))


def _terminate_subservices() -> None:
    for p in _procs:
        if p.poll() is not None:
            continue
        try:
            if os.name == "nt":
                p.send_signal(signal.CTRL_BREAK_EVENT)
            else:
                p.terminate()
        except Exception:
            pass
    for p in _procs:
        try:
            p.wait(timeout=10)
        except subprocess.TimeoutExpired:
            p.kill()


@asynccontextmanager
async def lifespan(app: FastAPI):
    _spawn_subservices()
    timeout = httpx.Timeout(connect=10.0, read=300.0, write=300.0, pool=10.0)
    app.state.client = httpx.AsyncClient(timeout=timeout)
    try:
        yield
    finally:
        await app.state.client.aclose()
        _terminate_subservices()


app = FastAPI(
    title="Damascene AI Services Gateway",
    description="Reverse proxy that mounts chatbot, visual-search, and scene-generation on a single port.",
    version="1.0.0",
    lifespan=lifespan,
)


@app.get("/", tags=["meta"])
def index() -> dict:
    return {
        "service": "Damascene AI Services Gateway",
        "routes": {
            "chatbot":       f"/chatbot/*       -> {CHATBOT_BASE}",
            "visual-search": f"/visual-search/* -> {VS_BASE}",
            "scene":         f"/scene/*         -> {SCENE_BASE}",
        },
        "examples": {
            "chatbot_health":       "/chatbot/health",
            "chatbot_chat":         "POST /chatbot/chat",
            "visual_search_health": "/visual-search/health",
            "visual_search_search": "POST /visual-search/api/v1/search",
            "scene_health":         "/scene/health",
            "scene_themes":         "GET /scene/themes",
            "scene_customer_edit":  "POST /scene/customer-edit",
            "scene_marketing":      "POST /scene/marketing",
        },
    }


@app.get("/health", tags=["meta"])
async def aggregate_health(request: Request) -> JSONResponse:
    client: httpx.AsyncClient = request.app.state.client
    results: dict[str, dict] = {}
    for name, base in (
        ("chatbot", CHATBOT_BASE),
        ("visual-search", VS_BASE),
        ("scene", SCENE_BASE),
    ):
        try:
            r = await client.get(f"{base}/health", timeout=5.0)
            results[name] = {"status_code": r.status_code, "body": _safe_json(r)}
        except Exception as e:
            results[name] = {"status_code": 503, "error": str(e)}
    overall = "ok" if all(v.get("status_code") == 200 for v in results.values()) else "degraded"
    return JSONResponse({"status": overall, "services": results})


def _safe_json(r: httpx.Response):
    try:
        return r.json()
    except ValueError:
        return r.text[:500]


_HOP_BY_HOP = {
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "te", "trailers", "transfer-encoding", "upgrade", "host", "content-length",
}


async def _proxy(request: Request, base: str, path: str) -> Response:
    client: httpx.AsyncClient = request.app.state.client
    url = f"{base}/{path.lstrip('/')}"
    headers = {k: v for k, v in request.headers.items() if k.lower() not in _HOP_BY_HOP}
    body = await request.body()
    try:
        upstream = await client.request(
            request.method, url,
            params=request.query_params,
            headers=headers,
            content=body,
        )
    except httpx.ConnectError:
        return JSONResponse({"detail": f"Upstream unreachable: {base}"}, status_code=502)
    except httpx.ReadTimeout:
        return JSONResponse({"detail": f"Upstream timed out: {base}"}, status_code=504)

    out_headers = {k: v for k, v in upstream.headers.items() if k.lower() not in _HOP_BY_HOP}
    return Response(content=upstream.content, status_code=upstream.status_code, headers=out_headers)


@app.api_route("/chatbot/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
async def proxy_chatbot(path: str, request: Request) -> Response:
    return await _proxy(request, CHATBOT_BASE, path)


@app.api_route("/visual-search/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
async def proxy_visual_search(path: str, request: Request) -> Response:
    return await _proxy(request, VS_BASE, path)


@app.api_route("/scene/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
async def proxy_scene(path: str, request: Request) -> Response:
    return await _proxy(request, SCENE_BASE, path)


if __name__ == "__main__":
    uvicorn.run(
        "serve_all:app",
        host=PUBLIC_HOST,
        port=PUBLIC_PORT,
        reload=False,
    )
