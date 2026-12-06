# Store manager dashboard

This Vite app serves the physical store-manager and online-manager roles. The role selects its protected route group. Its browser tests start the backend and Vite stack themselves; install this app's dependencies, the customer storefront dependencies used by staff sign-in, the Admin-panel dependencies used by reviewer-to-requester journeys, and the backend dependencies before running them.

## End-to-end tests

Both test-stack modes use `/__e2e/ready` (204, no body) as the runner's readiness URL, while keeping the browser's app URL unchanged. The endpoint is installed before Vite proxy/base/HTML middleware, after backend readiness and the customer listener are established. This avoids the pinned runner's unread-response Undici crash. `npm run test:readiness` exercises the real Vite stack and installed runner in both modes, including failed-prerequisite startup.

The full manager suite runs each discovered test file in a separate seeded stack. The credential-revocation test also gets its own stack: it intentionally resets the branch manager's password and invalidates saved sessions. A monolithic run leaks those changes into later tests. Staff logins also share a 10-request-per-minute limit by source IP and path, so one large run can exhaust the real throttle. The isolated runner preserves the throttle and security assertions, with a fresh database and shared file-cache directory per invocation.

Run these commands from `frontend/store-manager-dashboard`. The authoritative runner discovers the installed e2e CLI's full inventory, verifies that its disjoint selections cover every business test exactly once, and reconciles that inventory against the actual reports. Session setup dependencies may run repeatedly in fresh stacks and are accounted for separately. Every invocation uses strict replay and zero retries; failed mutations are not retried against dirty fixtures. Remaining invocations still run after a failure, then the command returns an overall failure. Replay recordings in `.e2e/cache/` are preserved.

### Run all isolated manager tests

```sh
npm run test:e2e:ci -- --plan   # inspect the complete selection without starting apps
npm run test:e2e:ci            # execute the same runner used by CI
```

Reports, JUnit, traces, and per-invocation stack logs are retained under `.e2e/ci-isolated/<unique-run>/`, alongside `inventory.json`, `plan.json`, `runs.json`, and `coverage.json`. `E2E_ISOLATED_OUTPUT` may select a new output directory; the runner refuses to replace an existing directory. It creates fresh explicit database paths automatically rather than reusing `E2E_DATABASE_PATH`. Keep those databases and their `.cache` directories for diagnostics. The default action timeout is intentional because screenshot actions can exceed a reduced timeout after page assertions have passed.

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
