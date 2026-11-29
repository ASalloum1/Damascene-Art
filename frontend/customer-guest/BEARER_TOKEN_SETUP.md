# Browser sign-in and device credentials

This guide used to describe a browser Bearer token for custom orders. That
credential path is retired. The customer storefront now authenticates with a
customer-scoped HttpOnly session cookie and CSRF token; no token belongs in
`.env`, `localStorage`, or request code.

Browser API requests use relative paths through the app's same-origin gateway
or local Vite proxy. Configure the Vite server's `BACKEND_ORIGIN` to select
Laravel; do not set a browser API host. Sign in through the customer portal,
then submit custom orders through the app. Its API client sends the session
cookie and bootstraps CSRF automatically.

Device scan personal-access tokens remain a separate contract for scan
endpoints that explicitly accept them. Keep those credentials in the device or
server secret store, never in a `VITE_` variable or browser page. See the
current route contracts in [`../../docs/api.md`](../../docs/api.md).
