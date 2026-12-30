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
| AI services | Python 3.12 + FastAPI: [RAG chatbot](ai-services/damascene-chatbot/README.md) (multilingual E5 and ChromaDB for retrieval, Google Gemini `gemini-helium` by default for answers and agents via the OpenAI Python client), visual search (PyTorch, FAISS), scene generation (Google Gemini), mosaic restoration (NumPy, OpenCV, PyTorch, no pre-trained model or paid service) |

## Repository layout

| Path | What it holds |
| --- | --- |
| `backend/` | Laravel API: app code, migrations, seeders, tests ([backend/README.md](backend/README.md)) |
| `frontend/customer-guest/` | Customer and guest storefront |
| `frontend/Admin-panel/` | Admin panel |
| `frontend/store-manager-dashboard/` | Store-manager dashboard |
| `frontend/dev-all.mjs`, `frontend/dev-gateway.mjs` | Run all three frontends behind one local port |
| `package.json`, `tools/dev/` | `npm run dev`, `stop`, `doctor` and `secrets:sync` for the whole application; `tools/dev/php-server.mjs` is the one place that starts `php artisan serve` |
| `ai-services/damascene-chatbot/` | RAG chatbot service |
| `ai-services/visual-search/` | Image similarity search service |
| `ai-services/scene-generation/` | Marketing scene generation service |
| `ai-services/mosaic-restore/` | Service that restores the missing part of a photographed mosaic box |
| `ai-services/serve_all.py` | Starts the AI services, and one gateway port in front of the chatbot, visual search and scene generation |
| `docs/` | Requirements, brand identity, the API reference ([docs/api.md](docs/api.md)), agent workflows, approved design references, audits and QA evidence |
| `decisions/` | Architecture decision records |
| `.github/` | Issue and PR templates, CI workflow |

## Getting started

### The whole application with one command

Requirements: PHP 8.4+ and Composer, Node.js 22 and npm, and Python 3.12 for the AI services.

