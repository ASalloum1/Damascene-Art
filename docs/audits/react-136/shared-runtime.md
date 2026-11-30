# Cross-app shared frontend runtime audit ledger

**Audit owner:** `shared-runtime`. **Inventory entries:** 17. **Rule review:** 0/17 entries reviewed; all rows are `unreviewed`.

Owns the 12 production files in `frontend/shared/` and five common frontend launcher/proxy/package files. It is separate from the manager dashboard foundation. Preference/login UI is shared across all three apps; staff transport/upload modules are shared by Admin-panel and store-manager-dashboard.

The inventory covers tracked React/JavaScript/TypeScript source, app styles, direct dependency manifests/locks, and relevant runtime/test config. Generated output, installed dependencies, E2E artifacts/caches, and binary fixtures are excluded. The central rubric and baseline are in [README.md](README.md).

## Assigned source, dependency, and config items

| Path | Kind | Consumer(s) | Review status |
| --- | --- | --- | --- |
| `frontend/dev-all.mjs` | JavaScript/TypeScript module | customer-guest, Admin-panel, store-manager-dashboard | unreviewed |
| `frontend/dev-gateway.mjs` | JavaScript/TypeScript module | customer-guest, Admin-panel, store-manager-dashboard | unreviewed |
| `frontend/package-lock.json` | locked dependency graph | customer-guest, Admin-panel, store-manager-dashboard | unreviewed |
| `frontend/package.json` | direct dependency manifest | customer-guest, Admin-panel, store-manager-dashboard | unreviewed |
| `frontend/shared/AuthPreferences.css` | stylesheet | customer-guest, Admin-panel, store-manager-dashboard | unreviewed |
| `frontend/shared/AuthPreferences.jsx` | React component/module | customer-guest, Admin-panel, store-manager-dashboard | unreviewed |
| `frontend/shared/StaffLoginForm.jsx` | React component/module | customer-guest (staff login entry), Admin-panel, store-manager-dashboard | unreviewed |
| `frontend/shared/authPreferences.mjs` | JavaScript/TypeScript module | customer-guest, Admin-panel, store-manager-dashboard | unreviewed |
| `frontend/shared/authPreferencesContext.js` | JavaScript/TypeScript module | customer-guest, Admin-panel, store-manager-dashboard | unreviewed |
| `frontend/shared/browserStaffSession.mjs` | JavaScript/TypeScript module | Admin-panel, store-manager-dashboard | unreviewed |
| `frontend/shared/legacyBrowserCredentials.mjs` | JavaScript/TypeScript module | customer-guest, Admin-panel, store-manager-dashboard | unreviewed |
| `frontend/shared/staffAuth.mjs` | JavaScript/TypeScript module | Admin-panel, store-manager-dashboard | unreviewed |
| `frontend/shared/staffLogin.css` | stylesheet | customer-guest, Admin-panel, store-manager-dashboard | unreviewed |
| `frontend/shared/staffNavigation.mjs` | JavaScript/TypeScript module | Admin-panel, store-manager-dashboard | unreviewed |
| `frontend/shared/staffSession.mjs` | JavaScript/TypeScript module | Admin-panel, store-manager-dashboard | unreviewed |
| `frontend/shared/staffUpload.mjs` | JavaScript/TypeScript module | Admin-panel, store-manager-dashboard | unreviewed |
| `frontend/vite-backend-proxy.mjs` | JavaScript/TypeScript module | customer-guest, Admin-panel, store-manager-dashboard | unreviewed |

## Verification assets owned by this boundary

| Path | Consumer / suite | #138 status |
| --- | --- | --- |
| `frontend/shared/authPreferences.test.mjs` | shared preference regression test | Not run in #138 |

Test assets are listed to preserve the route/test ownership map; they are not counted as source inventory or reported as run.

### Findings

No findings are recorded by #138 because the source-rule audit has not started. Do not treat this as a clean audit.

| Finding status | File:line | Vercel rule | Evidence | Impact | Priority | Disposition | Fix reference | Verification | Blockers |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| — | — | — | — | — | — | — | — | — | — |
