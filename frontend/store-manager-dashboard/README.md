# Store manager dashboard

This Vite app serves the physical store-manager and online-manager roles. The role selects its protected route group. Its browser tests start the backend and Vite stack themselves; install this app's dependencies, the customer storefront dependencies used by staff sign-in, and the backend dependencies before running them.

## End-to-end tests

The full manager suite is split into four sequential batches. `backend/app/Providers/AppServiceProvider.php` configures staff login for 10 requests per minute by source IP and request path, and both roles use the same login endpoint. Two monolithic suite attempts reached 21/22 tests because the second role's login received HTTP 429. Each batch starts a fresh seeded database, resetting the database-backed limiter between batches while retaining every test assertion and the production throttle.

Run these commands from `frontend/store-manager-dashboard`. Each command uses a fresh database path and stores its report under this app's `.e2e/` directory. The timestamp and shell process ID make one invocation's paths unique. Run batches in order and allow each stack to stop before starting the next.

### Run all manager batches

```sh
set -e
MANAGER_RUN_ID="$(date +%Y%m%d%H%M%S)-$$"

E2E_DATABASE_PATH="/tmp/damascene-manager-${MANAGER_RUN_ID}-a.sqlite" npm exec -- e2e run tests/branch-settlements.e2e.ts tests/dashboards.e2e.ts tests/expenses-vendors.e2e.ts tests/financial-reports.e2e.ts tests/online-sources.e2e.ts --strict-cache --retries 0 --reporter list,junit --output ".e2e/manager-${MANAGER_RUN_ID}-a"

E2E_DATABASE_PATH="/tmp/damascene-manager-${MANAGER_RUN_ID}-b.sqlite" npm exec -- e2e run tests/order-fulfillment.e2e.ts tests/pos-sales.e2e.ts tests/product-marketing-scenes.e2e.ts tests/stock-transfers.e2e.ts --strict-cache --retries 0 --reporter list,junit --output ".e2e/manager-${MANAGER_RUN_ID}-b"

E2E_DATABASE_PATH="/tmp/damascene-manager-${MANAGER_RUN_ID}-c.sqlite" npm exec -- e2e run tests/products.e2e.ts tests/return-followups-loading.e2e.ts tests/returns.e2e.ts --strict-cache --retries 0 --reporter list,junit --output ".e2e/manager-${MANAGER_RUN_ID}-c"

E2E_DATABASE_PATH="/tmp/damascene-manager-${MANAGER_RUN_ID}-d.sqlite" npm exec -- e2e run tests/staff-session.e2e.ts --strict-cache --retries 0 --reporter list,junit --output ".e2e/manager-${MANAGER_RUN_ID}-d"
```

The four batches cover all 21 unique manager business tests; the shared staff-session setup runs once in each fresh stack. The default action timeout is intentional because screenshot actions can exceed a reduced timeout after page assertions have passed.

### Cross-panel treasury persistence

The Admin-to-store funding browser check starts the Admin Vite server only for this opt-in run. It uses the manager stack's same seeded Laravel process and SQLite database, performs a direct deposit and funding through the real Admin UI, then signs in as the funded branch manager and verifies the persisted statement, reload, and notification.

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
