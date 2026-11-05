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
2. The script deletes `backend/database/e2e.sqlite`, then runs
   `php artisan migrate:fresh --seed` on it. Your own
   `backend/database/database.sqlite` and `backend/.env` are never changed:
   the script passes its database and settings as environment variables,
   which win over `backend/.env`.
3. It starts `php artisan serve` on another free port and waits for `/up`.
4. It starts Vite with `VITE_API_BASE_URL` pointing at that backend.
5. The runner waits for the app, runs the tests, then stops the script, the
   PHP server and Vite together.

Both ports are picked fresh on every run, so your own dev servers on 5173 and
8000 (or the AI gateway on 8000) can keep running.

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

### Adding agent steps later (ChatGPT Plus)

Today every step is an exact locator action or assertion, so the suite needs
no model and runs the same in CI and in cloud sessions. To add `agent.*`
steps, sign in with your ChatGPT Plus subscription on the laptop:

1. Install the model packages:

   ```bash
   npm install --save-dev ai@^7 @ai-sdk/openai@^4
   ```

2. Give `e2e.config.ts` a default agent:

   ```ts
   import { chatgpt } from 'e2e/oauth/chatgpt';

   export default {
     // ...targets and credentials as they are...
     agents: {
       default: {
         model: chatgpt('gpt-6-luna'),
         system: 'You are a thorough QA agent. Verify every outcome on screen.',
       },
     },
   } satisfies E2EConfig;
   ```

3. Sign in once. A browser opens for the ChatGPT login (add `--device` to
   use a device code instead). The login is saved in
   `~/.config/e2e/oauth.json` on that machine only.

   ```bash
   npx e2e login openai
   npx e2e models openai   # lists the model ids your plan can use
   ```

4. Write the steps: one goal per `agent.act`, each followed by an exact
   `expect` that checks its outcome. Run the test on the laptop. A passing
   `agent.act` with a check is recorded in `.e2e/cache/`.
5. Commit `.e2e/cache/` with the test. CI and cloud sessions replay the
   recorded steps without any model call; CI only reads that cache and never
   writes it.

Two limits to plan around:

- `agent.assert`, `agent.waitFor` and `agent.extract` ask the model on every
  run, so they cannot run in CI or in a cloud session. Tag the tests that use
  them and leave the tag out of the CI run (`--exclude-tag <tag>`).
- When the UI changes and a recorded step no longer replays, the run hands
  the step to the model, which CI does not have. Rerun the test on the laptop
  to record it again, and commit the updated cache.
