# Damascene Art — Scene Generation Service

FastAPI microservice wrapping Gemini multimodal image generation for the customer scene-editing and store-manager marketing-scene flows.

This is the Python upstream service. Laravel proxies here. Do not call from the browser.

## Prerequisites

- Python 3.12
- A Google AI Studio API key (paid; image generation is not free)
- ngrok (only if exposing the gateway publicly during testing)

## Setup

Windows (PowerShell):

```powershell
cd ai-services\scene-generation
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
# edit .env — set GEMINI_API_KEY and SCENE_SERVICE_API_KEY
```

Linux / macOS:

```bash
cd ai-services/scene-generation
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# edit .env — set GEMINI_API_KEY and SCENE_SERVICE_API_KEY
```

## Run locally

```bash
# Windows
.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 18003
# Linux / macOS
.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 18003
```

Or run `start-ai-services.bat` from the repo root; the gateway in `serve_all.py` spawns this service automatically.

## Verify

```bash
curl http://127.0.0.1:18003/health
# {"status":"ok","model":"gemini-3.1-flash-lite-image"}
```

Through the gateway (port 8000) the same endpoint lives at `/scene/health`.

## Model

The default `GEMINI_MODEL` is `gemini-3.1-flash-lite-image` (Nano Banana 2 Lite), Google's replacement for the legacy `gemini-2.5-flash-image`. It returns 1024×1024 images (1K only), as JPEG even though the response labels them `image/png`; Laravel stores them by their real type. An edit takes about 4 seconds. For higher quality, set `GEMINI_MODEL=gemini-3.1-flash-image` in `.env` (slower and more expensive). Image generation needs a billed Google project: on the free tier Google answers `429 RESOURCE_EXHAUSTED`, which the service returns as `502`.

## Endpoints

| Method | Path           | Auth (X-API-Key) | Purpose                                |
|--------|----------------|------------------|----------------------------------------|
| GET    | /health        | no               | Liveness + active model                |
| GET    | /themes        | yes              | List the 7 curated marketing themes    |
| POST   | /customer-edit | yes              | Customer free-text scene editing       |
| POST   | /marketing     | yes              | Manager / admin themed marketing scene |

Laravel proxies `/themes` and `/customer-edit` as `GET /api/scene/themes` and `POST /api/scene/customer-edit`, with `SCENE_SERVICE_URL` and `SCENE_SERVICE_API_KEY` in `backend/.env`; see the "Scene generation" section of `docs/api.md`. `/marketing` is not proxied yet.
