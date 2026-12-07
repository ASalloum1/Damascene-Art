# 0002: End-to-end tests with TesterArmy e2e, starting a seeded stack per run

- **Status:** Accepted when its pull request merges
- **Date:** 2026-11-05
- **Decided by:** the project lead, as item 2 of the next work in `docs/status/PROJECT-STATUS.md`

## Context

The repository had no frontend tests and no E2E framework (see `docs/status/PROJECT-STATUS.md`). The customer site talks to the Laravel API, so a useful browser test needs a backend with known data. `CLAUDE.md` already names TesterArmy e2e as the framework to use. The model login for its `agent.*` steps (a ChatGPT Plus subscription) exists only on the project lead's laptop, while CI and cloud sessions have no model and no key.

## Decision

- Use TesterArmy e2e with its Playwright engine, starting in `frontend/customer-guest` (config `e2e.config.ts`, tests in `tests/`). The other two apps get their own setup when they are wired to the backend.
- The runner starts everything through the target's `app.command`: `scripts/e2e-stack.js` recreates `backend/database/e2e.sqlite`, runs `migrate:fresh --seed`, starts `php artisan serve`, then Vite pointed at it, each on a free port. Settings reach Laravel as environment variables, so a developer's `backend/.env` and dev database are never touched.
- ~~Tests start with exact locator steps and assertions only, so they run without a model.~~ Superseded by [ADR 0027](0027-live-model-e2e-evidence.md), which adds `agent.assert` judgments and a scheduled live run. Later `agent.act` steps are recorded on the laptop and their replay cache (`.e2e/cache/`) is committed; CI only reads it.
- CI runs the suite in its own `E2E (customer-guest)` job, separate from the lint, build and unit-test jobs, so making it a required check is a separate choice.

## Alternatives considered

- **Playwright Test directly.** Mature and model-free, but no agent steps or replay cache, and `CLAUDE.md` already chose TesterArmy e2e.
- **Start the backend in a separate CI step and point the tests at it.** Fewer moving parts in the config, but local runs would need the same manual steps, and the run would not own the database it asserts on.
- **Reuse the developer's database.** No seeding time, but tests would depend on whatever data is there and could change it.

## Consequences

- One command (`npm run test:e2e`) runs the same way on the laptop, in CI and in cloud sessions. Each run spends a few seconds on migrations and seeding.
- Tests can rely on the seeded data (`customer1@example.com`, the catalog in `CatalogSeeder`). Changing the seeders can break them.
- Steps that ask the model on every run (`agent.assert`, `agent.waitFor`, `agent.extract`) cannot run in CI until CI gets an API key for a model provider.
- On Windows the runner is used inside WSL, as the e2e docs require.
