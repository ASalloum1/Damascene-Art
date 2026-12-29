# 0025. Report chatbot failures as errors and keep the customer limit in Laravel

- **Status:** Accepted
- **Date:** 2026-12-07
- **Scope:** Ticket #118, specification #133 (criteria in #93 section 2)

## Context

The chatbot service (`ai-services/damascene-chatbot`) answered every failure with HTTP 200 and an apology text: a missing LLM key, a rejected key, the provider's quota, an outage and a timeout. Laravel and the chat widget therefore treated a broken assistant as a normal reply. The widget never showed its error bubble or its "service unavailable" banner, and `/health` said `ok` even with an empty index. Separately, the widget showed Laravel's own `429` as "you are offline".

## Decision (amended by the owner on 2026-12-29, #199)

The chatbot service returns a stable `detail.code` on both the first call and an agent's step. Laravel decides by that code. HTTP 502 alone could mean a rejected key or an empty answer. The owner wants customers to know at once when asking again cannot help, without learning anything about the shop's account.

| Service code | Service HTTP status | Cause | Customer `error_code` |
| --- | --- | --- | --- |
| `llm_not_configured` | 503 | Missing model key | `assistant_unavailable` |
| `provider_auth` | 502 | 401 or 403 | `assistant_unavailable` |
| `provider_rate_limited` | 429 | Any upstream model limit, including exhausted credit | `assistant_unavailable` |
| `provider_error` | 502 | Other refusals including 400, 402 and 404, except 408 | `assistant_unavailable` |
| `provider_timeout` | 504 | Timeout or 408 | `assistant_retry` |
| `provider_unavailable` | 503 | Connection failure or 5xx | `assistant_retry` |
| `provider_empty` | 502 | Empty answer | `assistant_retry` |
| `tool_call_unusable` | 502 | No usable tool choice | `assistant_retry` |
| `retrieval_unavailable` | 503 | Knowledge base unavailable | `assistant_retry` |
| Missing or unknown code | Any failure | No known refusal | `assistant_retry` |

- [ADR 0028](0028-chatbot-refuses-to-start-without-its-keys.md) still applies. A running service reporting `llm_not_configured` triggers the immediate notice. A stopped service cannot send a code, so a connection failure follows the temporary path.
- The service logs the exception class and status. Laravel logs the service status and only known codes. Neither logs the provider's text, URL or key.
- `GET /health` answers `ok` only with `kb_size > 0` and a configured key. Otherwise it answers 503 `degraded`. Laravel's `/api/chat/health` also requires `kb_size > 0`.
- For a failed first call, Laravel answers both guests and signed-in customers with `503`, the fixed Arabic `message` and the neutral `error_code` above. The customer's `429` comes only from Laravel's `chat` rate limiter (`CHATBOT_PER_MINUTE`) and carries `rate_limited`.
- A refusal during an agent step replaces the usual failure sentence with the same unavailable `503`. A temporary failure keeps the sentence. When code can still show recent orders, prepare a message to the team or offer a person, the customer gets that answer in either case ([ADR 0067](0067-the-assistant-finds-products-with-an-agent-of-its-own.md)).

## How the widget shows a failure (amended by the owner on 2026-12-29, #199)

The window keeps the toast and resend pattern approved for #255 in the #252 prototype (commit `c0410f6c`).

- A failed reply is an error Toast, not a bubble in the thread. The Toast only informs: it has no action button, only its close X ([ADR 0034](0034-error-display-toast-field-card.md)). It stays until the next send, a resend, clearing the chat or closing the drawer.
- On the first `assistant_unavailable`, the window goes straight to `down`. It offers phone and WhatsApp and says «الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً» or “The service is unavailable right now. Try again later.”
- A temporary failure says «تعذّر الوصول إلى المساعد. أعد المحاولة.» or “The assistant could not be reached. Try again.” Three consecutive failures lead to the same `down` state. The next successful answer clears the state and the count. No health probe is needed. A customer limit still shows the usage notice.
- Being offline is a warning Toast that stays until the connection returns.
- The question stays in the thread with a resend button. Pressing it moves the question to the end and sends it once.
- A reply that takes more than 10 seconds shows a "taking longer than usual" notice under the typing dots.

## Alternatives rejected

- **Pass the provider's `429` through to the customer.** That would tell customers they exceeded a limit when the store's own quota ran out, and they cannot act on it.
- **Keep the `200` apology and detect it by text.** Brittle and language-dependent, and it hides outages from monitoring.
- **Gate the banner on `/health`.** It misses provider outages, as above.
- **Keep the error bubble with its «إعادة المحاولة» button and the banner (until #255).** The owner chose the WhatsApp pattern in #252: the failure informs in a Toast and the unsent message resends itself.
