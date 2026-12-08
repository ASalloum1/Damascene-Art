# Project instructions

Apply the global `AGENTS.md` first. This file adds repository-specific guidance. If the two differ, follow the global instructions.

## Monorepo layout

| Path | What it holds |
| --- | --- |
| `backend/` | Laravel 13 API (PHP 8.4+), Sanctum auth, SQLite by default. Routes per actor in `routes/Admin.php`, `routes/Customers.php`, `routes/StoreManager.php`, and `routes/OnlineManager.php`. |
| `frontend/customer-guest/` | Customer storefront (React + Vite) |
| `frontend/Admin-panel/` | Admin panel (React + Vite) |
| `frontend/store-manager-dashboard/` | Physical store-manager and online-manager dashboards (React + Vite); the role selects its own protected route group and navigation. |
| `ai-services/` | Python 3.12 FastAPI services: `damascene-chatbot/`, `visual-search/`, `scene-generation/`, plus the `serve_all.py` gateway |
| `docs/` | Requirements, architecture, academic report, API reference (`docs/api.md`) |
| `decisions/` | Architecture decision records |
| `package.json`, `tools/dev/` | Root commands that run the whole application (`npm run dev`, `stop`, `doctor`, `secrets:sync`) |
| `.github/workflows/ci.yml` | CI for pull requests to `sandbox` and `main` |

Each frontend app has its own `package.json` and `package-lock.json`; the root `package.json` only runs `tools/dev/` and has no dependencies or workspaces. The UI is Arabic-first.

## Running each part

