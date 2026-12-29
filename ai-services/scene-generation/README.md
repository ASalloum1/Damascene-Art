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

Or run `ai-services/start-ai-services.sh` (Linux) or `py -3.12 ai-services/serve_all.py` (Windows); `serve_all.py` spawns this service automatically.

## Verify

```bash
curl http://127.0.0.1:18003/health
# {"status":"ok","model":"gemini-3.1-flash-lite-image","place_model":"gemini-nano-banana-3"}
```

Through the gateway (port 8100) the same endpoint lives at `/scene/health`.

## Model and thinking level

The default `GEMINI_MODEL` is `gemini-3.1-flash-lite-image`: after the live round the owner chose it over Nano Banana 2.1 because it kept the product's mother-of-pearl colour and pattern better, faster and at about half the price per 1K image (ADR 0026). It draws the photo edits and the marketing scenes, both at thinking level `minimal` since 2026-12-09 (about 5 to 6 s per image instead of 14 to 18 s at `high`), because each generation still holds its request open until the image returns; set `high` per path to go back. `gemini-nano-banana-2.1` remains a documented alternative.

A product in the customer's place, and a product as a customer wishes it, have a model of their own, `GEMINI_PLACE_MODEL`, default `gemini-nano-banana-3` at `medium`: Flash Lite got the size, the spot or the room wrong in six pictures of seven, and this one was right in all five of its trial, in 21 to 34 s and for about 0.06 USD each (ADR 0026, [the trials](../../docs/academic/room-picture/README.md)). Image generation needs a billed Google project: on the free tier Google answers `429 RESOURCE_EXHAUSTED`, which the service returns as a generic `502`.

The thinking level is set per path from `.env` and passed to the SDK as `GenerateContentConfig(thinking_config=ThinkingConfig(thinking_level=...))` (google-genai 1.56 or later):

| Setting | Path | Default |
|---|---|---|
| `GEMINI_THINKING_LEVEL` | `/customer-edit` without `place` | `minimal` |
| `GEMINI_PLACE_THINKING_LEVEL` | `/customer-edit` with `place`, `/product-wish` | `medium` |
| `GEMINI_MARKETING_THINKING_LEVEL` | `/marketing` | `minimal` |

Accepted values are `off`, `minimal`, `low`, `medium` and `high`; `off` sends no thinking configuration, for a model that does not accept one. The service refuses to start with any other value, or with a level that its model rejects (Google answers those calls with `400 INVALID_ARGUMENT`): `gemini-3.1-flash-lite-image` and `gemini-3.1-flash-image` accept only `minimal` and `high`, and `gemini-nano-banana-2.1` and `gemini-nano-banana-3` accept `minimal`, `medium` and `high`. Other model names are not checked. An `.env` that sets Flash Lite with `medium` stops at startup with a message naming the setting.

The Gemini transport timeout is `GEMINI_TIMEOUT_SECONDS` (default 170 seconds). Laravel sends `X-Scene-Deadline` on customer requests, a Unix timestamp based on `SCENE_SERVICE_TIMEOUT` (default 180 seconds). Just before asking Gemini, the worker shortens the timeout to fit the time left, reserving five seconds to encode and return the picture. With no time left it skips the call. A timeout or a lost reply can still cost the shop money. Laravel releases the customer's reservation and logs "possibly billed" when the outcome is uncertain. The call runs in a worker thread so `/health` stays responsive.

Every response carries the image's real type in `image_mime` (`image/jpeg`, `image/png` or `image/webp`), read from the bytes, because the model can label JPEG output as PNG. Interim "thought" images are skipped. A customer edit larger than `CUSTOMER_EDIT_MAX_OUTPUT_BYTES` (default 2,000,000 bytes) is re-encoded as JPEG, and downscaled if needed, so it fits the 2 MB output cap (see ADR 0026). The custom-order form it is handed to accepts up to 10 MB.

## A product in the customer's place

`POST /customer-edit` works in two ways:

