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
.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 18003
```

Or run `start-ai-services.bat` from the repo root; the gateway in `serve_all.py` spawns this service automatically.

## Verify

```bash
curl http://127.0.0.1:18003/health
# {"status":"ok","model":"gemini-2.5-flash-image"}
```

Through the gateway (port 8000) the same endpoint lives at `/scene/health`.

## Endpoints

| Method | Path           | Auth (X-API-Key) | Purpose                                |
|--------|----------------|------------------|----------------------------------------|
| GET    | /health        | no               | Liveness + active model                |
| GET    | /themes        | yes              | List the 7 curated marketing themes    |
| POST   | /customer-edit | yes              | Customer free-text scene editing       |
| POST   | /marketing     | yes              | Manager / admin themed marketing scene |

See `docs/scene-generation-backend.md` and `docs/scene-generation-integration.md` for full design and Laravel integration notes.
