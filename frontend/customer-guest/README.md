# Customer site (`customer-guest`)

The Arabic-first storefront for customers and guests (React + Vite). The
[root README](../../README.md#frontend-react--vite) explains how to run it with
the other apps; this file covers the end-to-end tests.

## End-to-end tests

The tests use [TesterArmy e2e](https://e2e.tester.army/docs) with its
Playwright engine (`@e2e-dev/web`). One command seeds a fresh backend, starts
this app against it, runs the tests in Chromium, and stops everything again.

| Path | What it holds |
| --- | --- |
| `e2e.config.ts` | The target (Chromium, this app), how the runner starts the app, and the seeded test account |
| `tests/*.e2e.ts` | The tests |
| `scripts/e2e-stack.js` | What the runner starts: a fresh seeded SQLite database, the Laravel backend, then Vite |
| `.e2e/` | Run output (reports, traces, the app log). Ignored by git, except `.e2e/cache/` |

### What a run does

1. The runner starts `scripts/e2e-stack.js` and gives it a free port for the app.
2. By default the script recreates `backend/database/e2e.sqlite`, then runs
   `php artisan migrate:fresh --seed` on it. Set `E2E_DATABASE_PATH` to a
   fresh, nonexistent path to isolate a run; an existing explicit path is refused. Your own
   `backend/database/database.sqlite` and `backend/.env` are never changed:
   the script passes its database and settings as environment variables,
   which win over `backend/.env`.
3. It starts `php artisan serve` on another free port and waits for `/up`.
4. It starts Vite with `VITE_API_BASE_URL` pointing at that backend.
5. The runner waits for the app, runs the tests, then stops the script, the
   PHP server and Vite together.

Both ports are picked fresh on every run, so your own dev servers on 5173 and
8000 (or the AI gateway on 8000) can keep running.

The customer-cookie transition is an opt-in preview: set
`E2E_CUSTOMER_SESSION_PREVIEW=true` for its isolated E2E stack. To test a built
preview through the shared gateway, build with `VITE_CUSTOMER_SESSION_PREVIEW=true`
and `VITE_API_BASE_URL=''`, then set `E2E_BUILT_DIR` to that build directory.
Outside tests, enable `CUSTOMER_SESSION_ENABLED=true` on the backend and the
matching Vite build flag only on an isolated preview origin. The default remains
the legacy flow until the staff cutover and shared release validation in #102.
The preview's staff sign-in link targets `/staff/login`, which #102 must supply;
it is not yet a usable destination in this staged build.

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
CI=1 npm run test:e2e                   # CI defaults: 1 retry, 1 worker, read-only replay cache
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
