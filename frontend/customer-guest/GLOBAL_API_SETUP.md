# Customer browser API setup

The customer app does not use the old `ApiContext` or a browser Bearer token.
Endpoint paths live in `src/config/api.config.js`; authenticated requests use
`customerFetch` from `src/api/customerAuth.js`.

## Transport

Browser requests use relative `/api`, `/sanctum`, and `/storage` paths on the
app's own origin. In local development, the Vite proxy forwards those paths to
Laravel. Set the Vite server's `BACKEND_ORIGIN` when Laravel is not listening
on the default `http://127.0.0.1:8000`. A deployed gateway must forward the
same paths on the app origin. Direct cross-origin browser API access is
unsupported until a cookie and CSRF design is reviewed.

## Customer session

Sign in with `/api/customers/login`. The browser receives a customer-scoped
HttpOnly session cookie. `customerFetch` includes that cookie and bootstraps
the matching CSRF cookie before mutations. Use it for authenticated customer
requests; do not add an `Authorization` header or persist a credential in
`localStorage`.

Device scan credentials are separate from browser sessions. Keep them in the
device or server secret store and use them only on explicitly authorized scan
endpoints.

See [`API_CONFIG_GUIDE.md`](API_CONFIG_GUIDE.md),
[`CUSTOM_ORDER_API_INTEGRATION.md`](CUSTOM_ORDER_API_INTEGRATION.md), and
[`../../docs/api.md`](../../docs/api.md) for route contracts.
