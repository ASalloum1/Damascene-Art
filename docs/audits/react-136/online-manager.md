# Online manager role audit ledger

**Audit owner:** `online-manager`. **Inventory entries:** 12. **Rule review:** 12/12 entries reviewed.

Owns only the six online-manager-only page modules and their CSS modules within the shared manager app. The manager shell and shared APIs are consumers, not duplicate inventory entries; cite and coordinate any proposed shell change with `manager-foundation`.

The inventory covers tracked React/JavaScript/TypeScript source, app styles, direct dependency manifests/locks, and relevant runtime/test config. Generated output, installed dependencies, E2E artifacts/caches, and binary fixtures are excluded. The central rubric and baseline are in [README.md](README.md).

## Assigned source, dependency, and config items

| Path | Kind | Consumer(s) | Review status |
| --- | --- | --- | --- |
| `frontend/store-manager-dashboard/src/pages/OnlineManagerProfilePage.jsx` | React component/module | online-manager role in the shared manager dashboard | reviewed |
| `frontend/store-manager-dashboard/src/pages/OnlineManagerProfilePage.module.css` | stylesheet | online-manager role in the shared manager dashboard | reviewed |
| `frontend/store-manager-dashboard/src/pages/OnlineOrdersPage.jsx` | React component/module | online-manager role in the shared manager dashboard | reviewed |
| `frontend/store-manager-dashboard/src/pages/OnlineOrdersPage.module.css` | stylesheet | online-manager role in the shared manager dashboard | reviewed |
| `frontend/store-manager-dashboard/src/pages/OnlineSalesSourcesPage.jsx` | React component/module | online-manager role in the shared manager dashboard | reviewed |
| `frontend/store-manager-dashboard/src/pages/OnlineSalesSourcesPage.module.css` | stylesheet | online-manager role in the shared manager dashboard | reviewed |
| `frontend/store-manager-dashboard/src/pages/ProductRequestsPage.jsx` | React component/module | online-manager role in the shared manager dashboard | reviewed |
| `frontend/store-manager-dashboard/src/pages/ProductRequestsPage.module.css` | stylesheet | online-manager role in the shared manager dashboard | reviewed |
| `frontend/store-manager-dashboard/src/pages/ReturnFollowupsPage.jsx` | React component/module | online-manager role in the shared manager dashboard | reviewed |
| `frontend/store-manager-dashboard/src/pages/ReturnFollowupsPage.module.css` | stylesheet | online-manager role in the shared manager dashboard | reviewed |
| `frontend/store-manager-dashboard/src/pages/ReviewsPage.jsx` | React component/module | online-manager role in the shared manager dashboard | reviewed |
| `frontend/store-manager-dashboard/src/pages/ReviewsPage.module.css` | stylesheet | online-manager role in the shared manager dashboard | reviewed |

## Verification assets owned by this boundary

| Path | Consumer / suite | #138 status |
| --- | --- | --- |
| `frontend/store-manager-dashboard/tests/online-sources.e2e.ts` | online-manager browser flow | Not run in #138 |
| `frontend/store-manager-dashboard/tests/return-followups-loading.e2e.ts` | online-manager return-search loading race regression | Added for #143; red and green runs completed |

Test assets are listed to preserve the route/test ownership map; they are not counted as source inventory or reported as run.

## Verification for #143

- Regression red: the delayed-load case failed at the expected visible loading-status assertion while the current request was pending.
- Regression green: `E2E_DATABASE_PATH=/tmp/damascene-art-spec-136/143/return-followups-green.sqlite npx e2e run tests/return-followups-loading.e2e.ts --reporter list` passed (the new test and staff-session setup).
- Existing role journey: `E2E_DATABASE_PATH=/tmp/damascene-art-spec-136/143/online-sources.sqlite npx e2e run tests/online-sources.e2e.ts --reporter list` passed (online source controls, profile, desktop/mobile RTL).
- Dependent return journey: `E2E_DATABASE_PATH=/tmp/damascene-art-spec-136/143/returns.sqlite npx e2e run tests/returns.e2e.ts --reporter list` passed (customer request, branch inspection/repair, online follow-up).
- `npm run lint` passed with one existing `MarketingScenePage.jsx:296` cleanup warning, matching the #138 manager baseline.
- `npm run build` passed. Vite retained the pre-existing large manager and `react-pdf.browser` chunks warning; no bundle-loading change was made in this page-only fix.
- The E2E files used direct locator and browser-route steps, with no `agent.*` calls and no new recording. The latest `returns.e2e.ts` report records `modelTokens: 0` and `maxModelCallsInStep: 0`; agent replay cache was not used. Existing replay caches were preserved.

### Findings

### Rule review notes

- The five reviewed page modules were checked for data waterfalls, bundle-loading opportunities, request duplication/cancellation, unstable effect dependencies, state derived in effects, repeated work, and long-list rendering. No confirmed issue was found in those files. Profile is a small context read and display; Online Orders has one resource fetch and route-focus effects keyed by primitive navigation inputs; Online Sales Sources uses a `Map` for repeated source lookups; Product Requests guards out-of-order link previews with a per-request sequence; Reviews sorts a copy and derives counts/rating during render.
- `ReturnFollowupsPage.jsx` initially had a confirmed request lifecycle race: its effect aborted a previous search request, but `load()` unconditionally ran `setIsLoading(false)` in `finally` after an `AbortError`; manual refresh and post-close reloads also did not share the active cancellation lifecycle. The delayed browser regression observed the loading status disappear after an earlier search was aborted while the newer request was still pending. The fix now gives all loads a shared latest-request controller, ignores stale data/errors/finalizers, and aborts on effect cleanup.
- All six CSS modules were inspected in full. They use page-level styles/tokens and contain no React data or lifecycle code. `rendering-content-visibility` was considered for the rendered collections, but no demonstrated list-size or rendering cost supports adding it. Server, RSC, hydration, storage, global-listener, passive-scroll and advanced hook rules are inapplicable to these page/style files.
- `ReviewsPage.jsx` renders the whole response, and the backend review service currently returns all review records. Without evidence of a long response or material render cost, this remains a review note rather than a performance finding; no pagination or virtualization is introduced here.

| Finding status | File:line | Vercel rule | Evidence | Impact | Priority | Disposition | Fix reference | Verification | Blockers |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fixed | `frontend/store-manager-dashboard/src/pages/ReturnFollowupsPage.jsx:35-64` (pre-fix; current implementation at 36-66) | React effect cleanup and request lifecycle (ticket criterion; no dedicated Vercel slug) | Red E2E held the current search pending after an earlier search was aborted; the loading status vanished before the current response returned because the aborted request still entered the unconditional `finally`. | Search feedback could present stale return/payment results as current during overlapping requests. | P2 | Each load replaces and aborts the previous request; only the current controller may publish data/error/loading state; effect cleanup aborts its controller. | Fixed in `ReturnFollowupsPage.jsx`; regression at `tests/return-followups-loading.e2e.ts`. | Red: `E2E_DATABASE_PATH=/tmp/damascene-art-spec-136/143/return-followups-red.sqlite npx e2e run tests/return-followups-loading.e2e.ts --reporter list` failed at the expected loading-status assertion. Green: same command with `return-followups-green.sqlite` passed (2 tests including staff-session setup). | none |