Run the whole application with `npm run dev` at the repository root ([README](README.md#the-whole-application-with-one-command)). Run `npm run doctor` first when something does not start, and end a run with `npm run stop` rather than by killing its processes. Copy an `.env.example` only when the target `.env` is missing. Generate a Laravel `APP_KEY` only when none is configured. Live messaging and notifications need Reverb (`npm run dev` starts it) with matching `REVERB_APP_KEY`/`VITE_REVERB_APP_KEY` and `/app` proxied via `REVERB_ORIGIN`; see [Realtime (Laravel Reverb)](backend/README.md#realtime-laravel-reverb) and [ADR 0015](decisions/0015-realtime-reverb-broadcasting.md).

The development machine is my Linux laptop (RTX 3060); the old Windows laptop is gone. Each AI service runs from its own `<service>/.venv` (Python 3.12; visual-search and the chatbot use CUDA torch there). `npm run dev` starts them on 18001 to 18003 and `--no-ai` leaves them out; `ai-services/start-ai-services.sh --services-only` still starts them alone. Laravel calls them directly. Service secrets stay in each part's git-ignored `.env`; never read them into logs or transcripts. The keys shared between Laravel and a service live once in `~/.config/damascene-art/ai-secrets.env`, and `npm run secrets:sync` copies them into both `.env` files (and backend's Reverb key into each frontend), printing names only. Set the Gemini key by hand (`LLM_API_KEY` for the chatbot, `GEMINI_API_KEY` for scene generation). In cloud sessions, install a service's `requirements.txt` and run it from its folder with `python3.12 -m uvicorn app.main:app --host 127.0.0.1 --port <port>`.

Start `php artisan serve` only through `tools/dev/php-server.mjs` (or `node tools/dev/serve-backend.mjs`): it loads `backend/php/uploads.ini` through `PHP_INI_SCAN_DIR`, which `php -d` flags cannot reach, and refuses to start when PHP's limits are below the app's upload rules. A test fails on any other place that starts it. CI's servers are the E2E stacks', which start through the same part, so keep the limits in `uploads.ini` only. Never commit owner photos, index snapshots, or `visual-search:live-round` reports; see the [backend README](backend/README.md#visual-search-with-real-photos).

## Checks

Backend PHP formatting follows Pint's default Laravel preset; see [backend checks](backend/README.md#tests) for the formatting workflow. Keep check commands authoritative in Composer and CI. In a new clone, enable the pre-commit hook with `git config core.hooksPath tools/git-hooks`; it runs CI's quick checks on staged files.

Use the matching jobs in [the CI workflow](.github/workflows/ci.yml) for check commands and dependencies. After changing `tools/dev/`, the PHP upload limits or how a stack starts PHP, run the CI `dev-tools` job's tests. After edits, run the tests covering every affected flow, including dependent apps, even when a job is optional for merging. Keep each app's `.e2e/cache/` between runs. For a new or updated agent recording, rerun the test with `--strict-cache` and verify a replay hit with zero model calls in the report; that proves the recording replays, not that the feature works ([ADR 0027](decisions/0027-live-model-e2e-evidence.md)). Use the [project e2e skill](.agents/skills/e2e/SKILL.md) for the pinned CLI. Before running store-manager E2E tests, install the dependencies listed in [its README](frontend/store-manager-dashboard/README.md), then run its full suite through the [isolated runner](frontend/store-manager-dashboard/README.md#end-to-end-tests), which discovers every test file and separates credential revocation from saved-session consumers. Do not substitute one monolithic run: the shared login throttle and password-mutating security test invalidate that boundary.

Each app's e2e config starts the whole stack itself, including a seeded SQLite database, PHP and Vite on free ports; start nothing by hand. Set `E2E_DATABASE_PATH` to a fresh, nonexistent file for isolated or concurrent runs; the stack refuses to replace that explicit path. Without it, the app-specific default fixture is recreated. The customer preview and built-gateway options are documented in `frontend/customer-guest/README.md`. In cloud sessions the proxy blocks `cdn.playwright.dev`, so the engine cannot download its pinned Chromium; point `PLAYWRIGHT_BROWSERS_PATH` at a scratch folder whose `chromium-<rev>` and `chromium_headless_shell-<rev>` entries (the revision in `node_modules/playwright-core/browsers.json`) link to the preinstalled builds in `/opt/pw-browsers`. CI downloads the exact build.

The store-manager dashboard installs a version-checked ZXing patch during npm postinstall, which requires Git. If install scripts were disabled, explicitly apply and verify the patch before running the app or tests; see [the patch notes](frontend/store-manager-dashboard/patches/README.md) and the package scripts.

The E2E stacks share an isolated file cache between PHP and Reverb under `<E2E_DATABASE_PATH>.cache`, with an absolute path overriding inherited cache settings. Preserve this directory alongside the test database. Do not switch Reverb to process-local array cache or the business SQLite cache: its restart polling must share cache state without contending with business transactions. Run the affected app's `test:reverb-lifecycle` script after changing stack cache or Reverb startup behavior; it exercises the real processes under an exclusive SQLite lock on Linux.

## Git

- Before editing, inspect status and branch. Make task changes on a task branch, never on `main` or `sandbox`.
- `main` is production only. `sandbox` is the integration branch.
- Create task branches from `sandbox` and target their PRs at `sandbox`. Release PRs go from `sandbox` to `main`. Ask if a required branch is absent.
- Commit, push, or create PRs only when requested. Keep commits atomic.
- Use `gh` through the shell for GitHub operations in every environment. If the environment blocks a required operation, report which operation is blocked.

## Permissions and reporting

- Preserve unrelated changes. Require explicit permission before deleting files/directories, destructive Git/DB operations, or any action risking data loss, including removing environments, containers, or volumes.
- Authorization for a specific destructive action covers only that action; ask if scope or risk is unclear.
- Be concise and direct in progress updates and final summaries; retain important caveats.

## Code

- Inspect relevant code and conventions before editing.
- Follow the specified or established stack; require approval before framework or styling-stack migrations. Prefer Tailwind CSS when no styling stack is specified or established.
- Browser API code uses relative paths through the same-origin gateway or Vite proxy; follow [ADR 0014](decisions/0014-scoped-browser-sessions.md) for separate customer/staff cookie and CSRF sessions. Keep session credentials out of `localStorage` and `sessionStorage`; nonsecret preferences and broadcast keys may use browser storage. Device-scanner personal access tokens remain separate credentials.
- Use theme tokens instead of hardcoded hex values in Tailwind classes. Honor an explicit user-selected theme; otherwise follow `prefers-color-scheme`. Use inline styles only for dynamic values.
- Reuse the project's icon library or an established library instead of hand-written SVG icons.
- In Arabic-first apps, use logical properties (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`).
- Follow the project's logging conventions; include function names and relevant safe identifiers in error logs, excluding credentials and sensitive payloads.

## Approved UI designs

- Before starting or resuming UI implementation, review, or integration, read the spec and issue bodies, comments, attachments, and linked design decisions. Follow their approved prototypes and mockups; the most recent explicit approval supersedes earlier variants. Record each affected page's reference URL/path, variant, and commit when available.
- Build from the approved design. Complete unspecified details using the existing page and component patterns. A different visual direction requires the owner's explicit approval.
- Include the exact design references and this constraint in delegated implementation and review briefs. Apply the same checks when taking over previous work; an earlier completion report or passing tests does not establish design fidelity.
- Before declaring UI work complete, compare the rendered result with its approved reference for the affected layout, content, interactions, and relevant viewport/language/theme states. Record the comparison evidence and any deviations alongside functional test results. Source inspection or passing E2E tests alone is insufficient to claim visual fidelity.
- Keep checks and repairs within the assigned spec. Record design gaps owned by other specs for handoff, preserving their implementation. Missing references, unresolved deviations, or unperformed visual comparisons must remain explicit in completion and merge reports; do not claim full conformity or close the affected acceptance item without evidence.

## Content and copy

Applies only to customer-facing UI, marketing, and emails:

- Use commas, colons, or parentheses instead of em dashes.
- Render headings semantically and format Markdown content for display rather than showing its raw syntax.

## QA

- For UI tickets and PRs with an approved prototype, follow the [approved prototype workflow](docs/agents/approved-ui.md) when writing the ticket, implementing the flow, or reviewing the PR.
- Verify every new user-facing feature or changed end-to-end flow by reusing, updating, or adding tests in the project's existing E2E framework and running them. Run relevant checks for other changes.
- When project work needs E2E coverage and no E2E framework exists, setting up TesterArmy e2e is authorized. Preserve existing suites; ask before replacing a framework.
- Run e2e steps that need a live model (`agent.assert`, `agent.waitFor`, `agent.extract`, new or stale `agent.act` steps) on my Linux laptop, where the ChatGPT Plus login lives; in cloud sessions run tests that need no model and replay recorded `agent.act` steps from `.e2e/cache/`, then report the live-model steps as unverified. Use `agent.assert` for judgments a locator cannot express, and before every release PR from `sandbox` to `main`, run each suite with `--no-cache` and feature-scoped `e2e explore` with real-size inputs on the laptop ([ADR 0027](decisions/0027-live-model-e2e-evidence.md)). Every report states the live agent steps and model calls; zero model calls across all runs is a verification gap, not a pass.
- Preserve replay cache between runs. Fix task-caused failures without weakening required assertions, then rerun affected checks. Include dependent flows when shared behavior changes.
- Verification is complete when affected checks pass. If blocked, report the failing or unrun checks, evidence, relationship to the change, and blocker; distinguish incomplete verification from a passing result.
- Use test environments for mutating flows. Keep `.env` outside version control and use placeholders in tracked `.env.example` templates.
- Report executed checks, outcomes, blockers, and AI/cache usage when the tools expose it.
- When configuring CI for TesterArmy e2e, run feature-scoped `e2e explore` after successful checks and preview readiness once CI has a model (until then it runs on my Linux laptop, per ADR 0027), with an explicit timeout and supported exploration limits. Save findings/artifacts, review evidence, and turn confirmed bugs into regression tests. Persist regular-test replay caches separately; allow cache writes only from trusted CI runs.

## Project documentation

- Update this `AGENTS.md` when changes affect agent workflows, non-obvious setup requirements, or conventions. Keep discoverable command and dependency details in their authoritative configuration files. Revise stale sections instead of appending a changelog, and mention updates in your summary.
- Record consequential architecture, data ownership, or service decisions with rationale and alternatives in `decisions/`, numbered in order (`0001-...md`); skip routine choices.

## Agent skills

- For React-related implementation, changes, refactors, debugging, or reviews, read and apply `vercel-react-best-practices` before starting. It complements the recorded Impeccable design workflow.

### Graphify lifecycle

Before feature work, worktree setup, graph-backed exploration, or post-merge
verification, follow [the Graphify workflow](docs/agents/graphify.md).
The agent owns initialization, watcher startup/shutdown, and freshness checks.
Start watchers through the project launcher documented there.
Confirm startup output and actual watcher exit using that workflow's managed-terminal guidance.

### Issue tracker

Issues and specs live in GitHub Issues (`ASalloum1/Damascene-Art`).
Before ticket operations, read `docs/agents/issue-tracker.md`.

### Triage labels

Use the canonical triage labels. Before triaging issues or changing
their readiness, read `docs/agents/triage-labels.md`.

### Domain docs

Single-context: root `GLOSSARY.md` and shared ADRs in `decisions/`.
Before codebase exploration or domain and architecture work,
read `docs/agents/domain.md`.
