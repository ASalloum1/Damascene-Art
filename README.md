# Damascene Art: E-commerce Platform

Damascene Art is a premium handcrafted brand selling Damascus-style wooden boxes inlaid with mother-of-pearl.
This repository holds the whole platform: the Laravel API, the three React frontends, the Python AI services, and the project documentation. It started as an academic junior project and is meant to grow into a production e-commerce platform for the brand.

## Goals

- **Academic:** deliver a complete junior project with solid requirements, architecture, and documentation.
- **Business:** evolve into a production e-commerce platform for the brand.

## Tech stack

| Part | Stack |
| --- | --- |
| Backend | Laravel 13 (PHP 8.4+), Sanctum token auth, SQLite by default |
| Frontend | Three React + Vite apps (customer site, admin panel, store-manager dashboard) |
| AI services | Python 3.12 + FastAPI: RAG chatbot (ChromaDB, OpenAI), visual search (PyTorch, FAISS), scene generation (Google Gemini) |

## Repository layout

| Path | What it holds |
| --- | --- |
| `backend/` | Laravel API: app code, migrations, seeders, tests ([backend/README.md](backend/README.md)) |
| `frontend/customer-guest/` | Customer and guest storefront |
| `frontend/Admin-panel/` | Admin panel |
| `frontend/store-manager-dashboard/` | Store-manager dashboard |
| `frontend/dev-all.mjs`, `frontend/dev-gateway.mjs` | Run all three frontends behind one local port |
| `ai-services/damascene-chatbot/` | RAG chatbot service |
| `ai-services/visual-search/` | Image similarity search service |
| `ai-services/scene-generation/` | Marketing scene generation service |
| `ai-services/serve_all.py` | Starts the three AI services behind one gateway port |
| `docs/` | Requirements, brand identity, the API reference ([docs/api.md](docs/api.md)), agent workflows, approved design references, audits and QA evidence |
| `decisions/` | Architecture decision records |
| `.github/` | Issue and PR templates, CI workflow |

## Getting started

Each part runs on its own. Start the backend first, since the frontends call it.

### Backend (Laravel)

Requirements: PHP 8.4+ (the locked Symfony 8 packages need it), Composer.

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
touch database/database.sqlite
php artisan migrate --seed
php artisan storage:link     # serves storage/app/public at /storage
php artisan serve            # http://127.0.0.1:8000
php artisan reverb:start     # http://127.0.0.1:8080 (optional second terminal for live messaging/notifications)
```

Run the tests (they use an in-memory SQLite database, no setup needed):

```bash
cd backend
php artisan test
```

See [backend/TESTING.md](backend/TESTING.md) for the test layers and [docs/api.md](docs/api.md) for every endpoint.

### Frontend (React + Vite)

Requirements: Node.js 22 and npm.

```bash
cd frontend
npm ci --prefix customer-guest
npm ci --prefix Admin-panel
npm ci --prefix store-manager-dashboard
cp customer-guest/.env.example customer-guest/.env   # repeat for the other apps that have one
npm run dev
```

`npm run dev` serves all three apps behind one gateway at `http://127.0.0.1:5173`: the customer site at `/`, the admin panel at `/admin/`, and the store-manager dashboard at `/store/`. Use `npm run dev:ports` to run each app on its own port instead, or `npm run dev:customer`, `npm run dev:admin`, `npm run dev:store` for a single app.

Browser apps use relative API paths through the same-origin gateway or Vite proxy. The Vite server's `BACKEND_ORIGIN` selects Laravel (default `http://127.0.0.1:8000`) and `REVERB_ORIGIN` selects Laravel Reverb for `/app` WebSockets (default `http://127.0.0.1:8080`; keep `VITE_REVERB_APP_KEY` matching `REVERB_APP_KEY`). See [backend/README.md](backend/README.md#realtime-laravel-reverb).

The admin panel opens only for an admin account: it shows its own login screen, and also accepts an admin session started from the customer site's login on the same origin. With the seeded database, log in as `admin@example.com` / `password123`.

The customer site, admin panel, and store-manager dashboard have end-to-end browser tests that start seeded backends themselves: run `npm run test:e2e` in `frontend/customer-guest`, `frontend/Admin-panel`, or `frontend/store-manager-dashboard`. See [frontend/customer-guest/README.md](frontend/customer-guest/README.md#end-to-end-tests); each panel's setup is documented in its app directory. CI runs all three suites.

### AI services (Python)

Requirements: Python 3.12. Each service has its own virtual environment and `requirements.txt`, and its own README with setup steps and the API keys it needs:

- [ai-services/damascene-chatbot/README.md](ai-services/damascene-chatbot/README.md)
- [ai-services/scene-generation/README.md](ai-services/scene-generation/README.md)
- `ai-services/visual-search/` (install from `requirements.txt`; tests live in `tests/` and `scripts/`)

To run all three behind one gateway:

```bash
ai-services/start-ai-services.sh                  # Linux/macOS: gateway on 8100 + services
ai-services/start-ai-services.sh --services-only  # services only, on 18001-18003
```

On Windows, run `py -3.12 ai-services/serve_all.py` (or `start-ai-services.bat`). Each service needs its own virtual environment in `<service>/.venv` with that service's `requirements.txt` (`bin/python` on Linux/macOS, `Scripts/python.exe` on Windows); the gateway process needs `ai-services/requirements.txt`. The gateway listens on port 8100 (`PUBLIC_PORT`) and routes `/chatbot/`, `/visual-search/`, and `/scene/` to the services on ports 18001, 18002, and 18003. Laravel calls the services directly through `CHATBOT_URL`, `VISUAL_SEARCH_SERVICE_URL`, and `SCENE_SERVICE_URL`, so the gateway is optional locally and does not clash with `php artisan serve` on port 8000.

## Branching and contributing

- `main`: production only. No direct pushes.
- `sandbox`: integration branch where features are merged.
- Create a task branch from `sandbox` for every change and open the pull request against `sandbox`.
- Release pull requests go from `sandbox` to `main`.
- CI runs on every pull request to `sandbox` and `main`: lint and build for the three frontends, the Laravel test suite, a Python syntax check for the AI services, and the customer site's end-to-end tests (a separate `E2E (customer-guest)` job).
- Every feature needs its documentation updated alongside the code.

See [TEAM-AGREEMENT.md](TEAM-AGREEMENT.md) for team rules and [AGENTS.md](AGENTS.md) for the rules AI coding agents follow in this repository.

## History

This repository merges two earlier repositories with their full git history:

- `ASalloum1/Damascene-Art-old`: frontend, AI services, docs (imported from its `develop` branch).
- `ASalloum1/Damascene-junior-backend`: the Laravel backend (imported from its `main` branch, with the app moved from `backend/damascene-art-junior/` to `backend/` and `api.md` moved to `docs/api.md`).

The reasoning is recorded in [decisions/0001-monorepo.md](decisions/0001-monorepo.md).

## Team

- **Project Lead:** Ahmed Salloum