Install once (`npm run doctor` prints any command still missing, including each AI service's virtual environment):

```bash
(cd backend && composer install && cp .env.example .env && php artisan key:generate)
npm ci --prefix frontend/customer-guest
npm ci --prefix frontend/Admin-panel
npm ci --prefix frontend/store-manager-dashboard
npm run secrets:sync
git config core.hooksPath tools/git-hooks   # the commit and push checks below
```

Then, from the repository root:

```bash
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Checks first and starts nothing on a problem: fixed ports free (a busy port is named with the process holding it), keys present and not template placeholders, shared key pairs matching, each AI service's `.venv` and packages, PHP upload limits (`backend/php/uploads.ini` against the app's upload rules), where emails go (and with Gmail on, that its settings are there), whether Google sign-in is set up, and `.env` lines that override a model or limit default from the service's code. Then it creates, migrates and seeds the SQLite database when missing (an existing one is only migrated, never seeded again), deletes customers' private pictures that a crash left behind ([Restorations](backend/README.md#restorations)), starts every part in this terminal, and prints a health table. Ctrl+C stops everything. Mosaic restoration is the one optional part: when its key or `.venv` is missing or does not match, the launcher says so, leaves it out and starts the rest. |
| `npm run dev -- --no-ai` | The same without the AI services. |
| `npm run dev -- --ports` | Each frontend on its own port (5173, 5174, 5175) instead of the gateway. |
| `npm run stop` | Stops what `npm run dev` started, from another terminal or after its terminal closed. |
| `npm run doctor` | The same checks plus the database and indexes, and while `npm run dev` runs, the health table. It starts nothing and exits non-zero on any problem, warnings included. |
| `npm run secrets:sync` | Copies the shared keys, the search engine's key, the Jev key, the Gmail credentials and the Google sign-in keys into each `.env` (see below). |
| `npm run search:install` | Installs the optional product search engine outside the repository and makes its key (see below). |
| `npm run test:search` | Runs the product search tests against the installed engine, on a free port with a temporary index. |
| `npm run live:ai` | The live AI round before a release: the same stack on an isolated copy of the owner-photo dataset (outside the repository), the customer app's `tests-live/` against the real AI services, and a report in the round folder. It spends paid scene generations, so ask the owner first. `-- --serve` keeps the stack up for tests run by hand instead, and reports them when you stop it ([ADR 0030](decisions/0030-live-ai-round-isolated-dataset.md)). |

The parts and their fixed ports: Laravel on 8000, the queue worker, Reverb on 8080, the gateway on 5173 (customer site at `/`, admin panel at `/admin/`, store-manager dashboard at `/store/`), the chatbot on 18001, visual search on 18002, scene generation on 18003 and mosaic restoration on 18004. Each output line starts with its part's name, and each part also writes `.dev/logs/<part>.log`. When Laravel, the queue worker, Reverb or a frontend stops, everything stops and the launcher names the part. When an AI service stops, the rest keeps running and the health table shows it down with its fix. The launcher does not build the chatbot and visual-search indexes; `npm run doctor` prints the exact command when one is missing or older than its source.

**Secrets.** Each part reads its own `.env`; the launcher never passes secrets to a part. The keys shared between Laravel and an AI service live once in `~/.config/damascene-art/ai-secrets.env` (another file through `DAMASCENE_SECRETS_FILE`): `CHATBOT_API_KEY`, `SCENE_SERVICE_API_KEY`, `VISUAL_SEARCH_API_KEY` and `MOSAIC_SERVICE_API_KEY`. `npm run secrets:sync` writes each into `backend/.env` and into the service's `.env` (the chatbot's is named `API_KEY`), creating a missing service `.env` from its `.env.example`. It copies `TYPESAFE_API_KEY` (Jev, [ADR 0052](decisions/0052-laravel-calls-jev-for-review-emotions.md)) from `~/.config/damascene-art/jev.env` (`DAMASCENE_JEV_SECRETS_FILE`) into `backend/.env` only, and notes it by name when missing, since review analysis then stays off. It copies the Gmail credentials the same way from `gmail.env` in that folder (`DAMASCENE_GMAIL_SECRETS_FILE`); sending real emails stays off until `MAIL_MAILER=gmail` ([Emails](backend/README.md#emails)). The two Google sign-in keys come from `google.env` there (`DAMASCENE_GOOGLE_SECRETS_FILE`) and turn the button on ([Sign in with Google](backend/README.md#sign-in-with-google)). It also gives each frontend the `REVERB_APP_KEY` of `backend/.env` as `VITE_REVERB_APP_KEY`. It prints key and file names only. The Gemini key stays a manual step: set `LLM_API_KEY` in `ai-services/damascene-chatbot/.env` and `GEMINI_API_KEY` in `ai-services/scene-generation/.env`.

**Product search engine (optional).** The shop's search uses Meilisearch, a free program that runs on the laptop, and reads the database without it ([ADR 0062](decisions/0062-product-search-with-meilisearch.md)). To add it, run `npm run search:install`, then `npm run secrets:sync`, then restart `npm run dev`. The first command downloads the pinned version (356 MB, Linux x64) to `~/.local/share/damascene-art/meilisearch/`, checks it, and writes a random `MEILISEARCH_KEY` into the secrets file when that has none. `npm run dev` then starts the engine on port 7700, also with `--no-ai`, and fills its index. When it is not installed or stops, everything else keeps running.

### Each part on its own

The commands below still start one part at a time. Start the backend first, since the frontends call it.

#### Backend (Laravel)

Requirements: PHP 8.4+ (the locked Symfony 8 packages need it), Composer.

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
touch database/database.sqlite
php artisan migrate --seed
node ../tools/dev/serve-backend.mjs   # http://127.0.0.1:8000, serving storage/app/public at /storage, with the upload limits of php/uploads.ini
php artisan reverb:start              # http://127.0.0.1:8080 (optional second terminal for live messaging/notifications)
```

`composer dev` starts the server, queue worker, log viewer and the backend's own Vite together.

Run the tests (they use an in-memory SQLite database, no setup needed):

```bash
cd backend
php artisan test
```

See [backend/TESTING.md](backend/TESTING.md) for the test layers, [docs/api.md](docs/api.md) for the rules of each endpoint, and the [API reference page](backend/README.md#api-reference-page) for every route as the code has it.

#### Frontend (React + Vite)

Requirements: Node.js 22 and npm.

```bash
cd frontend
npm ci --prefix customer-guest
npm ci --prefix Admin-panel
npm ci --prefix store-manager-dashboard
cp customer-guest/.env.example customer-guest/.env   # repeat for the other apps that have one
npm run dev
```

`npm run dev` serves all three apps behind one gateway at `http://localhost:5173`: the customer site at `/`, the admin panel at `/admin/`, and the store-manager dashboard at `/store/`. Use `npm run dev:ports` to run each app on its own port instead, or `npm run dev:customer`, `npm run dev:admin`, `npm run dev:store` for a single app.

Browser apps use relative API paths through the same-origin gateway or Vite proxy. The Vite server's `BACKEND_ORIGIN` selects Laravel (default `http://127.0.0.1:8000`) and `REVERB_ORIGIN` selects Laravel Reverb for `/app` WebSockets (default `http://127.0.0.1:8080`; keep `VITE_REVERB_APP_KEY` matching `REVERB_APP_KEY`). See [backend/README.md](backend/README.md#realtime-laravel-reverb).

The admin panel opens only for an admin account: it shows its own login screen, and also accepts an admin session started from the customer site's login on the same origin. With the seeded database, log in as `admin@example.com` / `password123`.

The customer site, admin panel, and store-manager dashboard have end-to-end browser tests that start seeded backends themselves: run `npm run test:e2e` in `frontend/customer-guest`, `frontend/Admin-panel`, or `frontend/store-manager-dashboard`. See [frontend/customer-guest/README.md](frontend/customer-guest/README.md#end-to-end-tests); each panel's setup is documented in its app directory. CI runs all three suites.

#### AI services (Python)

Requirements: Python 3.12. Each service has its own virtual environment and `requirements.txt`, and its own README with setup steps and the API keys it needs:

- [ai-services/damascene-chatbot/README.md](ai-services/damascene-chatbot/README.md)
- [ai-services/scene-generation/README.md](ai-services/scene-generation/README.md)
- [ai-services/mosaic-restore/README.md](ai-services/mosaic-restore/README.md)
- `ai-services/visual-search/` (install from `requirements.txt`; tests live in `tests/`)

To run them together, without the rest of the application:

```bash
ai-services/start-ai-services.sh                  # Linux/macOS: gateway on 8100 + services
ai-services/start-ai-services.sh --services-only  # services only, on 18001-18004
```

On Windows, run `py -3.12 ai-services/serve_all.py`. Each service needs its own virtual environment in `<service>/.venv` with that service's `requirements.txt` (`bin/python` on Linux/macOS, `Scripts/python.exe` on Windows); the gateway process needs `ai-services/requirements.txt`. The gateway listens on port 8100 (`PUBLIC_PORT`) and routes `/chatbot/`, `/visual-search/`, and `/scene/` to the services on ports 18001, 18002, and 18003. Mosaic restoration on 18004 has no route there, because its pictures are private; it runs on Linux and macOS only, and is left out when it has no `.venv`. Laravel calls the services directly through `CHATBOT_URL`, `VISUAL_SEARCH_SERVICE_URL`, `SCENE_SERVICE_URL`, and `MOSAIC_SERVICE_URL`, so the gateway is optional locally and does not clash with Laravel on port 8000.

## Branching and contributing

- `main`: production only. No direct pushes.
- `sandbox`: integration branch where features are merged.
- Create a task branch from `sandbox` for every change and open the pull request against `sandbox`.
- Release pull requests go from `sandbox` to `main`.
- CI runs on every pull request to `sandbox` and `main`: lint, unit tests and build for the three frontends, the Laravel test suite, the AI services' tests, and each app's end-to-end tests.
- Each end-to-end suite runs in parts on several machines, shared out by the time every test file takes ([`frontend/e2e-parts.mjs`](frontend/e2e-parts.mjs)). A new test file joins a part by itself. The required checks `E2E (<app>)` are green when every part succeeded and together they ran every test once. When the parts become uneven, refresh the times with the command in [`frontend/e2e-parts-check.mjs`](frontend/e2e-parts-check.mjs).
- The pre-commit hook in `tools/git-hooks` runs CI's quick checks on the files a commit stages: ESLint for each frontend, Pint for the backend, a compile check for Python, and the dev-tools tests when `tools/dev/`, the PHP limits or a stack's scripts change. Enable it once per clone with `git config core.hooksPath tools/git-hooks`; `npm run doctor` warns until then.
- The same [Git hooks setting](https://git-scm.com/docs/githooks#_description) enables the [live E2E pre-push check](#before-pushing-a-frontend-change).
- Every feature needs its documentation updated alongside the code.

See [TEAM-AGREEMENT.md](TEAM-AGREEMENT.md) for team rules, [AGENTS.md](AGENTS.md) for the rules AI coding agents follow in this repository, and [CODING_STANDARDS.md](CODING_STANDARDS.md) for what code review checks.

### Before pushing a frontend change

Fetch `origin/sandbox`. For each app whose `src/` changed since the merge base, include a
`live-model` test with an `agent.assert` about the changed screen. Show it failing and
then passing. Commit the changes, including the test, and run the matching commands
from the repository root on the laptop with the model login. Start with a clean tree.

The laptop runs the live test and the test files that cover the changed screens and
flows, including other apps' files when a shared flow changed. The full suites run once,
on GitHub, as the pull request's required checks. Name the files after `--`:

```sh
npm --prefix frontend/customer-guest run test:e2e:final -- tests/<live>.e2e.ts tests/<changed>.e2e.ts
npm --prefix frontend/Admin-panel run test:e2e:final -- tests/<live>.e2e.ts tests/<changed>.e2e.ts
npm --prefix frontend/store-manager-dashboard run test:e2e -- tests/<changed>.e2e.ts --exclude-tag live-model --strict-cache --retries 0
npm --prefix frontend/store-manager-dashboard run test:e2e:final
node tools/dev/live-model-gate.mjs
```

Customer and Admin take all their files in one command, because each run replaces the
report that the gate reads. For the manager, repeat the third command for each changed
file, so that every file gets a fresh stack; its live tests [run separately](frontend/store-manager-dashboard/README.md#laptop-live-tests).
`tests/internal-messages.e2e.ts` takes two commands, one with `--grep-invert 'revoked and logged-out'`
and one with `--grep 'revoked and logged-out'`, because that test signs the saved sessions out.
The last command checks HEAD and prints the evidence table to paste into the PR.
When a required check fails on GitHub, reproduce that test file on the laptop and fix it.
The pre-push hook checks each outgoing branch tip, including when it differs from HEAD.
Run final checks again after any commit or rebase. Branches without app source changes
need no reports.

Only with the owner's explicit approval for that destination branch, set
`LIVE_MODEL_EXCEPTION='branch-name:approved reason'` for the single push. Copy
the printed explanation into the PR. Approval and screen coverage are checked in
review. See [ADR 0027](decisions/0027-live-model-e2e-evidence.md).

## History

This repository merges two earlier repositories with their full git history:

- `ASalloum1/Damascene-Art-old`: frontend, AI services, docs (imported from its `develop` branch).
- `ASalloum1/Damascene-junior-backend`: the Laravel backend (imported from its `main` branch, with the app moved from `backend/damascene-art-junior/` to `backend/` and `api.md` moved to `docs/api.md`).

The reasoning is recorded in [decisions/0001-monorepo.md](decisions/0001-monorepo.md).

## Rights

The Damascene Art name and logo are the store's own, all rights reserved: see [the logo's files](frontend/shared/brand/README.md).

## Team

- **Project Lead:** Ahmed Salloum
