# 0015. Self-hosted Laravel Reverb and grant-scoped private channels

- **Status:** Accepted (implements #60, #91, and #128; support audience revised by #262)
- **Date:** 2026-12-03

## Context

Internal manager-to-manager messaging, the shared customer support inbox, and live header notifications require real-time private delivery across three React portals (`customer-guest`, `Admin-panel`, `store-manager-dashboard`) that share an origin while keeping customer and staff sessions isolated ([ADR 0014](0014-scoped-browser-sessions.md)).

Per #91, channel authorization must verify membership on reconnect and prevent future private deliveries to revoked subscriptions (single-device logout, password change, admin password reset, account disable, or role change) without relying on client-side cooperation.

## Decision

1. **Self-hosted Laravel Reverb + `@laravel/echo-react`.** Configured deployments select `laravel/reverb` with `BROADCAST_CONNECTION=reverb` (as provided in `.env.example`), with `@laravel/echo-react` / `pusher-js` in all three frontends. When that variable is absent, the null connection lets dependency installation and package discovery bootstrap before an environment is provisioned. Explicitly selecting Reverb still requires valid credentials and fails on configuration errors; there is no automatic fallback from misconfigured Reverb. All messages and read cursors persist authoritatively in Laravel via REST APIs; WebSockets are a real-time acceleration layer with REST catch-up on reconnect, resubscription, and tab visibility recovery.
2. **Same-origin WebSocket proxy and scoped auth endpoints.** Browser clients connect to `/app` on the current app origin (`ws`/`wss`). In local development, `frontend/dev-gateway.mjs` and `frontend/vite-backend-proxy.mjs` proxy `/app` to `REVERB_ORIGIN` (default `http://127.0.0.1:8080`). Production reverse proxies must forward `/app` WebSocket upgrades to the Reverb server and keep `VITE_REVERB_APP_KEY` aligned with `REVERB_APP_KEY`. Channel authorization remains strictly separated on `/api/customers/broadcasting/auth` (`customer` scope) and `/api/staff/broadcasting/auth` (`staff` scope).
3. **Active-session grant-scoped private channels.** Replace all static private channels with per-grant channels keyed by an opaque HMAC-SHA256 digest (`broadcast_channel_key`) derived from `scope | user_id | session_id | auth_version` and `APP_KEY`:
   - `App.Models.User.{id}.{channelKey}`
   - `internal-conversations.{conversationId}.{channelKey}`
   - `support-conversations.{conversationId}.{channelKey}`
   - `support-inbox.{channelKey}`
   - `customer-support-inbox.{channelKey}`
   - `fulfillment-messages.{channelKey}` (added for #243: fulfillment task messages, see `docs/api.md`)
   - `fulfillment-status.{channelKey}` (added for #243, owner decision 16.19: fulfillment status changes by order id, same audience as fulfillment task messages, see `docs/api.md`)
   Login and `/me` return `broadcast_channel_key` in memory only (never the raw session ID or `session_version`). Channel authorization binds the requested key to the current request's portal session grant via `hash_equals` plus resource authorization. At broadcast execution time, `BroadcastChannelGrantService` resolves only active, non-expired portal grants (`auth_version = users.session_version`, active status, valid actor profile, and unexpired `expires_at`/`absolute_expires_at`), failing closed on error.
4. **Support conversation audience.** A support conversation reaches the customer and the active support staff: the admins and the online manager (#60). A conversation linked to a `special_order` (a custom order or a wholesale request, spec #245) reaches the admins alone (#262). One rule, `SupportConversationService::ADMIN_ONLY_LINKED_TYPES`, decides the REST endpoints (a hidden conversation reads as `404`), channel authorization (`canAccessSupportChannel`), the recipients of `SupportMessageSent` and `SupportConversationUpdated` (`BroadcastChannelGrantService`), and the staff notifications. It holds whoever starts the conversation, including a customer linking their own order.
5. **Concurrency boundary.** Grant-scoped channel resolution durably excludes any logged-out or revoked session from all subsequent broadcasts and re-authorizations. An event whose channels were already resolved and submitted to Reverb concurrently before revocation committed cannot be recalled mid-flight.

## Alternatives considered

- **Managed Pusher Channels / third-party SaaS.** Adds external vendor dependency and recurring quota/credential management for an academic and self-hostable platform.
- **Static channels + Reverb `terminate_connections` only.** Reverb's `UsersTerminateController` only disconnects sockets that voluntarily completed `pusher:signin` and does not isolate single-device logout or survive transient termination-call failures.
- **Polling only.** Cannot satisfy the instant delivery requirement in #60 without unnecessary server load.
