# Cross-app shared frontend runtime audit ledger

**Audit owner:** `shared-runtime`. **Inventory entries:** 17. **Rule review:** 17/17 entries reviewed in full on 2026-11-30.

Owns the 12 production files in `frontend/shared/` and five common frontend launcher/proxy/package files. It is separate from the manager dashboard foundation. Preference/login UI is shared across all three apps; staff transport/upload modules are shared by Admin-panel and store-manager-dashboard.

The inventory covers tracked React/JavaScript/TypeScript source, app styles, direct dependency manifests/locks, and relevant runtime/test config. Generated output, installed dependencies, E2E artifacts/caches, and binary fixtures are excluded. The central rubric and baseline are in [README.md](README.md).

## Assigned source, dependency, and config items

| Path | Kind | Consumer(s) | Review status | Rule review disposition and evidence |
| --- | --- | --- | --- |
| `frontend/dev-all.mjs` | JavaScript/TypeScript module | customer-guest, Admin-panel, store-manager-dashboard | reviewed | Development process launcher; starts independent jobs without awaiting one before starting the next and shuts down process groups. React rendering, fetching, state, bundle, and server-component rules do not apply. |
| `frontend/dev-gateway.mjs` | JavaScript/TypeScript module | customer-guest, Admin-panel, store-manager-dashboard | reviewed | Development HTTP/WebSocket proxy, not a React module. It streams request/response bodies, handles disconnects, and has a gateway regression test. React performance categories do not apply. |
| `frontend/package-lock.json` | locked dependency graph | customer-guest, Admin-panel, store-manager-dashboard | reviewed | Locks only the root `concurrently` development tool and its transitive dependencies; it is not shipped in app bundles and introduces no React runtime dependency. |
| `frontend/package.json` | direct dependency manifest | customer-guest, Admin-panel, store-manager-dashboard | reviewed | Declares launcher scripts and `concurrently` as a development dependency only; no app runtime or React dependencies. |
| `frontend/shared/AuthPreferences.css` | stylesheet | customer-guest, Admin-panel, store-manager-dashboard | reviewed | Static preference-control styles use existing theme tokens and logical spacing/text alignment. No long-list, animation, or React rendering behavior is present. |
| `frontend/shared/AuthPreferences.jsx` | React component/module | customer-guest, Admin-panel, store-manager-dashboard | reviewed | Uses lazy `useState` initialization, derives language during render, and memoizes the context value with a stable callback. No effect-driven derived state or expensive render work. |
| `frontend/shared/StaffLoginForm.jsx` | React component/module | customer-guest (staff login entry), Admin-panel, store-manager-dashboard | reviewed | Uses the shared external-store snapshot; derives status from current identity; cancels the role-home probe on effect cleanup and checks identity before navigation. Session checks coalesce in `staffAuth.mjs`. Static login UI has no heavy imports. |
| `frontend/shared/authPreferences.mjs` | JavaScript/TypeScript module | customer-guest, Admin-panel, store-manager-dashboard | reviewed | Storage keys are versioned and scoped by customer/staff; accepted values are validated and storage access is guarded. Reads occur only during provider initialization; no repeated hot-path storage work. |
| `frontend/shared/authPreferencesContext.js` | JavaScript/TypeScript module | customer-guest, Admin-panel, store-manager-dashboard | reviewed | Context and hook only; no duplicated state, subscriptions, effects, or render work. |
| `frontend/shared/browserStaffSession.mjs` | JavaScript/TypeScript module | Admin-panel, store-manager-dashboard | reviewed | Creates one staff-session singleton per app module and registers storage/focus/visibility/pageshow listeners once. Listeners call the coalescing `check()` API; the persisted-page restore hides the root until the check settles. |
| `frontend/shared/legacyBrowserCredentials.mjs` | JavaScript/TypeScript module | customer-guest, Admin-panel, store-manager-dashboard | reviewed | Startup cleanup removes only the two legacy credential keys and catches denied storage access. It does not read or copy credentials. |
| `frontend/shared/staffAuth.mjs` | JavaScript/TypeScript module | Admin-panel, store-manager-dashboard | reviewed | `check()` coalesces with `pendingCheck`; revision/generation guards prevent stale login/check responses from replacing newer identity. Protected 401 clears only staff state, while session checks preserve 403 and network-unavailable distinctions. |
| `frontend/shared/staffLogin.css` | stylesheet | customer-guest, Admin-panel, store-manager-dashboard | reviewed | Static login styles use existing tokens and visible focus outlines. No React performance rule applies to the stylesheet. |
| `frontend/shared/staffNavigation.mjs` | JavaScript/TypeScript module | Admin-panel, store-manager-dashboard | reviewed | Performs a small synchronous role/path selection and same-origin `next` validation; no repeated lookup or async work. |
| `frontend/shared/staffSession.mjs` | JavaScript/TypeScript module | Admin-panel, store-manager-dashboard | reviewed | Same-origin API validation, scoped CSRF, credential inclusion, authorization-header removal, abort checks, and same-identity 419 retry were source-checked. Bootstrap coalesces within a client; the upload-helper lifetime issue is recorded below. |
| `frontend/shared/staffUpload.mjs` | JavaScript/TypeScript module | Admin-panel, store-manager-dashboard | reviewed | Upload requests use one client per helper so concurrent calls through that helper share the CSRF bootstrap promise. Progress callbacks are carried per request, and each request keeps its own abort signal. Regression evidence is in the added shared upload tests. |
| `frontend/vite-backend-proxy.mjs` | JavaScript/TypeScript module | customer-guest, Admin-panel, store-manager-dashboard | reviewed | Development proxy configuration only; maps API prefixes and removes caller-supplied forwarded headers before setting proxy values. It is not included in React bundles. |

