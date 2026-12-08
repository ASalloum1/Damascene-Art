# 0025. Report chatbot failures as errors and keep the customer limit in Laravel

- **Status:** Accepted
- **Date:** 2026-12-07
- **Scope:** Ticket #118, specification #133 (criteria in #93 section 2)

## Context

The chatbot service (`ai-services/damascene-chatbot`) answered every failure with HTTP 200 and an apology text: a missing LLM key, a rejected key, the provider's quota, an outage and a timeout. Laravel and the chat widget therefore treated a broken assistant as a normal reply. The widget never showed its error bubble or its "service unavailable" banner, and `/health` said `ok` even with an empty index. Separately, the widget showed Laravel's own `429` as "you are offline".

## Decision

- The service raises typed errors and answers with their status and a stable `detail.code`:
  - `llm_not_configured` 503
  - `provider_auth` 502
  - `provider_rate_limited` 429
  - `provider_unavailable` 503
  - `provider_timeout` 504
  - `provider_error` or `provider_empty` 502
  - `retrieval_unavailable` 503

  The body carries a generic message only. The provider's text, the key and its URL go nowhere but the logs, and the logs keep only the class name and status.
- `GET /health` answers `ok` only with `kb_size > 0` and a configured key. Otherwise it answers 503 `degraded`. Laravel's `/api/chat/health` also requires `kb_size > 0`.
- Laravel answers the customer `503` with its fixed Arabic message for every upstream failure, the provider's own `429` included. The customer-facing `429` comes only from Laravel's `chat` rate limiter: 10 messages per minute per IP, configurable through `CHATBOT_PER_MINUTE`. Its body is `{error_code: "rate_limited", message}`.
- The widget shows `429` as a usage limit. It shows the "service unavailable" banner after 3 consecutive failed messages, without waiting for a health probe. A provider outage leaves `/health` up, so a probe would hide it.

## Alternatives rejected

- **Pass the provider's `429` through to the customer.** That would tell customers they exceeded a limit when the store's own quota ran out, and they cannot act on it.
- **Keep the `200` apology and detect it by text.** Brittle and language-dependent, and it hides outages from monitoring.
- **Gate the banner on `/health`.** It misses provider outages, as above.
