# 0014. Isolate customer and staff browser sessions

Accepted for #126 and #101, following the transition in #91.

Customer and staff browsers use separate host-only, HttpOnly session cookies, CSRF tokens and server-side session records in local and deployed environments. A scoped request selects one portal, validates its CSRF token for mutations and rejects ambiguous portal cookies or browser personal-access tokens. Password changes revoke affected sessions. Customer scene editing uses customer-scoped routes; staff scene editing uses staff-scoped routes. Device scan credentials remain restricted to their scan endpoints.

Cookie sessions are the only browser authentication flow; there is no preview flag. Browser API requests use relative paths through the same-origin gateway or Vite proxy. In local development, server-side `BACKEND_ORIGIN` selects the Vite proxy target; production gateway configuration routes the same paths to Laravel. A separate API hostname needs a reviewed cookie and CSRF design. The reserved broadcasting authentication paths are `/api/customers/broadcasting/auth` and `/api/staff/broadcasting/auth`; #60 owns their implementation.

Separate scopes prevent one portal's login, logout or CSRF rotation from replacing the other portal's identity. Browser credentials are never stored in local storage. Existing scan personal-access tokens remain separate from customer and staff browser sessions.

When a customer comes back to the tab, the storefront asks the server again who is signed in and hides what belongs to the account until the answer arrives (#91). The number of products beside the cart icon stays during that check, and shows only for the customer it was counted for (owner, 2026-12-24, #179). Before, it fell to an empty cart for a moment on every return.
