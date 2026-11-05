# Project instructions

Rules for AI coding agents working in this repository.

## Monorepo layout

| Path | What it holds |
| --- | --- |
| `backend/` | Laravel 13 API (PHP 8.4+), Sanctum auth, SQLite by default. Routes per actor in `routes/Admin.php`, `routes/Customers.php`, `routes/StoreManager.php`. |
| `frontend/customer-guest/` | Customer storefront (React + Vite) |
| `frontend/Admin-panel/` | Admin panel (React + Vite) |
| `frontend/store-manager-dashboard/` | Store-manager dashboard (React + Vite) |
| `ai-services/` | Python 3.12 FastAPI services: `damascene-chatbot/`, `visual-search/`, `scene-generation/`, plus the `serve_all.py` gateway |
| `docs/` | Requirements, architecture, academic report, API reference (`docs/api.md`) |
| `decisions/` | Architecture decision records |
| `.github/workflows/ci.yml` | CI for pull requests to `sandbox` and `main` |

Each frontend app has its own `package.json` and `package-lock.json`; there are no npm workspaces. The UI is Arabic-first.

## Running each part

Full setup steps live in `README.md` and `backend/README.md`. The short version:

```bash
# Backend: http://127.0.0.1:8000
cd backend && composer install && cp .env.example .env && php artisan key:generate
touch database/database.sqlite && php artisan migrate --seed && php artisan serve

# Frontend: all three apps behind http://127.0.0.1:5173 (/, /admin/, /store/)
cd frontend && npm ci --prefix customer-guest && npm ci --prefix Admin-panel && npm ci --prefix store-manager-dashboard
npm run dev

# AI services on my laptop: gateway on port 8000 (expects Windows-style .venv/Scripts/python.exe per service)
py -3.12 ai-services/serve_all.py
```

Start the AI gateway with `serve_all.py` on my laptop; in cloud sessions it cannot start (it hardcodes the Windows `.venv/Scripts/python.exe`), so install the service's `requirements.txt` and run it from its folder with `python3.12 -m uvicorn app.main:app --host 127.0.0.1 --port <port>` (chatbot 18001, visual-search 18002, scene-generation 18003).

The AI gateway and `php artisan serve` both default to port 8000. Move one of them when running both.

## Checks

Run the checks that CI runs for the parts you change:

```bash
cd frontend/<app> && npm run lint && npm run build      # customer-guest, Admin-panel, store-manager-dashboard
cd backend && php artisan test                          # in-memory SQLite, see phpunit.xml
python -m compileall -q ai-services                     # syntax check
cd frontend/customer-guest && npm run test:e2e          # TesterArmy e2e; needs `composer install` in backend/
cd frontend/store-manager-dashboard && npm run test:e2e # same setup; also needs `npm ci` in customer-guest (its login page signs the manager in); CI job "E2E (store-manager-dashboard)", not required
cd frontend/Admin-panel && npm run test:e2e             # same setup for the admin panel; CI job "E2E (Admin-panel)", not required
```

Each app's e2e config starts the whole stack itself (`scripts/e2e-stack.js` in the app: a fresh seeded SQLite database, `backend/database/e2e.sqlite` for the customer site, `e2e-admin.sqlite` for the admin panel and `e2e-store.sqlite` for the store-manager dashboard, then `php artisan serve` and Vite on free ports), so start nothing by hand; see `frontend/customer-guest/README.md`. In cloud sessions the proxy blocks `cdn.playwright.dev`, so the engine cannot download its pinned Chromium; point `PLAYWRIGHT_BROWSERS_PATH` at a scratch folder whose `chromium-<rev>` and `chromium_headless_shell-<rev>` entries (the revision in `node_modules/playwright-core/browsers.json`) link to the preinstalled builds in `/opt/pw-browsers`. CI downloads the exact build.

## Git

- Before editing, inspect status and branch. Make task changes on a task branch, never on `main` or `sandbox`.
- `main` is production only. `sandbox` is the integration branch.
- Create task branches from `sandbox` and target their PRs at `sandbox`. Release PRs go from `sandbox` to `main`. Ask if a required branch is absent.
- Commit, push, or create PRs only when requested. Keep commits atomic.
- Use `gh` for GitHub operations on my laptop; in cloud sessions use the GitHub MCP tools (`gh` is limited to search there).

## Permissions and reporting

- Preserve unrelated changes. Require explicit permission before deleting files/directories, destructive Git/DB operations, or any action risking data loss, including removing environments, containers, or volumes.
- Authorization for a specific destructive action covers only that action; ask if scope or risk is unclear.
- Be concise and direct in progress updates and final summaries; retain important caveats.

## Code

- Inspect relevant code and conventions before editing.
- Follow the specified or established stack; require approval before framework or styling-stack migrations. Prefer Tailwind CSS when no styling stack is specified or established.
- Use theme tokens instead of hardcoded hex values in Tailwind classes. Honor an explicit user-selected theme; otherwise follow `prefers-color-scheme`. Use inline styles only for dynamic values.
- Reuse the project's icon library or an established library instead of hand-written SVG icons.
- In Arabic-first apps, use logical properties (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`).
- Follow the project's logging conventions; include function names and relevant safe identifiers in error logs, excluding credentials and sensitive payloads.

## Content and copy

Applies only to customer-facing UI, marketing, and emails:

- Use commas, colons, or parentheses instead of em dashes.
- Render headings semantically and format Markdown content for display rather than showing its raw syntax.

## QA

- Verify every new user-facing feature or changed end-to-end flow by reusing, updating, or adding tests in the project's existing E2E framework and running them. Run relevant checks for other changes.
- When project work needs E2E coverage and no E2E framework exists, setting up TesterArmy e2e is authorized. Preserve existing suites; ask before replacing a framework.
- Run e2e steps that need a live model (`agent.assert`, `agent.waitFor`, `agent.extract`, new or stale `agent.act` steps) on my laptop, where the ChatGPT Plus login lives; in cloud sessions run tests that need no model and replay recorded `agent.act` steps from `.e2e/cache/`, then report the live-model steps as unverified.
- Preserve replay cache between runs. Fix task-caused failures without weakening required assertions, then rerun affected checks. Include dependent flows when shared behavior changes.
- Verification is complete when affected checks pass. If blocked, report the failing or unrun checks, evidence, relationship to the change, and blocker; distinguish incomplete verification from a passing result.
- Keep secrets outside committed files; use test environments for mutating flows. Commit `.env.example` files, never `.env`.
- Report executed checks, outcomes, blockers, and AI/cache usage when the tools expose it.
- When configuring CI for TesterArmy e2e, run feature-scoped `e2e explore` after successful checks and preview readiness, with an explicit timeout and supported exploration limits. Save findings/artifacts, review evidence, and turn confirmed bugs into regression tests. Persist regular-test replay caches separately; allow cache writes only from trusted CI runs.

## Project documentation

- Update this `CLAUDE.md` when changes affect agent workflows, non-obvious setup requirements, or conventions. Keep discoverable command and dependency details in their authoritative configuration files. Revise stale sections instead of appending a changelog, and mention updates in your summary.
- Record consequential architecture, data ownership, or service decisions with rationale and alternatives in `decisions/`, numbered in order (`0001-...md`); skip routine choices.
