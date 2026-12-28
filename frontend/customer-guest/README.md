# Customer site (`customer-guest`)

The Arabic-first storefront for customers and guests (React + Vite, TypeScript).
The [root README](../../README.md#frontend-react--vite) explains how to run it
with the other apps; this file covers where things are, API requests and the
end-to-end tests. [ADR 0066](../../decisions/0066-the-new-customer-site.md) says
why it has colours of its own and where an error shows.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/app.tsx`, `src/pages/` | The addresses, and one page for each |
| `src/lib/` | What every page uses: requests, session, languages, money, dates, titles |
| `src/parts/`, `src/styles/` | The parts that pages share, and their look. `base.css` has the colours of the site |
| `src/buy/`, `src/orders/`, `src/account/`, `src/requests/`, `src/repair/`, `src/room/`, `src/assistant/` ... | One folder for each job of the site |
| `src/picture/` | The pictures of a product as the customer wishes it: `making.ts` has them made, whichever page is open, and `PictureCard.tsx` is the card in the assistant ([ADR 0070](../../decisions/0070-one-picture-feature-for-every-wish.md)) |
| `src/staff/`, `staff/login.html` | The sign-in page of the staff, with the look of the panels |
| `src/lib/contact.ts` | The store's phone, WhatsApp, email and Instagram, the only place that has them, for the site and the assistant. After a change, build the site again (`npm run build`); no service restarts and nothing is ingested. The branches have numbers of their own, which staff change in the admin panel |
| `src/pieces/products.ts` | Which product each scene of the home page shows, by name |
| `public/` | Pictures, film and logo, with their rights in [`RIGHTS.txt`](public/RIGHTS.txt) |

`npm run lint` checks the code and the types, `npm run test:unit` runs the unit
tests, and `npm run build` checks the types again and builds.

## API requests

- Every request goes through `api()` in [`src/lib/api.ts`](src/lib/api.ts), which
  gives the answer or throws an `ApiError`. A request that needs no signed-in
  customer says `guest: true`.
- It sends through `customerFetch` in [`src/lib/customer.ts`](src/lib/customer.ts):
  only to the app's own origin, with the customer's session cookie and the token
  of the CSRF cookie, and without any `Authorization` header.
- A page reads through `useLoad` in [`src/lib/load.ts`](src/lib/load.ts). What
  belongs to the signed-in customer is kept under `mine(...)`, so it never
  appears for somebody else.
- `errorText` in [`src/lib/answer.ts`](src/lib/answer.ts) turns a failure into
  the sentence for the customer, and [`src/parts/Trouble.tsx`](src/parts/Trouble.tsx)
  shows it beside the button.
- Customers sign in through `/api/customers/login`. Never put a Bearer token in
  a `VITE_` variable, browser storage or request code. Device-scan tokens are
  separate credentials, used only by the scan endpoints that accept them.
- Route contracts are in [`docs/api.md`](../../docs/api.md); the session design
  is [ADR 0014](../../decisions/0014-scoped-browser-sessions.md).

## End-to-end tests

The tests use [TesterArmy e2e](https://e2e.tester.army/docs) with its
Playwright engine (`@e2e-dev/web`). One command seeds a fresh backend, starts
this app against it, runs the tests in Chromium, and stops everything again.

| Path | What it holds |
| --- | --- |
| `e2e.config.ts` | The target (Chromium, this app), how the runner starts the app, and the seeded test account |
| `tests/*.e2e.ts` | The tests |
| `scripts/e2e-stack.js` | What the runner starts: a fresh seeded SQLite database, the Laravel backend, then Vite. The steps the three apps share live in `frontend/e2e-stack.mjs` |
| `.e2e/` | Run output (reports, traces, the app log). Ignored by git, except `.e2e/cache/` |

### What a run does

1. The runner starts `scripts/e2e-stack.js` and gives it a free port for the app.
2. By default the script recreates `backend/database/e2e.sqlite`, then runs
   `php artisan migrate:fresh --seed` on it. Set `E2E_DATABASE_PATH` to a
   fresh, nonexistent path to isolate a run; an existing explicit path is refused. Your own
   `backend/database/database.sqlite` and `backend/.env` are never changed:
   the script passes its database and settings as environment variables,
   which win over `backend/.env`. For an owner preview, `OWNER_PREVIEW_SEED=1`
   adds two seeders after the E2E ones: `OwnerPreviewCustomerSeeder` (customer1's
   orders in every stage, saved products and addresses) and `OwnerPreviewSoldOutSeeder`
   (products that are unavailable now). Test runs never set it.
3. It starts a visual-search stand-in (`scripts/visual-search-stand-in.js`)
   and indexes the seeded gallery into it with the real
   `php artisan product-images:sync-visual-search`. The stand-in matches a
   photo by its bytes: `tests/fixtures/reference.png` matches the seeded
   gallery, `tests/fixtures/visual-search-unavailable.png` gets a `503`, and
   any other photo gets no results.
   Another stand-in (`scripts/google-stand-in.js`) shows Google's account
   chooser for «الدخول عبر Google». The account that a test picks there decides
   how Google answers: its `ACCOUNTS` list has a slow, a broken and an
   unverified one.
4. It checks PHP's upload limits and starts `php artisan serve` on another
   free port through `tools/dev/php-server.mjs`, with `backend/php/uploads.ini`
   raising them for 10 MB photos, and waits for `/up`. Limits too low for the
   app stop the stack at boot.
5. It starts Vite with `BACKEND_ORIGIN` pointing the server-side proxy at that backend; browser requests stay relative to the app origin.
6. The runner waits for the app, runs the tests, then stops the script, the
   PHP server and Vite together.

Both ports are picked fresh on every run, so your own dev servers on 5173 and
8000 (or the AI gateway on 8000) can keep running.

Customer authentication always uses a customer-scoped cookie session. Staff
sign-in is shared at `/staff/login` and uses a separate staff-scoped cookie.
There are no session preview flags. Browser requests use relative API paths
through the same-origin Vite proxy or deployed gateway. `BACKEND_ORIGIN` is a
server-side Vite proxy setting for local development and E2E only. A separate
API hostname needs a reviewed cookie and CSRF design.

### Run it on your laptop

You need:

- Node.js 22.22.3 or newer on the 22 line, or 24.8 or newer.
- PHP 8.4 with `pdo_sqlite`, on `PATH` as `php`.
- The backend's Composer packages: `composer install` in `backend/` once.
- On Windows: run the tests inside WSL, as the e2e docs require, with Node,
  PHP and Composer installed there.

```bash
cd frontend/customer-guest
npm ci
npm run test:e2e
```

The first run downloads the Chromium build the engine pins. To download it
ahead of time, or in a fresh WSL install with its system libraries:

```bash
npx @e2e-dev/web install chromium --with-deps
```

Useful variations (with npm, flags go after `--`):

```bash
npm run test:e2e -- --headed            # watch the browser
npm run test:e2e -- tests/shop.e2e.ts   # one file
CI=1 npm run test:e2e -- --exclude-tag live-model  # CI mode: 1 worker, read-only replay cache, no live model (retries stay 0, see e2e.config.ts)
```

When a test fails, the terminal names its trace page,
`.e2e/results/<test>/trace.md`: every step, what the app logged, and the
screen at the failure. The backend and Vite output is in `.e2e/logs/app.log`.

e2e sends anonymous usage telemetry; `npx e2e telemetry disable` turns it off.

### The test account

Tests sign in as `customer1@example.com`, the demo customer from
`backend/database/seeders/UserRoleSeeder.php`. It is declared under
`credentials.customer` in `e2e.config.ts`, and tests read it with
`credentials.user('customer')`, so the password never appears in a test file.
To use another password, set `E2E_USER_CUSTOMER_PASSWORD`.

### ChatGPT subscription and replay

The three frontend suites use `chatgpt('gpt-6-luna')` for agent steps. From an app directory, sign in once per laptop user and list the models available to that account:

```bash
npx e2e login openai
npx e2e models openai
```

TesterArmy stores the login in the user's local configuration. Keep it outside the repository and CI.

The storefront test opens Mosaic Mirror with `agent.act`, then checks the product heading and seeded price. To record a missing step or refresh a stale one, run the first command on the signed-in laptop. Use the second to verify replay:

```bash
npm run test:e2e -- tests/shop.e2e.ts
npm run test:e2e -- tests/shop.e2e.ts --strict-cache
```

Check the report for a replay hit and zero model calls. Keep the verified recording in `.e2e/cache/` with its test so CI can replay it. Exact locator steps work independently of the model. Steps using `agent.assert`, `agent.waitFor` or `agent.extract` require a live model on every run.
