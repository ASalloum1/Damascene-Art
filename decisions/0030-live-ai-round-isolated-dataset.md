# 0030. A live AI round runs on an isolated dataset and pauses real services for faults

- **Status:** Accepted
- **Date:** 2026-12-09
- **Scope:** Ticket #146 (revalidate the live AI journeys after the React audit).

## Context

Every E2E suite answers the AI services with stand-ins, and #136 recorded zero live model calls. Ticket #146 asks for a browser round against the real chatbot, visual-search and scene services that can be repeated before every release from `sandbox` to `main` without changes. Its rules:

- no AI stand-in and no `browser.route` in a covered path;
- an unavailable service (503), a superseded search and the chat limit (429) are shown as users meet them, through Laravel;
- the round reports live model calls and generation cost, and keeps owner photos out of the repository;
- image generations stay within a budget the owner approves.

The development database holds demo rows and whatever the developer last did. Visual search needs an index of real products, and the E2E stacks seed fixtures with no real photos.

## Decision

- **`npm run live:ai` runs one round.** `tools/dev/live-round.mjs` refuses to start while `npm run dev` runs, starts the #200 launcher on the round's dataset, waits for every part, runs the live tests and writes the report. `--serve` keeps the stack up for writing tests instead.
- **An isolated dataset outside the repository.**
  - The base under `~/.local/share/damascene-art/live-146/base` (`DAMASCENE_LIVE_DIR`) is built once from the owner's photo folder (`DAMASCENE_OWNER_PHOTOS`) with `products:import-owner-photos`. Five photos (`tools/dev/live/inputs.mjs`) are held out of the import, so visual search is asked about photos its index never saw.
  - Each round copies the base database and index into `rounds/<time>/` and points the launcher at them through `DB_DATABASE` and `FAISS_INDEX_PATH`. The development database and index are never touched.
  - Gallery files live in the base's `images/`. A round copies a missing one into `backend/storage/app/public`, never overwrites or deletes there, and rebuilds the base when a file is missing from both.
- **Faults come from the real services.**
  - The round pauses a service's process group (SIGSTOP) and resumes it (SIGCONT). Laravel then meets an unresponsive service and answers 503 after its own timeout, and a search stays in flight while a newer photo replaces it.
  - The chat limit is reached with empty messages: Laravel rejects each with 422 before any model call, but its limiter counts them.
  - Every pause is resumed in the test's `finally`, again by the runner after the tests, and on Ctrl+C.
- **The tests observe without answering.** A fetch wrapper in the page counts started, aborted and settled requests and passes every call through. Server state comes from read-only queries on the round database and from the services' own access logs.
- **Tests sit apart from CI.** `frontend/customer-guest/tests-live/` runs only through `e2e.live.config.ts`: no replay cache, no retries, behind the shared E2E lock. The default config collects `tests/` only. Each test names the #146 cases it covers with a `case:<id>` tag. A judgment also reads the test title, so each title describes what the screen shows when its judgment runs, and the agent context says a title may name later steps.
- **One report per round.** `tools/dev/live/report.mjs` renders it from the facts `collect.mjs` gathers:
  - the commit;
  - inputs and allowlisted service settings;
  - each case's status, where a case with no passing test is unverified;
  - service requests, image generations with an estimate from ADR 0026's price, and test-agent calls live apart from replays;
  - browser errors, with those a test causes on purpose labelled;
  - any stand-in found in the live tests.

  The report, e2e's traces and the service logs stay in the round folder.
- **Each scene test spends exactly one generation.** A full round spends four, about 0.07 USD.

## Alternatives rejected

- **The development database.** Results would depend on the developer's last session, and a round would leave scene rows and requests in it.
- **The E2E stacks' seeded databases.** Their products have no real photos, so visual search would have nothing real to find, and those stacks start stand-in services.
- **`browser.route` or a stand-in for 503 and 429.** The brief forbids them in covered paths, and they skip Laravel's own mapping, which is part of what the round checks.
- **Stopping the service.** A killed service refuses connections at once, which is a different path from a slow one, and reloading its models takes tens of seconds on every restart. A paused process keeps its memory and resumes at once.
- **Reaching the chat limit with real questions.** Each would spend a model call and up to several seconds.
- **Running the round in CI.** CI has no model login for the test agent, no GPU for the services and no owner photos.
