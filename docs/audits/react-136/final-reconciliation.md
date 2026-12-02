# Ticket #144 final reconciliation

**Integrated source checked:** `7c2d55dee391c0d91cbbbad136e97f635830a5e1` on `codex/spec-136-144`. **Date:** 2026-12-01. Ticket #144 changes documentation only; application source and test inputs remained at the checked integration revision.

## Coverage and inventory

The initial #138 inventory contained 477 entries. The final inventory contains 478 because `frontend/customer-guest/src/pages/StripeCheckout.jsx` was split into a deferred module in #140. The final category totals are 436 app source/style files, 12 shared implementation files, 25 app-scoped config/dependency files, and 5 shared frontend runtime/config files.

| Owner ledger | Final source rows | Verification assets | Confirmed findings |
| --- | ---: | ---: | ---: |
| [shared runtime](shared-runtime.md) | 17 | 7 | 1 fixed |
| [customer storefront](customer-storefront.md) | 168 | 21 | 14 fixed |
| [Admin panel](admin-panel.md) | 138 | 15 | 11 fixed |
| [Manager foundation](manager-foundation.md) | 143 | 13 | 7 fixed |
| [Online manager](online-manager.md) | 12 | 2 | 1 fixed |
| **Total** | **478** | **58** | **34 fixed, 0 open** |

I counted the owner rows and checked each path against the integrated tree and Git index: all 478 rows are unique, tracked, and exist. The same check found 58 unique verification assets, all tracked and present: 40 E2E specs, 12 Node test modules, two customer test helpers, and four mounted customer fixtures. No owner overlap or missing inventory path remains.

## Finding reconciliation

All five ledgers report every assigned source/config row reviewed and every finding fixed. The stale #139 shared upload finding is now `fixed`: `frontend/shared/staffUpload.mjs` coalesces bootstrap work within each helper; the Admin API keeps a module helper at `frontend/Admin-panel/src/api/productImagesApi.js:82-98,129-131`, and the manager API keeps its helper at `frontend/store-manager-dashboard/src/api/productImagesApi.js:49-59,122-123`. Shared XHR tests passed 8/8, the Admin exported API regression passed 2/2, and the manager browser regression verified two uploads with one CSRF bootstrap. Per-request progress and abort signals and live cookie/identity callbacks remain; there is no global or cross-app session coalescing.

The historical #139 graph-lock note describes a recovered watcher refresh, not a remaining graph blocker. The final #144 graph was refreshed and verified below. No source deletion or new dead-code classification was made; dormant candidates remain with #145. Customer cancellation checks establish client-side cancellation and response isolation only; they do not claim that the backend stops an already-started generation job or that aborted requests should be deduplicated. Live AI-service quality remains tracked by #146; these checks do not establish it.

## Integrated checks

The dependency installs for all three frontends and the backend completed successfully (`npm ci --no-audit --no-fund` in each app and `composer install --no-interaction --prefer-dist --no-progress`). No tracked lockfile changed. Detailed command/result notes are in `/tmp/damascene-art-spec-136/144/parent-checks.md`.

| Check | Result |
| --- | --- |
| Customer `npm run lint` | Pass; 0 errors, 3 existing warnings. |
| Admin `npm run lint` | Pass; 0 errors, 2 existing warnings. |
| Manager `npm run lint` | Pass; 0 errors, 1 existing warning. |
| Customer `npm run build` | Pass; entry 222.90 kB (71.82 kB gzip). |
| Admin `npm run build` | Pass; entry 229.01 kB (73.29 kB gzip); existing deferred PDF chunk warning. |
| Manager `npm run build` | Pass; entry 227.92 kB (72.73 kB gzip); existing deferred PDF chunk warning. |
| Explicit shared-source ESLint | Pass with zero warnings using `frontend/customer-guest/node_modules/.bin/eslint --config frontend/customer-guest/eslint.config.js frontend/shared` from repository root. |
| Shared, API, session, and customer/admin Node tests | Pass, 49/49, 0 skipped using `node --test frontend/shared/*.test.mjs frontend/tests/*.test.mjs frontend/customer-guest/tests/*.test.mjs frontend/Admin-panel/tests/*.test.mjs` from repository root. |

