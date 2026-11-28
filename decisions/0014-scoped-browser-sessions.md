# 0014. Isolate customer and staff browser sessions

Accepted for #126 and #101, following the transition in #91.

Customer and staff browsers use separate host-only, HttpOnly session cookies, CSRF tokens and server-side session records. A scoped request selects one portal, validates its CSRF token for mutations and does not accept an ambiguous mix of portal cookies and Bearer credentials. Password changes revoke affected grants. Scene editing uses customer-scoped routes; scan credentials remain restricted to scanning.

The default remains the legacy flow while the staff applications migrate in #102. The customer cookie path is an explicit, isolated-origin preview enabled by both `CUSTOMER_SESSION_ENABLED` and the `VITE_CUSTOMER_SESSION_PREVIEW` build flag. The final switch requires the three applications and gateway to move together. The reserved broadcasting authentication paths are `/api/customers/broadcasting/auth` and `/api/staff/broadcasting/auth`; #60 owns their implementation.

Separate scopes prevent one portal's login, logout or CSRF rotation from replacing the other portal's identity. A single shared browser session or continued local-storage Bearer credentials would preserve that coupling. The temporary preview lets the customer implementation be tested without changing existing staff sign-in; it is not the final release configuration.
