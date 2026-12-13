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
- The widget shows `429` as a usage limit. After 3 consecutive failed messages it says the service is unavailable, without waiting for a health probe. A provider outage leaves `/health` up, so a probe would hide it. How the widget shows these failures is below.

## How the widget shows a failure (amended 2026-12-13, #255)

The owner approved the #252 prototype (commit `c0410f6c`), which replaces the error bubble and the in-drawer banner:

- A failed reply is an error Toast, not a bubble in the thread. The Toast only informs: it has no action button, only its close X ([ADR 0034](0034-error-display-toast-field-card.md)). It stays until the next send, a resend, clearing the chat or closing the drawer.
- After 3 consecutive failures the Toast says «الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً» instead of the failure, and the header drops its availability line.
- Being offline is a warning Toast that stays until the connection returns.
- The customer's message whose reply failed stays in the thread, marked «لم تُرسل · اضغط لإعادة الإرسال». The message itself is the resend button, as in WhatsApp: pressing it removes the failed exchange and sends the text again at the end of the thread.
- A reply that takes more than 10 seconds shows a "taking longer than usual" notice under the typing dots.

## Alternatives rejected

- **Pass the provider's `429` through to the customer.** That would tell customers they exceeded a limit when the store's own quota ran out, and they cannot act on it.
- **Keep the `200` apology and detect it by text.** Brittle and language-dependent, and it hides outages from monitoring.
- **Gate the banner on `/health`.** It misses provider outages, as above.
- **Keep the error bubble with its «إعادة المحاولة» button and the banner (until #255).** The owner chose the WhatsApp pattern in #252: the failure informs in a Toast and the unsent message resends itself.