The review considered all eight categories in the central rubric for each applicable module: `async-*`, `bundle-*`, `server-*` (not applicable), `client-*`, `rerender-*`, `rendering-*`, `js-*`, and `advanced-*`. RSC and hydration rules are not applicable to these client-only Vite apps. Launcher, proxy, manifest, lockfile, and stylesheet rows have explicit non-React dispositions above. Source conclusions were checked in the complete files and at their call sites; Graphify was used only to locate likely shared paths.

## Verification assets owned by this boundary

| Path | Consumer / suite | #138 status / #139 verification |
| --- | --- | --- |
| `frontend/shared/authPreferences.test.mjs` | shared preference regression test | Not run in #138; passed in the #139 shared unit run. |
| `frontend/tests/dev-gateway.test.mjs` | shared development gateway | Not listed in the #138 shared row; passed in the #139 shared unit run. |
| `frontend/tests/legacy-browser-credentials.test.mjs` | shared legacy credential cleanup | Not listed in the #138 shared row; passed in the #139 shared unit run. |
| `frontend/tests/staff-auth.test.mjs` | shared staff session lifecycle | Not listed in the #138 shared row; passed in the #139 shared unit run. |
| `frontend/tests/staff-http.test.mjs` | shared staff HTTP client | Not listed in the #138 shared row; passed in the #139 shared unit run. |
| `frontend/tests/staff-navigation.test.mjs` | shared staff navigation | Not listed in the #138 shared row; passed in the #139 shared unit run. |
| `frontend/tests/staff-xhr.test.mjs` | shared staff upload transport | Not listed in the #138 shared row; 5 prior checks and 3 new concurrency/isolation checks passed in the #139 focused run. |

The #138 central verification-asset count lists only one `shared-runtime` asset; this ledger now accounts for all seven tracked shared tests. Central count reconciliation remains assigned to #144.

## #139 verification

- Shared unit tests: `node --test frontend/tests/*.test.mjs frontend/shared/authPreferences.test.mjs`, 30/30 passed. The focused red phase showed 2 bootstrap calls for 2 parallel uploads both with a missing CSRF cookie and after concurrent 419 responses; after the fix, `frontend/tests/staff-xhr.test.mjs` passed 8/8, including independent progress callbacks and abort signals.
- App lint and builds: `npm run lint` and `npm run build` passed for customer-guest, Admin-panel, and store-manager-dashboard. Warnings and bundle sizes match the #138 baseline. Explicit shared lint passed with `frontend/customer-guest/node_modules/.bin/eslint --config frontend/customer-guest/eslint.config.js frontend/shared`.
- E2E: Admin staff-session 5/5 passed; manager staff-session 7/7 passed. The customer session-isolation file passed 6/7 on both full-file runs; its cross-portal logout test failed at `app.open('/')` with `net::ERR_ABORTED` after the expected admin-login redirect to `/admin/`. That test passed 1/1 when selected alone. The customer app does not import `staffUpload.mjs`, so this is not a regression from the shared upload change; #140 owns the test sequencing follow-up. No assertions or replay recordings were changed.
- E2E reports contained zero `agent.*` steps and zero cache steps. The configured model was not called; there were no replay hits or writes. The task E2E logs and reports are under `/tmp/damascene-art-spec-136/139/` and the app-local ignored `.e2e/ticket-139-*` directories.
- Graphify was initialized and queried in this worktree. After the code fix, the task-owned watcher reported a successful rebuild with 6,796 nodes, 16,746 edges, and 354 communities, then stopped. A separate `graphify update .` attempt could not create `graphify-out/.rebuild.lock` because the worktree filesystem was read-only; the watcher had already refreshed the graph after the source edit. No semantic/LLM extraction was used.

Test assets are listed to preserve the route/test ownership map; they are not counted as source inventory or reported as run.

### Findings

#139 confirmed duplicate CSRF bootstraps for concurrent staff uploads. The shared transport now coalesces bootstrap work for requests through the same upload helper. Both consuming API modules still create a new helper inside each upload call, so the end-to-end behavior remains open until the Admin-panel (#141) and manager dashboard (#142) callers reuse their helper. This preserves per-client session isolation and requires live cookie and identity callbacks.

| Finding status | File:line | Vercel rule | Evidence | Impact | Priority | Disposition | Fix reference | Verification | Blockers |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `open` (cross-owner caller follow-up) | `frontend/shared/staffUpload.mjs:5-45`; `frontend/Admin-panel/src/api/productImagesApi.js:110-121`; `frontend/store-manager-dashboard/src/api/productImagesApi.js:110-121` | `client-swr-dedup` | Red run: two concurrent uploads with no CSRF cookie caused two bootstrap requests; two concurrent 419 responses also caused two bootstrap requests (`/tmp/damascene-art-spec-136/139/staff-xhr-red.log`). Each app API creates `createStaffUpload()` inside its upload function, while `createStaffClient()` owns the `bootstrapPending` promise. | Duplicate same-session CSRF requests during concurrent image uploads. | P2 | Shared primitive fixed in #139 by keeping one client per helper and carrying progress callbacks per request. Caller reuse is pending in ticket owners #141 (Admin-panel) and #142 (manager dashboard); don't introduce cross-client/global coalescing. | `frontend/shared/staffUpload.mjs` and regression tests in `frontend/tests/staff-xhr.test.mjs`; app caller fixes remain assigned to #141/#142. | Red reproduction; focused upload tests 8/8 and all shared tests 30/30 pass. End-to-end caller verification remains pending those owners. | #141/#142 must hoist/reuse helpers and verify their upload paths while preserving per-request progress/abort and live cookie/identity callbacks. |
