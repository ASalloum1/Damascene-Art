# React audit inventory and baseline

**Issue:** #138 under #136. **Initial baseline revision:** `55df48afbaad5f19767213c70f37243fbed29009` (`codex/spec-136` and `codex/spec-136-138` at start). **Initial date:** 2026-11-30. **Final reconciliation:** [#144 report](final-reconciliation.md), checked against integrated source `7c2d55dee391c0d91cbbbad136e97f635830a5e1`.

## Completion state

At #138 creation, the 477-row inventory was complete but unreviewed; that historical baseline did not claim a React audit pass. Tickets #138–#143 completed the review and fixes, and #144 reconciled the result at its checked revision: all 478 final source, dependency, and runtime/config entries were reviewed, with 34 recorded findings fixed. The subsequent #136 final review found one regression in the existing Admin order-status optimization and one previously missed marketing-scene identity race across Admin and manager pages. Both are fixed and verified on `codex/spec-136-review-fixes`; the tab regression corrects an existing finding, while the cross-owner scene issue counts once in the manager-foundation ledger. **Current reconciled state: 478 reviewed entries, 35 unique findings fixed, 0 open.** The original #144 snapshot and post-review evidence are retained in the [final reconciliation report](final-reconciliation.md).

The five owner ledgers are the write boundaries for later audit sessions:

| Audit owner | #138 initial rows | #144 final rows | Assigned ledger | Boundary |
| --- | ---: | ---: | --- | --- |
| Cross-app shared runtime | 17 | 17 | [shared-runtime.md](shared-runtime.md) | `frontend/shared/` and the common frontend launch/proxy files. |
| Customer storefront | 167 | 168 | [customer-storefront.md](customer-storefront.md) | Customer Vite app source, direct dependencies, and app config. |
| Admin panel | 138 | 138 | [admin-panel.md](admin-panel.md) | Admin Vite app source, direct dependencies, and app config. |
| Manager dashboard foundation | 143 | 143 | [manager-foundation.md](manager-foundation.md) | Shared manager shell, physical-store role code, direct dependencies, and app config. |
| Online manager role | 12 | 12 | [online-manager.md](online-manager.md) | Six online-only page modules and their styles within the shared manager app. |
| **Total** | **477** | **478** |  | Final categories: 436 app source/style files + 12 shared implementation files + 25 app-scoped config/dependency files + 5 shared frontend runtime/config files. |

Each inventory row has exactly one owner and names its consuming package or role. The owner ledgers keep future parallel edits in separate files. Test files are listed separately as verification assets, not counted as React rule-audit source.

## Scope and audit boundaries

Included: tracked JavaScript/TypeScript React modules and CSS under the three apps' `src/` trees; `frontend/shared/` implementation; direct dependency manifests and lockfiles; app HTML, Vite, lint, environment, and E2E stack configuration; and the shared frontend launcher/proxy modules. The full dependencies are the individual lockfiles, not installed `node_modules`.

Excluded from the source inventory: installed dependencies, `dist/` output, generated reports/artifacts, E2E caches, binary fixtures/assets, `docs/design-references/`, Laravel, AI services, and unrelated documentation. Existing generated or historical audit reports are not source files. Tests and test helpers are indexed under each owner for regression planning.

The three Vite apps have separate packages and lockfiles. `frontend/shared/` is imported directly, without its own package. Its React preference/login UI is consumed by all three apps; staff session and upload modules are consumed by Admin-panel and the manager dashboard. Those files have one shared owner, while consumer packages are recorded per row. Duplicated files that live inside different app trees remain separately owned.

The manager dashboard is one package with two role-selected route groups. The foundation owner holds `App.jsx`, `menuData.js`, auth context, common APIs, shell components, app config, and physical-store role pages. The online-manager owner holds only the six online-only page modules and their module styles. `App.jsx`, `menuData.js`, and shared API/context modules remain owned by the foundation ledger even though online-manager consumes them. The online-specific owner must cite those consumers and coordinate any necessary shared-shell change with the foundation owner; do not duplicate ownership.

## #126 prerequisite: source integration verified

The base is merge commit `55df48afbaad5f19767213c70f37243fbed29009`, whose subject is “Merge pull request #137 … #126”; its second parent is `c8f1d34c6e014dadfdc39f1afe7a93b78b9893d0` on `codex/spec-126`. The merge diff includes the customer and staff frontend session transports, login/session UI, scoped-session tests, and [ADR 0014](../../../decisions/0014-scoped-browser-sessions.md). This confirms the prerequisite from Git and current source, independent of issue state.

Current source evidence:

- [customerSession.js](../../../frontend/customer-guest/src/api/customerSession.js#L18) selects `XSRF-CUSTOMER`, bootstraps `/sanctum/customers/csrf-cookie`, and sends same-origin requests with `credentials: 'include'`; its protected retry rechecks customer identity.
- [customerAuth.js](../../../frontend/customer-guest/src/api/customerAuth.js#L42) supplies the customer cookie client and rejects `Authorization` headers.
- [staffSession.mjs](../../../frontend/shared/staffSession.mjs#L18) selects `XSRF-STAFF`, bootstraps `/sanctum/staff/csrf-cookie`, deletes `Authorization`, and sends requests with `credentials: 'include'`.
- [staffAuth.mjs](../../../frontend/shared/staffAuth.mjs#L65) uses `/api/staff/login` and `/api/staff/logout` through that scoped client.
- Existing source-level evidence includes `customer-guest/tests/customer-http.test.mjs`, `customer-guest/tests/customer-session.e2e.ts`, `Admin-panel/tests/staff-session.e2e.ts`, and `store-manager-dashboard/tests/staff-session.e2e.ts`. These tests were not run as part of #138.

## Dependency inventory

These manifests declare each app's direct package ranges; their locked transitive graphs are owned by the same audit ledger. Shared source has no separate dependency manifest and is compiled with each consuming Vite app.

| Manifest | Runtime dependencies | Development dependencies |
| --- | --- | --- |
| `frontend/customer-guest/package.json` | @stripe/react-stripe-js ^6.3.0, @stripe/stripe-js ^9.4.0, lucide-react ^1.7.0, react ^19.2.4, react-dom ^19.2.4 | @ai-sdk/openai 4.0.102, @e2e-dev/web 0.15.4, @eslint/js ^9.39.4, @types/react ^19.2.14, @types/react-dom ^19.2.3, @vitejs/plugin-react ^6.0.1, ai 7.0.153, e2e 0.22.0, eslint ^9.39.4, eslint-plugin-react-hooks ^7.0.1, eslint-plugin-react-refresh ^0.5.2, globals ^17.4.0, vite ^8.0.1 |
| `frontend/Admin-panel/package.json` | @dnd-kit/core ^6.3.1, @dnd-kit/sortable ^10.0.0, @dnd-kit/utilities ^3.2.2, @react-pdf/renderer ^4.5.1, lucide-react ^1.7.0, react ^19.2.4, react-dom ^19.2.4, recharts ^2.15.0, xlsx ^0.18.5 | @ai-sdk/openai 4.0.102, @e2e-dev/web 0.15.4, @eslint/js ^9.39.4, @types/react ^19.2.14, @types/react-dom ^19.2.3, @vitejs/plugin-react ^6.0.1, ai 7.0.153, e2e 0.22.0, eslint ^9.39.4, eslint-plugin-react-hooks ^7.0.1, eslint-plugin-react-refresh ^0.5.2, globals ^17.4.0, vite ^8.0.1 |
| `frontend/store-manager-dashboard/package.json` | @dnd-kit/core ^6.3.1, @dnd-kit/sortable ^10.0.0, @dnd-kit/utilities ^3.2.2, @react-pdf/renderer ^4.1.6, lucide-react ^1.7.0, react ^19.2.4, react-dom ^19.2.4, recharts ^2.15.0 | @ai-sdk/openai 4.0.102, @e2e-dev/web 0.15.4, @eslint/js ^9.39.4, @types/react ^19.2.14, @types/react-dom ^19.2.3, @vitejs/plugin-react ^6.0.1, ai 7.0.153, e2e 0.22.0, eslint ^9.39.4, eslint-plugin-react-hooks ^7.0.1, eslint-plugin-react-refresh ^0.5.2, globals ^17.4.0, vite ^8.0.1 |

## Rule categories and applicability

Use the installed `vercel-react-best-practices` quick reference, in its impact order. This classification narrows the guidance to React 19 + Vite client applications; it does not claim the files were reviewed.

| Priority order | Rule category | Impact in the skill | Audit treatment |
| ---: | --- | --- | --- |
| 1 | Eliminating waterfalls (`async-*`) | Critical | Apply to browser data-fetch sequences and independent requests. Next API-route/server examples do not apply. |
| 2 | Bundle size (`bundle-*`) | Critical | Apply to Vite import graphs, chunks, lazy loading, and third-party loading. Translate `next/dynamic` examples to React `lazy()`/Vite dynamic imports; do not add Next.js. |
| 3 | Server-side performance (`server-*`) | High | Not applicable to the current client-only Vite apps: no Next server actions, React Server Components, SSR request cache, or server route files in this scope. Revisit only if the architecture changes. |
| 4 | Client-side data fetching (`client-*`) | Medium-high | Apply to request deduplication, listeners, storage, and fetch lifecycle when source/runtime evidence supports it. `client-swr-dedup` is not an instruction to add SWR without demonstrated duplicate requests and a justified dependency. |
| 5 | Re-render optimization (`rerender-*`) | Medium | Apply where subscriptions, effects, state, or repeated work have a concrete render cost or correctness risk. Avoid speculative memoization. |
| 6 | Rendering performance (`rendering-*`) | Medium | Apply to measured or structurally clear list/DOM/render work. Hydration mismatch/flicker rules are inapplicable without SSR/hydration. |
| 7 | JavaScript performance (`js-*`) | Low-medium | Apply to repeated or hot-path work; do not treat generic micro-optimizations as defects. |
| 8 | Advanced patterns (`advanced-*`) | Low | Consider only where supported by the installed React version and a concrete lifecycle/use case. Do not add helper dependencies as a default. |

Next-only and server-only rules are explicitly excluded: server actions/auth, React server caches, RSC prop serialization, server module state, server fetch parallelization, `after()`, and Next route handlers. Hydration-only guidance is also inapplicable to the current SPA entrypoints. No Next.js/RSC migration is in scope.

## Coverage ledger and finding format

Coverage state belongs on every owner-ledger row: `unreviewed` means no React-rule pass has been completed; `reviewed` means all applicable rules were considered with evidence; use `partial` only when the row has a named remaining rule family or blocker. Do not convert lint/build output into a finding without a source/runtime review.

Use this finding record for confirmed issues:

| Finding status | File:line | Vercel rule | Evidence | Impact | Priority | Disposition | Fix reference | Verification | Blockers |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `open` / `fixed` / `not applicable` / `approved exception` | Exact path and line | Rule slug | Repro, trace, measured output, or source call path | User-visible or measured effect | P0 critical, P1 high, P2 medium, P3 low | Fix or reasoned disposition | Commit/PR/file reference, or rationale | Exact command and result | Named dependency or `none` |

Prioritize confirmed waterfalls and bundle impact first, then client data/lifecycle, rendering and re-render cost, hot-path JavaScript, and advanced patterns. Every fix must preserve existing API/business contracts, scoped customer/staff sessions, role permissions/routes, accessibility, RTL/LTR, and visual tokens. Optional recommendations are not confirmed defects.

## Baseline environment and checks

Baseline checks ran on this worktree at `55df48a` before any audit edits. Locked dependencies were installed with `npm ci --no-audit --no-fund` in each app (`customer-guest`: 207 packages, `Admin-panel`: 311, `store-manager-dashboard`: 302). Environment: Node `v24.21.0`, npm `12.2.0`, Vite `8.0.3`; CI uses Node 22, so local and CI runtime versions differ. All commands returned exit code 0.

### Lint

`npm run lint` invokes `eslint .` from each app directory.

| App | Result | Existing baseline output |
| --- | --- | --- |
| Customer storefront | pass, 0 errors, 5 warnings | `src/api/visualSearchApi.mock.js:144` unused `no-console` disable; `src/pages/AddressesPage.jsx:29` missing `fetchAddresses` dependency; `src/pages/SceneEditor/SceneEditorPage.jsx:51,195` unused `no-console` disables; `src/pages/ShopPage.jsx:60` conditional `products` value can change `useMemo` dependencies at line 126. |
| Admin panel | pass, 0 errors, 2 warnings | `src/components/ui/Toast.jsx:10` Fast Refresh component export warning; `src/pages/MarketingScenePage.jsx:312` cleanup reads mutable `blobUrlsRef.current`. |
| Manager dashboard | pass, 0 errors, 1 warning | `src/pages/MarketingScenePage.jsx:296` cleanup reads mutable `blobUrlsRef.current`. |


The explicit shared-source baseline also passed with zero warnings using this repository-root command:

```sh
frontend/customer-guest/node_modules/.bin/eslint --config frontend/customer-guest/eslint.config.js frontend/shared
```

The per-app `eslint .` invocations do not include the sibling `frontend/shared/` tree; the explicit command above covers that shared code in this baseline. CI's frontend matrix currently invokes the per-app commands, not this explicit shared command. The app builds below also compile imported shared modules.

### Build

`npm run build` invokes `vite build` in each app.

| App | Result | Baseline output |
| --- | --- | --- |
| Customer storefront | pass | Vite 8.0.3; entry JavaScript 450.33 kB (gzip 135.19 kB); no chunk-size warning. |
| Admin panel | pass, Vite chunk-size warning | entry 934.36 kB (gzip 253.57 kB); `react-pdf.browser` 1,437.58 kB (gzip 483.62 kB); Vite reports chunks over 500 kB. |
| Manager dashboard | pass, Vite chunk-size warning | entry 543.88 kB (gzip 150.95 kB); `react-pdf.browser` 1,428.90 kB (gzip 481.06 kB); Vite reports chunks over 500 kB. |


All baseline warnings above are recorded as pre-audit output, not as Vercel-rule findings. Later changes should compare against this revision and these logs before attributing regressions.

Raw npm install, lint, build, and shared-lint logs are preserved in `/tmp/damascene-art-spec-136/138/`.

## Regression and E2E inventory

No `test` npm script exists. Five tracked `*.test.mjs` files use Node's built-in test runner and are not invoked by the current CI frontend jobs: the three customer tests, one admin session test, and `frontend/shared/authPreferences.test.mjs`. The manual command form is `node --test <test-file...>`; these unit tests were not run in #138.

The E2E configs select `tests/**/*.e2e.ts`; the manager standalone config selects `standalone-tests/**/*.e2e.ts`. The final inventory contains 40 E2E spec files (12 customer, 13 admin, 14 manager, one manager standalone), with every file assigned in an owner ledger. The `online-sources.e2e.ts` and `return-followups-loading.e2e.ts` specs belong to the online-manager owner; the remaining manager specs, including the shared staff-session setup, belong to manager foundation. Two customer test helper modules and four mounted customer fixtures are also owner-listed. Binary fixtures are excluded from React-source review.

| App / command working directory | Existing command | Environment / ownership |
| --- | --- | --- |
| `frontend/customer-guest` | `npm run test:e2e -- --reporter list,junit` | Customer config starts its own seeded SQLite/Laravel/Vite stack. |
| `frontend/Admin-panel` | `npm run test:e2e -- --reporter list,junit` | Admin config starts its own seeded SQLite/Laravel/Vite stack. |
| `frontend/store-manager-dashboard` | Four strict-cache batches documented in [its README](../../../frontend/store-manager-dashboard/README.md#end-to-end-tests) | The manager config starts the stack and serves the customer sign-in page; install customer dependencies first. Fresh databases per batch avoid the shared staff-login throttle. |
| `frontend/store-manager-dashboard` | `npm run test:e2e:standalone -- --reporter list,junit` | Separate standalone staff-login stack/config. |

Each config owns stack startup; the manager suite's exact batch commands and throttle rationale are in the [manager dashboard README](../../../frontend/store-manager-dashboard/README.md#end-to-end-tests). For isolated/concurrent E2E runs, use a fresh nonexistent `E2E_DATABASE_PATH`; the scripts seed their own database and bind free ports. CI uses PHP 8.4/SQLite, Node 22, and installs the pinned Chromium. Its agent steps have no model key and rely on committed `.e2e/cache/` recordings; CI does not write replay caches. Live model actions require the project's ChatGPT OAuth setup on the project laptop. The admin and manager E2E jobs are commented as not required in CI; the customer E2E job is separate and may be made required independently.

This worktree has a customer `.e2e/cache/` directory; admin and manager cache directories are absent. Parent-provided environment evidence says Chromium revision 1248 is installed at `~/.cache/ms-playwright/{chromium-1248,chromium_headless_shell-1248}` and `/opt/pw-browsers` is absent, so no symlink workaround is needed here. **No E2E suite was run for #138**; the missing per-app caches mean cloud replay coverage for admin/manager is not established here. This is not a blocker for the lint/build baseline.

## Session test seams

This documentation ticket changes no app behavior, so it adds no tests. The user-approved seams for later regression work are existing browser journeys for user-visible behavior and exported shared transport/session APIs for cancellation and isolation.

## Graphify record

At the #138 baseline, Graphify ran in its isolated Python 3.12 environment over 854 code files and produced 6,795 nodes, 16,745 edges, and 363 communities. The graph helped locate React entrypoints and session modules; conclusions were checked against source. The final #144 graph state is recorded in [the reconciliation report](final-reconciliation.md). No semantic/LLM extraction was used. `graphify-out/` and `.venv/graphify/` are ignored worktree-local artifacts, not committed.

## Verification asset owner counts

| Owner | Test/support code files |
| --- | ---: |
| `shared-runtime` | 7 |
| `customer-storefront` | 21 |
| `admin-panel` | 15 |
| `manager-foundation` | 13 |
| `online-manager` | 2 |
| **Total** | **58** |

These are ownership references, not coverage claims. The exact paths are in each owner ledger.