Logs for the six app lint/build checks, shared lint, and Node tests are under `/tmp/damascene-art-spec-136/144/` with filenames `customer-lint.log`, `customer-build.log`, `admin-lint.log`, `admin-build.log`, `manager-lint.log`, `manager-build.log`, `shared-lint.log`, and `node-tests.log`. The one PDF chunk warning in Admin and Manager is recorded in the owner ledgers; no new warning or source change was introduced by #144.

## Integrated E2E checks

All app E2E runs used `--strict-cache --retries 0`, fresh SQLite database paths, and reports written within the owning app. Manager batch commands are authoritative in [the manager dashboard README](../../../frontend/store-manager-dashboard/README.md#end-to-end-tests). That split is necessary because the production staff-login limiter allows 10 requests per minute per source IP and request path; the manager roles share that path. Two historical monolithic attempts ended 21/22 with HTTP 429 on the second product login. No monolithic manager pass is claimed, and the production throttle and assertions were not changed.

| App / group | Integrated result |
| --- | --- |
| Customer full suite | 33/34 passed on the initial run. The only failure was `tests/customer-session.e2e.ts:86`, at the final screenshot call `tests/customer-session.e2e.ts:101` (`customer-login-en-dark-mobile`), which timed out at 4.8s under the explicit 5s action timeout. Login, language, appearance, and page assertions had passed. Trace: `frontend/customer-guest/.e2e/integrated-144/results/customer-session-customer-login-supports-english-72e6ce7a4f88c292/trace.md`. The targeted retry with the configured default timeout passed 1/1; combined coverage is 34/34 unique tests, with no assertion changes. |
| Admin full suite | 19/19 passed across 13 files in 256.30s. No test contains `agent.*` steps. |
| Manager batch A | Initial reduced-timeout run passed 5/7. `online manager sends and branch manager confirms actual cash with a later receipt on the same settlement` (`branch-settlements.e2e.ts:202`) and `online dashboard opens its incoming allocation and omits branch-only dispatch tasks` (`dashboards.e2e.ts:66`) timed out only at their final screenshots, at 4.8s under the 5s override. The traces show no failed business assertion. A targeted retry of setup plus those two tests passed 3/3 with the configured default timeout; the six unique batch A business tests are covered and passed. |
| Manager batch B | 5/5 passed (setup plus four business tests) with the configured default timeout. |
| Manager batch C | 5/5 passed (setup plus four business tests) with the configured default timeout. |
| Manager batch D | 8/8 passed (setup plus seven staff-session tests) with the configured default timeout. |
| Manager standalone staff-login | 3/3 passed with the configured default timeout. |

The manager batches cover all 21 unique manager business test declarations; the two failed batch A cases were repeated after the initial screenshot timeout. Setup was exercised in each fresh batch stack and repeated in the targeted A retry. The reduced-timeout screenshot failures are retained in the initial reports and were resolved by running only those failed cases with the configured timeout, not by changing test assertions. Full Admin, Customer, and Manager reports are in the app-local `.e2e/integrated-144*` directories. Logs for the customer retry and manager runs are `/tmp/damascene-art-spec-136/144/customer-login-retry.log`, `manager-a-failed-cases.log`, `manager-b-retry.log`, `manager-c.log`, `manager-d.log`, and `manager-standalone.log`.

The initial Admin attempt used an output directory outside the app and stopped at configuration validation; the corrected in-app report path passed. The first default-sandbox Manager B attempt stopped before tests because the sandbox denied binding `127.0.0.1`; the same batch then passed with narrow loopback escalation. Neither startup-only failure is a test failure.

## #136 final-review correction

This report's original sections above remain the #144 snapshot at integrated source `7c2d55dee391c0d91cbbbad136e97f635830a5e1`. A subsequent final review against `46a68222044637c0beafaf2b3c65fc68fd5b6c18` found a regression in the already-counted Admin order-status optimization and one new marketing-scene identity finding across Admin and manager flows. The tab contract correction is not a second Admin finding. The scene finding is counted once in the manager-foundation ledger; the Admin ledger records its direct consumer without duplicating the count. The 478-row inventory is unchanged.

| Owner | #144 snapshot | Current unique findings | Open |
| --- | ---: | ---: | ---: |
| shared runtime | 1 fixed | 1 fixed | 0 |
| customer storefront | 14 fixed | 14 fixed | 0 |
| Admin panel | 11 fixed | 11 fixed | 0 |
| Manager foundation | 7 fixed | 8 fixed | 0 |
| Online manager | 1 fixed | 1 fixed | 0 |
| **Total** | **34 fixed** | **35 fixed** | **0** |

The Admin fix restores `id: status.value`. The existing orders/reviews journey now checks `aria-selected` and status filtering; the original finding's RED reproduced the seeded order disappearing under the New tab, and the final strict-cache run passed setup plus journey (2/2). The same journey adds a synthetic held-success test for Admin direct scene generation. With the Admin guard temporarily absent, the response released after changing product produced a stale image; the final guarded run passed.

The unique scene finding covers the branch request and manager-direct consumers in the shared manager page and the Admin direct consumer. Request/product selection changes and unmount invalidate ownership; per-operation tokens guard results, errors, and `finally`. The direct save path still uses the returned scene ID. The manager's final strict-cache journey passed 1/1, including branch stale-error and stale-success cases, real local-stack persistence and online approval, direct stale-error switching products, direct stale success after clearing the selection, and generation/save through the local mocked scene service. The manager test's stale-error RED observed the old request's alert after the new request was selected. No real AI or paid generation service was used, and no server-side job cancellation or cost avoidance is claimed.

Final checks on the fix branch: Admin and Manager lint each passed with zero errors and their existing 2/1 warnings; builds passed at 229.01 kB / 73.29 kB gzip and 227.92 kB / 72.73 kB gzip respectively, with existing deferred PDF chunk warnings. Final E2E reruns after bounding route handshakes passed Admin setup + journey 2/2 and Manager journey 1/1. The task-owned Graphify watcher refreshed to 6,904 nodes / 16,885 edges and was stopped cleanly; final explicit update after the last test edit checked 861 code files, re-extracted 480, and found no topology change. The exact commands, fresh database paths, RED/GREEN runs, and the two preserved independent review reports are recorded in `/tmp/damascene-art-spec-136/review-fixes/final-reconciliation.md`. The optional P3 suggestion for a generic request-lifecycle hook was not actioned: the distinct selection/save/unmount lifecycles do not establish a useful shared abstraction. No backend cancellation or generation-quality issue is inferred from these UI checks.

### Replay and model usage

Every final E2E report records `modelTokens: 0` and `maxModelCallsInStep: 0`. Admin and Manager specs contain no `agent.*` calls, so they used no live model or replay. The Customer Shop `agent.act` ran under strict cache from the existing recording; the full run and targeted retry both report zero model calls. Customer cache SHA256 remained `116a5d9d10e10945ed524eead66bb13bf1bd744e692cb835a3ddf5df5d180859`; strict-cache runs did not write or replace cache entries. Admin and Manager cache directories were absent at the start and no recordings were added.

## Documentation and graph

The central [inventory README](README.md) now distinguishes the original 477-row baseline from the final 478-row inventory, lists all owner/test-asset counts, and links this report. The shared ledger's stale `open` status and caller-pending narrative are corrected. The manager dashboard README now documents the four fresh-database batches and standalone command; root `AGENTS.md` points to that setup note.

Graphify was installed in the task worktree's isolated Python 3.12 environment. The owned watcher (session 10215, PID 1366183) was stopped with Ctrl+C. After the final documentation edit, `env -u GRAPHIFY_OUT .venv/graphify/bin/graphify update .` exited 0: it checked 861 code files, re-extracted 480, reported 84 files with no symbols, and found no topology changes. The watcher had emitted a watchdog inotify-overflow warning while reconciling the dependency-heavy tree; the explicit final refresh completed successfully. The graph was used for orientation only; conclusions were checked against source. No semantic/LLM extraction was used.
