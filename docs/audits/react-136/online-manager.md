# Online manager role audit ledger

**Audit owner:** `online-manager`. **Inventory entries:** 12. **Rule review:** 0/12 entries reviewed; all rows are `unreviewed`.

Owns only the six online-manager-only page modules and their CSS modules within the shared manager app. The manager shell and shared APIs are consumers, not duplicate inventory entries; cite and coordinate any proposed shell change with `manager-foundation`.

The inventory covers tracked React/JavaScript/TypeScript source, app styles, direct dependency manifests/locks, and relevant runtime/test config. Generated output, installed dependencies, E2E artifacts/caches, and binary fixtures are excluded. The central rubric and baseline are in [README.md](README.md).

## Assigned source, dependency, and config items

| Path | Kind | Consumer(s) | Review status |
| --- | --- | --- | --- |
| `frontend/store-manager-dashboard/src/pages/OnlineManagerProfilePage.jsx` | React component/module | online-manager role in the shared manager dashboard | unreviewed |
| `frontend/store-manager-dashboard/src/pages/OnlineManagerProfilePage.module.css` | stylesheet | online-manager role in the shared manager dashboard | unreviewed |
| `frontend/store-manager-dashboard/src/pages/OnlineOrdersPage.jsx` | React component/module | online-manager role in the shared manager dashboard | unreviewed |
| `frontend/store-manager-dashboard/src/pages/OnlineOrdersPage.module.css` | stylesheet | online-manager role in the shared manager dashboard | unreviewed |
| `frontend/store-manager-dashboard/src/pages/OnlineSalesSourcesPage.jsx` | React component/module | online-manager role in the shared manager dashboard | unreviewed |
| `frontend/store-manager-dashboard/src/pages/OnlineSalesSourcesPage.module.css` | stylesheet | online-manager role in the shared manager dashboard | unreviewed |
| `frontend/store-manager-dashboard/src/pages/ProductRequestsPage.jsx` | React component/module | online-manager role in the shared manager dashboard | unreviewed |
| `frontend/store-manager-dashboard/src/pages/ProductRequestsPage.module.css` | stylesheet | online-manager role in the shared manager dashboard | unreviewed |
| `frontend/store-manager-dashboard/src/pages/ReturnFollowupsPage.jsx` | React component/module | online-manager role in the shared manager dashboard | unreviewed |
| `frontend/store-manager-dashboard/src/pages/ReturnFollowupsPage.module.css` | stylesheet | online-manager role in the shared manager dashboard | unreviewed |
| `frontend/store-manager-dashboard/src/pages/ReviewsPage.jsx` | React component/module | online-manager role in the shared manager dashboard | unreviewed |
| `frontend/store-manager-dashboard/src/pages/ReviewsPage.module.css` | stylesheet | online-manager role in the shared manager dashboard | unreviewed |

## Verification assets owned by this boundary

| Path | Consumer / suite | #138 status |
| --- | --- | --- |
| `frontend/store-manager-dashboard/tests/online-sources.e2e.ts` | online-manager browser flow | Not run in #138 |

Test assets are listed to preserve the route/test ownership map; they are not counted as source inventory or reported as run.

### Findings

No findings are recorded by #138 because the source-rule audit has not started. Do not treat this as a clean audit.

| Finding status | File:line | Vercel rule | Evidence | Impact | Priority | Disposition | Fix reference | Verification | Blockers |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| — | — | — | — | — | — | — | — | — | — |
