# Customer API configuration

The storefront keeps endpoint paths in
[`src/config/api.config.js`](src/config/api.config.js). Browser API requests
use relative `/api`, `/sanctum`, and `/storage` paths on the app's own origin.
Do not set `VITE_API_BASE_URL` or point a browser at a separate API host.

In local development, Vite proxies those paths to Laravel. Its server-side
`BACKEND_ORIGIN` setting selects Laravel, and defaults to
`http://127.0.0.1:8000`. Deployed environments must provide a same-origin
gateway that forwards those paths to Laravel. A separate API hostname needs a
reviewed cookie and CSRF design before it can be used.

The customer browser signs in through `/api/customers/login` and uses the
customer-scoped HttpOnly session cookie. The shared request client sends
credentials and bootstraps CSRF for mutations. Do not configure or store a
Bearer token in Vite environment variables or browser storage. Device scan
credentials are separate and must only be used by explicitly authorized scan
clients.

Use `customerFetch` from `src/api/customerAuth.js` for authenticated customer
requests. It includes cookies and handles the customer CSRF cookie. Public
catalog requests may use the public API client.

The endpoint paths are defined in `API_CONFIG.ENDPOINTS`; update that object
when adding a customer endpoint. See [`../BACKEND_INTEGRATION.md`](../BACKEND_INTEGRATION.md)
and [`../../docs/api.md`](../../docs/api.md) for the current route and request
contracts.
