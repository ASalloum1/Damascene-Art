# 0028. The chatbot refuses to start without its keys

- **Status:** Accepted
- **Date:** 2026-12-08
- **Scope:** Ticket #200 (one command runs the whole application). Supersedes the chatbot's optional key in [ADR 0024](0024-visual-search-unavailable-503.md) and narrows the missing-key path of [ADR 0025](0025-chatbot-failure-and-limit-contract.md).

## Context

The chatbot started with any configuration. With `API_KEY` empty it served `/chat`, `/ingest` and `/search` to any caller, and ADR 0024 recorded that key as optional while the visual-search and scene-generation services required theirs. With `LLM_API_KEY` empty it started too and answered every message with `llm_not_configured` 503 (ADR 0025), so a forgotten key surfaced only as the widget's "service unavailable" banner. Ticket #200 asks the chatbot to check its required settings at startup, as the other two services do, so that `npm run dev` shows a missing key as a stopped service with a named cause.

## Decision

- At startup (the FastAPI lifespan) the service checks that `LLM_API_KEY` and `API_KEY` are set and refuses to start otherwise. The error names the empty settings, never a value, and says where to set them.
- `API_KEY` is required on every route but `/health`, like the visual-search and scene-generation keys. Its value is the shared `CHATBOT_API_KEY` of Laravel, which `npm run secrets:sync` keeps equal on both sides.
- The `llm_not_configured` 503 and the `degraded` `/health` for a missing key stay in the code, but a running service no longer reaches them through configuration. A `degraded` `/health` now means an empty or missing knowledge-base index. The other failures of ADR 0025 are unchanged.

## Alternatives rejected

- **Keep starting without the keys.** A missing key stays invisible until a customer opens the chat, and an empty `API_KEY` leaves the service open to any local caller.
- **Require only `LLM_API_KEY`.** It leaves the chatbot the one service that can run without its shared key, which ADR 0024 already noted as the exception.
