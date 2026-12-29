# Store manager dashboard

This Vite app serves the physical store-manager and online-manager roles. The role selects its protected route group. Its browser tests start the backend and Vite stack themselves; install this app's dependencies, the customer storefront dependencies used by staff sign-in, the Admin-panel dependencies used by reviewer-to-requester journeys, and the backend dependencies before running them.

## End-to-end tests

Both test-stack modes use `/__e2e/ready` (204, no body) as the runner's readiness URL, while keeping the browser's app URL unchanged. The endpoint is installed before Vite proxy/base/HTML middleware, after backend readiness and the customer listener are established. This avoids the pinned runner's unread-response Undici crash. `npm run test:readiness` exercises the real Vite stack and installed runner in both modes, including failed-prerequisite startup.

The full manager suite runs each discovered test file in a separate seeded stack. The credential-revocation test also gets its own stack: it intentionally resets the branch manager's password and invalidates saved sessions. A monolithic run leaks those changes into later tests. Staff logins also share a 10-request-per-minute limit by source IP and path, so one large run can exhaust the real throttle. The isolated runner preserves the throttle and security assertions, with a fresh database and shared file-cache directory per invocation.

Run these commands from `frontend/store-manager-dashboard`. The runner uses the same tag selection for inventory, planning and execution. It reconciles the reports against the selected business tests, each of which must run exactly once. Session setup dependencies may run repeatedly in fresh stacks and are accounted for separately. Both modes use zero retries. Remaining invocations still run after a failure, then the command returns an overall failure.

### Cross-role journeys

Run these separately on a machine with the [demo photo folder](../../docs/demo-shop.md) and the dependencies above. The ordinary suites use their own seeders. From this directory use a new shop folder for each build. Rebuild when changing the apps or starting a new business day.

```sh
export JOURNEY_DIR="$(mktemp -d)/shop"
node scripts/journeys.mjs prepare
node scripts/journeys.mjs order
node scripts/journeys.mjs order --phone
```

Choose `order`, `last`, `transfer`, `cash`, `messages` or `approval`. The additional `branch` check disables and re-enables a branch with forms open, in English dark on the laptop and Arabic with `--phone`. On the shared laptop prefix each browser command with `~/.local/share/damascene-art/e2e-slot.sh`. Preparation builds the three production bundles and a demo database without private names. Each invocation copies that database to a new temporary directory and runs one test with the real PHP API and Reverb, a local scene stand-in and file mail. It uses separate Chromium contexts for concurrent roles, sharing the portal cookies only in the session isolation check.

The command prints the evidence directory. Keep it private along with the matching report and log under `.e2e/`. Screenshots, captured messages and the SQLite file can include shop photos, account links or pairing codes. Never attach the raw artifacts to a public issue.

### CI and laptop replay

CI discovers `tests/` with strict replay and excludes `live-model`. Preserve the recordings in `.e2e/cache/`.
Before pushing a branch, replay only the files that cover the change, one command per file
([commands](../../README.md#before-pushing-a-frontend-change)). The full runner below is for CI and the release run.

```sh
npm run test:e2e:ci -- --plan   # inspect the complete selection without starting apps
npm run test:e2e:ci            # execute the same runner used by CI
npm run test:e2e:ci -- --part 1/3   # only the first of three parts, as each CI machine does
```

CI shares these files out over several machines ([`e2e-parts.mjs`](../e2e-parts.mjs)). Each machine plans the whole suite, checks that plan as above, then runs and reconciles its own part. The required check then reconciles all parts together.

Reports, JUnit, traces, and per-invocation stack logs are retained under `.e2e/ci-isolated/<unique-run>/`, alongside `inventory.json`, `plan.json`, `runs.json`, and `coverage.json`. `E2E_ISOLATED_OUTPUT` may select a new output directory; the runner refuses to replace an existing directory. It creates fresh explicit database paths automatically rather than reusing `E2E_DATABASE_PATH`. Keep those databases and their `.cache` directories for diagnostics. The default action timeout is intentional because screenshot actions can exceed a reduced timeout after page assertions have passed.

### Laptop live tests

For a manager UI change, also run `npm run test:e2e:final` on the clean commit.
Put tagged tests in `tests-live/**/*.e2e.ts` with `tags: ['live-model']` and an
`agent.assert` on the affected screen. The [live config](e2e.live.config.ts)
includes the saved staff session setup. Use those sessions and put any test
that signs out or changes credentials in its own file. Each file gets a fresh
stack, database and cache to keep the login throttle and session boundaries intact.
The live command requires a matching test and leaves strict replay off.

Use `npm run test:e2e:final -- --plan` to inspect selection without replacing
evidence. The actual run refreshes `coverage.json` and one `report.json` per
group in the [final output directory](../e2e-evidence.mjs).
The [push check](../../README.md#before-pushing-a-frontend-change)
reads only groups in that completed run.

### Cross-panel treasury persistence

The opt-in Admin-to-store funding browser check reaches the Admin panel through the stack's same-origin `/admin/` route, so it uses the manager stack's same seeded Laravel process and SQLite database. It performs a direct deposit and funding through the real Admin UI, then signs in as the funded branch manager and verifies the persisted statement, reload, and notification.

```sh
TREASURY_RUN_ID="$(date +%Y%m%d%H%M%S)-$$"
E2E_TREASURY_CROSS_PANEL=true \
E2E_DATABASE_PATH="/tmp/damascene-manager-${TREASURY_RUN_ID}-treasury.sqlite" \
npm exec -- e2e run tests/treasury-cross-panel.e2e.ts --strict-cache --retries 0 --reporter list,junit --output ".e2e/manager-${TREASURY_RUN_ID}-treasury"
```

### Standalone staff-login test

Run the separately configured standalone test with its own database and app-local report directory:

```sh
MANAGER_RUN_ID="$(date +%Y%m%d%H%M%S)-$$"
E2E_DATABASE_PATH="/tmp/damascene-manager-${MANAGER_RUN_ID}-standalone.sqlite" npm exec -- e2e run --config e2e.standalone.config.ts standalone-tests/staff-login.e2e.ts --strict-cache --retries 0 --reporter list,junit --output ".e2e/manager-${MANAGER_RUN_ID}-standalone"
```

In cloud sessions, set `PLAYWRIGHT_BROWSERS_PATH` to the installed browser cache as described in the repository root `AGENTS.md`. Each app's E2E config manages its own PHP and Vite processes.