| Fields | What it does |
|---|---|
| `image`, `prompt` | Changes the photo `image` as `prompt` says. |
| `image` (the product), `place` (a photo of the customer's home), optional `prompt`, optional `product_name` | Puts the product into the place and leaves the room as it is (`build_place_prompt`). `prompt` only chooses the spot; without one the model takes the most natural spot. `product_name` says which thing in the product photo is meant, because a catalogue photo can show other things too. |

`app/photo.py` turns the place photo upright, makes it at most 2048 px long and drops what the phone wrote into it (position, time, phone). The answer is asked for in the nearest format that every image model of Gemini lists, so a picture of an upright photo is upright. The photo stays in memory: it is not saved and not logged. A file that is no readable photo is `422` with the detail `unreadable place photo`, before any model call.

## A product as a customer wishes it

`POST /product-wish` shows one product of the shop as if the workshop had already made it with a change: a name in shell or by laser, another colour, another wood.

| Field | What it is |
|---|---|
| `image` | The product's own photo. It is sent at most 1400 px long, and the answer has its format. |
| `prompt` | The wish in the customer's own words, spoken Arabic or English, at most 1000 characters. It may be empty when there is a `text`. |
| `text` | The words to read on the product, at most 60 characters, written letter for letter. |
| `hand` | `naskh`, `ruqaa` or `kufi`; empty when the customer chose none. |
| `craft` | `shell` or `laser`; empty when the customer chose none. |

The prompt (`PRODUCT_WISH_TEMPLATE`) is word for word the one of the trial, 7 of 7 texts right and 7 of 8 wishes done, for about 0.05 USD and half a minute each ([the trial](../../docs/academic/product-wish/README.md)). A change in it is a new trial, and a trial is paid. Not tried: the Naskh and Ruqaa choices as such, and a name without any sentence around it, for which the service writes "Please write … on it".

## Themes

`GET /themes` lists 7 marketing themes (`app/themes.py`). Each prompt tells the model to cut the product out of whatever background the source photo has: a plain studio backdrop (including solid black), a chroma-key screen, or a cluttered room. No theme assumes a chroma-key source.

## Tests

The tests use a fake Gemini client and make no network calls; CI runs them in the "AI services" job.

```bash
uv pip install --python .venv/bin/python -r requirements.txt -r requirements-test.txt
.venv/bin/python -m pytest -q tests
```

## Live model comparison (billed)

`scripts/live_compare.py` runs one live round of the #119 comparison: for each photo and model it generates one marketing scene through the service's own code, then writes the before and after images and `results.json` (model, thinking level, theme, latency, output type and size, tokens) to a new folder outside any git checkout. It counts the planned calls first and refuses to start when they exceed `--max-generations` (default 4, or `LIVE_MAX_GENERATIONS`), so two photos on the two models use exactly the default budget.

```bash
.venv/bin/python -m scripts.live_compare \
  --photo /path/to/photo-1.jpg --photo /path/to/photo-2.jpg \
  --theme old_damascus_wall --output ~/scene-evidence/round-1
```

`--model NAME:LEVEL` (repeatable) picks the models and a per-model thinking level, for example `--model gemini-3.1-flash-lite-image:off` if that model rejects thinking. Never point `--photo` or `--output` inside the repository.

## Endpoints

| Method | Path           | Auth (X-API-Key) | Purpose                                |
|--------|----------------|------------------|----------------------------------------|
| GET    | /health        | no               | Liveness + the two active models       |
| GET    | /themes        | yes              | List the 7 curated marketing themes    |
| POST   | /customer-edit | yes              | Customer free-text scene editing, or a shop product in the customer's own photo |
| POST   | /product-wish  | yes              | A shop product as a customer wishes it, with a name on it or another change |
| POST   | /marketing     | yes              | Manager / admin themed marketing scene |

Laravel proxies `/themes` as `GET /api/customers/scene/themes`, and `/customer-edit` and `/product-wish` both as `POST /api/customers/scene/customer-edit`, with `SCENE_SERVICE_URL` and `SCENE_SERVICE_API_KEY` in `backend/.env`. See the "Scene generation" section of `docs/api.md`. Staff marketing scenes reach `/marketing` through `POST /api/staff/scene/marketing` and the branch request route `POST /api/store-manager/product-requests/{id}/scene`.

Invalid input returns `422`. Model failures return `502` with one fixed detail. Logs identify the exception class and status without provider text. The SDK makes one attempt.

| Detail | Meaning |
| --- | --- |
| `generation unavailable` | Access, credit, billing or capacity refusal. Laravel returns `scene.down` on all generation routes. |
| `upstream model refused the request` | Other HTTP errors, a blocked prompt without candidates or a call known never to have reached Google. |
| `upstream model error` | All other failures, including a lost reply, an unusable image and a safety stop after processing. |

[Google's billing rules](https://ai.google.dev/gemini-api/docs/billing#am-i-charged-for-failed-requests) distinguish HTTP errors and blocked prompts from a safety stop that can cost input tokens. See also [Google's error guide](https://ai.google.dev/gemini-api/docs/troubleshooting). In all three cases Laravel releases the customer's place. Only a picture saved for immediate use or later recovery counts. Staff still count attempts.
