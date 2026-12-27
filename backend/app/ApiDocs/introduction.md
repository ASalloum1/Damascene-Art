Every address of the Damascene Art server, by the role that calls it and then by topic. The page is
made from the code itself: names, fields, rules, answers and refusals change with it.
[docs/api.md](https://github.com/ASalloum1/Damascene-Art/blob/sandbox/docs/api.md) has the rules and
the reasons behind the main flows.

## Signing in

The customer site and the staff panels each have their own browser session, so one browser can hold
both. There are no keys to copy.

1. `GET /sanctum/customers/csrf-cookie` or `GET /sanctum/staff/csrf-cookie` starts a session. It sets
   two cookies: the session, which no script can read, and a CSRF token.
2. Every request that changes something repeats the CSRF token in the `X-XSRF-TOKEN` header.
3. `POST /api/customers/login` or `POST /api/staff/login` signs in. The cookies are new after it, so
   read the CSRF token again.

These requests must come from a page of the shop itself: the server checks the `Origin` or `Referer`
header. A phone that scans barcodes is the exception. It gets a device key once, when a branch manager
pairs it, and sends it as a Bearer token to the scanner routes only.

## Answers

Most answers are JSON with a `message` for people and the result in `data`. A refusal has the `message`
too, and often a `code` or an `error_code` for the page to act on. Each route lists the refusals its
code can give, so a few belong to a neighbour that shares the same code.

The main routes have an example with made-up data.

Every route answers **404** when the address has a word where it wants a number, and **422** when it has a
list or a null byte. A request can always fail with a **500** and a general `message` when something
unexpected goes wrong.
Times are ISO 8601. Amounts are US dollars, as a number in some answers and as text in others.
