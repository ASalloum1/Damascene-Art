# Admin panel audit ledger

**Audit owner:** `admin-panel`. **Inventory entries:** 138. **Rule review:** 138/138 entries reviewed.

Owns all tracked Admin-panel Vite source/styles and its app-scoped dependencies/config. Imports shared preference/login and staff transport modules owned by `shared-runtime`.

The inventory covers tracked React/JavaScript/TypeScript source, app styles, direct dependency manifests/locks, and relevant runtime/test config. Generated output, installed dependencies, E2E artifacts/caches, and binary fixtures are excluded. The central rubric and baseline are in [README.md](README.md).

## Assigned source, dependency, and config items

| Path | Kind | Consumer(s) | Review status |
| --- | --- | --- | --- |
| `frontend/Admin-panel/.env.example` | environment template | admin panel package | reviewed — env placeholders only; no React/runtime loading behavior |
| `frontend/Admin-panel/e2e.config.ts` | E2E verification config | admin panel package | reviewed — test runner/config only; no production React behavior |
| `frontend/Admin-panel/eslint.config.js` | lint config | admin panel package | reviewed — static hooks/lint rules; no runtime issue |
| `frontend/Admin-panel/index.html` | Vite HTML entry | admin panel package | reviewed — one Vite module entry, Arabic document; no eager heavy script tags |
| `frontend/Admin-panel/package-lock.json` | locked dependency graph | admin panel package | reviewed — lock matches app manifest; runtime imports assessed in Vite build |
| `frontend/Admin-panel/package.json` | direct dependency manifest | admin panel package | reviewed — React/Vite SPA deps; no server/RSC packages or unneeded production additions |
| `frontend/Admin-panel/scripts/e2e-stack.js` | E2E stack launcher | admin panel package | reviewed — test-only isolated stack setup; no production React data-fetch path |
| `frontend/Admin-panel/src/App.jsx` | React component/module | admin panel package | reviewed — route page chunks are lazy; login/session shell remains eager; per-route error and loading boundaries retained |
| `frontend/Admin-panel/src/api/adminApi.js` | JavaScript/TypeScript module | admin panel package | reviewed — endpoint wrapper and independent client requests; request signals passed through; no duplicate batching opportunity established |
| `frontend/Admin-panel/src/api/index.js` | JavaScript/TypeScript module | admin panel package | reviewed — mock/real API selector; static 3 KB mock import is documented intentional test/dev swap, no material bundle issue established |
| `frontend/Admin-panel/src/api/productImagesApi.js` | JavaScript/TypeScript module | admin panel package | reviewed — retained staff upload helper; direct exported API concurrency/progress/cancel test added; see fixed finding below |
| `frontend/Admin-panel/src/api/productImagesApi.mock.js` | JavaScript/TypeScript module | admin panel package | reviewed — local fixture transport only; small in-memory arrays, no React runtime/server cache applicability |
| `frontend/Admin-panel/src/api/reviewsApi.js` | JavaScript/TypeScript module | admin panel package | reviewed — bounded single endpoint wrappers through shared staff session; no parallelizable sequence |
| `frontend/Admin-panel/src/api/sceneMarketingApi.js` | JavaScript/TypeScript module | admin panel package | reviewed — single request wrappers, signal forwarding and explicit upload payload shaping; no duplicate fetch |
| `frontend/Admin-panel/src/components/charts/AreaChartWrapper.jsx` | React component/module | admin panel package | reviewed — chart renders passed data only; source is imported on its lazy routes |
| `frontend/Admin-panel/src/components/charts/AreaChartWrapper.module.css` | stylesheet | admin panel package | reviewed — static chart styling only; no React runtime/hook/fetch rule applies |
| `frontend/Admin-panel/src/components/charts/BarChartWrapper.jsx` | React component/module | admin panel package | reviewed — chart renders passed data only; source is imported on its lazy routes |
| `frontend/Admin-panel/src/components/charts/BarChartWrapper.module.css` | stylesheet | admin panel package | reviewed — static chart styling only; no React runtime/hook/fetch rule applies |
| `frontend/Admin-panel/src/components/charts/LineChartWrapper.jsx` | React component/module | admin panel package | reviewed — chart renders passed data only; source is imported on its lazy routes |
| `frontend/Admin-panel/src/components/charts/LineChartWrapper.module.css` | stylesheet | admin panel package | reviewed — static chart styling only; no React runtime/hook/fetch rule applies |
| `frontend/Admin-panel/src/components/charts/PieChartWrapper.jsx` | React component/module | admin panel package | reviewed — chart renders passed data only; source is imported on its lazy routes |
| `frontend/Admin-panel/src/components/charts/PieChartWrapper.module.css` | stylesheet | admin panel package | reviewed — static chart styling only; no React runtime/hook/fetch rule applies |
| `frontend/Admin-panel/src/components/layout/AdminLayout.jsx` | React component/module | admin panel package | reviewed — notification request is aborted on unmount; event refresh is single listener and cleaned up |
| `frontend/Admin-panel/src/components/layout/AdminLayout.module.css` | stylesheet | admin panel package | reviewed — static layout styling only; no React runtime/hook/fetch rule applies |
| `frontend/Admin-panel/src/components/layout/Sidebar.jsx` | React component/module | admin panel package | reviewed — static nav/icon tree; no list virtualization applies to the bounded menu |
| `frontend/Admin-panel/src/components/layout/Sidebar.module.css` | stylesheet | admin panel package | reviewed — bounded navigation styling only; no React runtime rule applies |
| `frontend/Admin-panel/src/components/layout/TopBar.jsx` | React component/module | admin panel package | reviewed — controlled search/menu callbacks; no effect or fetch work |
| `frontend/Admin-panel/src/components/layout/TopBar.module.css` | stylesheet | admin panel package | reviewed — static top-bar styling only; no React runtime/hook/fetch rule applies |
| `frontend/Admin-panel/src/components/products/ProductImagesManager.jsx` | React component/module | admin panel package | reviewed — dormant historical gallery component (no current importer); retained as future-reference code; bounded to 10 images; upload URLs, timers and abort controllers have cleanup |
| `frontend/Admin-panel/src/components/products/ProductImagesManager.module.css` | stylesheet | admin panel package | reviewed — styles only the dormant historical gallery component; no React runtime rule applies |
| `frontend/Admin-panel/src/components/scene/ThemeStrip.jsx` | React component/module | admin panel package | reviewed — bounded seven-item placeholder and received theme list; no fetch/effect inside component |
| `frontend/Admin-panel/src/components/scene/ThemeStrip.module.css` | stylesheet | admin panel package | reviewed — static theme-strip styling; no React runtime/hook/fetch rule applies |
| `frontend/Admin-panel/src/components/ui/ActionMenu.jsx` | React component/module | admin panel package | reviewed — document listeners attach only while open and clean up |
| `frontend/Admin-panel/src/components/ui/ActionMenu.module.css` | stylesheet | admin panel package | reviewed — static menu styling; listener lifecycle is reviewed in component |
| `frontend/Admin-panel/src/components/ui/Badge.jsx` | React component/module | admin panel package | reviewed — presentational primitive; no hooks or expensive children |
| `frontend/Admin-panel/src/components/ui/Badge.module.css` | stylesheet | admin panel package | reviewed — static badge styling; no React runtime rule applies |
| `frontend/Admin-panel/src/components/ui/Button.jsx` | React component/module | admin panel package | reviewed — presentational primitive; no hooks or expensive children |
| `frontend/Admin-panel/src/components/ui/Button.module.css` | stylesheet | admin panel package | reviewed — static control styling; no React runtime rule applies |
| `frontend/Admin-panel/src/components/ui/ConfirmModal.jsx` | React component/module | admin panel package | reviewed — fixed-size presentational dialog; no hooks or expensive list work |
| `frontend/Admin-panel/src/components/ui/ConfirmModal.module.css` | stylesheet | admin panel package | reviewed — static modal styling; lifecycle is reviewed in component |
| `frontend/Admin-panel/src/components/ui/DataTable.jsx` | React component/module | admin panel package | reviewed — rows are paginated/sliced before render; no large all-row DOM list |
| `frontend/Admin-panel/src/components/ui/DataTable.module.css` | stylesheet | admin panel package | reviewed — static table styling; rows already use content-visibility and intrinsic sizing |
| `frontend/Admin-panel/src/components/ui/DateRangePicker.jsx` | React component/module | admin panel package | reviewed — fixed-size range controls; no effect/network work |
| `frontend/Admin-panel/src/components/ui/DateRangePicker.module.css` | stylesheet | admin panel package | reviewed — static date-control styling; no React runtime rule applies |
| `frontend/Admin-panel/src/components/ui/EmptyState.jsx` | React component/module | admin panel package | reviewed — presentational primitive; no runtime work |
| `frontend/Admin-panel/src/components/ui/EmptyState.module.css` | stylesheet | admin panel package | reviewed — static empty-state styling; no React runtime rule applies |
| `frontend/Admin-panel/src/components/ui/FilterBar.jsx` | React component/module | admin panel package | reviewed — presentational filter controls; no runtime work |
| `frontend/Admin-panel/src/components/ui/FilterBar.module.css` | stylesheet | admin panel package | reviewed — static filter styling; no React runtime rule applies |
| `frontend/Admin-panel/src/components/ui/InputField.jsx` | React component/module | admin panel package | reviewed — presentational form control; no effect or derived-state work |
| `frontend/Admin-panel/src/components/ui/InputField.module.css` | stylesheet | admin panel package | reviewed — static input styling; no React runtime rule applies |
| `frontend/Admin-panel/src/components/ui/MiniBar.jsx` | React component/module | admin panel package | reviewed — fixed-size SVG bar; no repeated list or effect work |
| `frontend/Admin-panel/src/components/ui/MiniBar.module.css` | stylesheet | admin panel package | reviewed — static SVG wrapper styling; no React runtime rule applies |
| `frontend/Admin-panel/src/components/ui/Modal.jsx` | React component/module | admin panel package | reviewed — keydown/scroll effects remove listeners and restore scroll state on close/unmount |
| `frontend/Admin-panel/src/components/ui/Modal.module.css` | stylesheet | admin panel package | reviewed — static dialog styling; lifecycle is reviewed in component |
| `frontend/Admin-panel/src/components/ui/SearchInput.jsx` | React component/module | admin panel package | reviewed — debounce timer is cleared on dependency change/unmount |
| `frontend/Admin-panel/src/components/ui/SearchInput.module.css` | stylesheet | admin panel package | reviewed — static search-field styling; timer lifecycle is reviewed in component |
| `frontend/Admin-panel/src/components/ui/SelectField.jsx` | React component/module | admin panel package | reviewed — presentational form control; no hook/effect work |
| `frontend/Admin-panel/src/components/ui/SelectField.module.css` | stylesheet | admin panel package | reviewed — static select styling; no React runtime rule applies |
| `frontend/Admin-panel/src/components/ui/StatCard.jsx` | React component/module | admin panel package | reviewed — presentational metric; no hooks or expensive child list |
| `frontend/Admin-panel/src/components/ui/StatCard.module.css` | stylesheet | admin panel package | reviewed — static metric styling; no React runtime rule applies |
| `frontend/Admin-panel/src/components/ui/Tabs.jsx` | React component/module | admin panel package | reviewed — presentational controls; no runtime work |
| `frontend/Admin-panel/src/components/ui/Tabs.module.css` | stylesheet | admin panel package | reviewed — static tabs styling; no React runtime rule applies |
| `frontend/Admin-panel/src/components/ui/TextArea.jsx` | React component/module | admin panel package | reviewed — presentational form control; no hook/effect work |
| `frontend/Admin-panel/src/components/ui/TextArea.module.css` | stylesheet | admin panel package | reviewed — static text area styling; no React runtime rule applies |
| `frontend/Admin-panel/src/components/ui/Timeline.jsx` | React component/module | admin panel package | reviewed — renders caller-provided activity items; no large list use established |
| `frontend/Admin-panel/src/components/ui/Timeline.module.css` | stylesheet | admin panel package | reviewed — static timeline styling; no React runtime rule applies |
| `frontend/Admin-panel/src/components/ui/Toast.jsx` | React component/module | admin panel package | reviewed — requestAnimationFrame timers are cancelled; queue capped at five; provider value memoization is not justified by measured consumers |
| `frontend/Admin-panel/src/components/ui/Toast.module.css` | stylesheet | admin panel package | reviewed — static toast styling; queue and timer behavior is reviewed in component |
| `frontend/Admin-panel/src/config/index.js` | JavaScript/TypeScript module | admin panel package | reviewed — same-origin Vite API base; no runtime configuration fanout |
| `frontend/Admin-panel/src/constants/colors.js` | JavaScript/TypeScript module | admin panel package | reviewed — static chart palette only; no React/runtime work |
| `frontend/Admin-panel/src/constants/navigation.js` | JavaScript/TypeScript module | admin panel package | reviewed — bounded static route metadata; icon references stay with always-mounted sidebar |
| `frontend/Admin-panel/src/constants/statusMaps.js` | JavaScript/TypeScript module | admin panel package | reviewed — static status/color dictionaries; no dynamic iteration or React work |
| `frontend/Admin-panel/src/context/AdminContext.jsx` | React component/module | admin panel package | reviewed — session subscription uses useSyncExternalStore; profile request is identity-keyed and aborted on cleanup; context value memoized |
| `frontend/Admin-panel/src/context/adminContext.js` | JavaScript/TypeScript module | admin panel package | reviewed — context declaration only; provider value is owned by AdminContext |
| `frontend/Admin-panel/src/data/mockData.js` | JavaScript/TypeScript module | admin panel package | reviewed — static local fixtures; one derived five-item activity slice; no runtime request/server cache |
| `frontend/Admin-panel/src/hooks/useCoupons.js` | JavaScript/TypeScript module | admin panel package | reviewed — functional immutable state updates; validation fixtures are small local data |
| `frontend/Admin-panel/src/hooks/useFileUpload.js` | JavaScript/TypeScript module | admin panel package | reviewed — per-batch controller map, functional progress updates, unmount abort and per-request cancellation cleanup |
| `frontend/Admin-panel/src/hooks/useFilter.js` | JavaScript/TypeScript module | admin panel package | reviewed — generic state helper; `rg` found no consumers, so no active render cost |
| `frontend/Admin-panel/src/hooks/usePagination.js` | JavaScript/TypeScript module | admin panel package | reviewed — slice is page-bounded; render-phase clamp is unused in the app and has no current caller |
| `frontend/Admin-panel/src/hooks/useSearch.js` | JavaScript/TypeScript module | admin panel package | reviewed — timer cleanup is explicit; `rg` found no consumers |
| `frontend/Admin-panel/src/main.jsx` | React component/module | admin panel package | reviewed — StrictMode root and app-level ToastProvider; no SSR/hydration path |
| `frontend/Admin-panel/src/pages/LoginPage.jsx` | React component/module | admin panel package | reviewed — re-export of shared login form, owned by shared-runtime |
| `frontend/Admin-panel/src/pages/LoginPage.module.css` | stylesheet | admin panel package | reviewed — static shared-login styling; no React runtime rule applies |
| `frontend/Admin-panel/src/pages/MarketingScenePage.jsx` | React component/module | admin panel package | reviewed — products/themes load independently in parallel; generation/save results now remain bound to the selected product and operation; see the unique cross-owner scene-identity finding in `manager-foundation.md` |
| `frontend/Admin-panel/src/pages/MarketingScenePage.module.css` | stylesheet | admin panel package | reviewed — static scene-page styling; no React runtime rule applies |
| `frontend/Admin-panel/src/pages/SessionScreen.jsx` | React component/module | admin panel package | reviewed — finite checking/unreachable UI; no data fetching inside screen |
| `frontend/Admin-panel/src/pages/admin/AdminProfile.jsx` | React component/module | admin panel package | reviewed — static profile form; object URL replacement is revoked; no network/list work |
| `frontend/Admin-panel/src/pages/admin/AdminProfile.module.css` | stylesheet | admin panel package | reviewed — static profile-form styling; no React runtime rule applies |
| `frontend/Admin-panel/src/pages/admin/Analytics.jsx` | React component/module | admin panel package | reviewed — chart page; PDF renderer/font work deferred to export action; see fixed bundle finding |
| `frontend/Admin-panel/src/pages/admin/Analytics.module.css` | stylesheet | admin panel package | reviewed — static chart-page styling; heavy PDF dependency is deferred in JSX |
| `frontend/Admin-panel/src/pages/admin/BranchSettlements.jsx` | React component/module | admin panel package | reviewed — one abortable list request; second effect scrolls after data render, dependent and legitimate |
| `frontend/Admin-panel/src/pages/admin/BranchSettlements.module.css` | stylesheet | admin panel package | reviewed — static settlements styling; no React runtime rule applies |
| `frontend/Admin-panel/src/pages/admin/CouponsManagement.jsx` | React component/module | admin panel package | reviewed — local coupon state; VIP list is static fixture-sized; no server waterfall |
| `frontend/Admin-panel/src/pages/admin/CouponsManagement.module.css` | stylesheet | admin panel package | reviewed — static coupon styling; fixture-sized VIP list has no long-list rule trigger |
| `frontend/Admin-panel/src/pages/admin/Dashboard.jsx` | React component/module | admin panel package | reviewed — single abortable dashboard request; bounded summary lists from one response |
| `frontend/Admin-panel/src/pages/admin/Dashboard.module.css` | stylesheet | admin panel package | reviewed — static dashboard styling; key card/list sections already use content-visibility with intrinsic sizes |
| `frontend/Admin-panel/src/pages/admin/ExpensesVendorsManagement.jsx` | React component/module | admin panel package | reviewed — confirmed repeated per-row expense/payment/store scans and replaced them with response-scoped maps; see fixed `js-index-maps` finding below |
| `frontend/Admin-panel/src/pages/admin/ExpensesVendorsManagement.module.css` | stylesheet | admin panel package | reviewed — static ledger styling; no React runtime rule applies; row lookup work reviewed in JSX |
| `frontend/Admin-panel/src/pages/admin/FinancialManagement.jsx` | React component/module | admin panel package | reviewed — mock-ledger filters remain bounded fixture data; Excel and PDF dependencies are dynamic on export/action |
| `frontend/Admin-panel/src/pages/admin/FinancialManagement.module.css` | stylesheet | admin panel package | reviewed — static paginated finance styling; no React runtime rule applies |
| `frontend/Admin-panel/src/pages/admin/FinancialReports.jsx` | React component/module | admin panel package | reviewed — initial deep-link detail sequencing gates untargeted report reads; effect cleanup and route ID behavior checked; see fixed finding below |
| `frontend/Admin-panel/src/pages/admin/FinancialReports.module.css` | stylesheet | admin panel package | reviewed — static report/table styling; no React runtime rule applies |
| `frontend/Admin-panel/src/pages/admin/Messages.jsx` | React component/module | admin panel package | reviewed — local mock list; status tally loops operate on bounded fixture rows |
| `frontend/Admin-panel/src/pages/admin/Messages.module.css` | stylesheet | admin panel package | reviewed — static fixture-backed message styling; message list is bounded local mock data |
| `frontend/Admin-panel/src/pages/admin/Notifications.jsx` | React component/module | admin panel package | reviewed — one abortable list fetch; unread tab reuses the already-computed badge count; see fixed `js-combine-iterations` finding below |
| `frontend/Admin-panel/src/pages/admin/Notifications.module.css` | stylesheet | admin panel package | reviewed — static notification styling; notification/card collections already use content-visibility and intrinsic sizes |
| `frontend/Admin-panel/src/pages/admin/OrdersManagement.jsx` | React component/module | admin panel package | reviewed — list/detail requests are separate user-selected flows; stale details are aborted; status counts are aggregated in one pass; see fixed `js-combine-iterations` finding below |
| `frontend/Admin-panel/src/pages/admin/OrdersManagement.module.css` | stylesheet | admin panel package | reviewed — static order-table styling; table pagination and row containment are handled by DataTable |
| `frontend/Admin-panel/src/pages/admin/ProductRequestsManagement.jsx` | React component/module | admin panel package | reviewed — independent bootstrap requests use Promise.all with abort; link preview sequence token prevents stale result commits; pending request-type counts are memoized in one pass |
| `frontend/Admin-panel/src/pages/admin/ProductRequestsManagement.module.css` | stylesheet | admin panel package | reviewed — static request-card styling; no current size measurement establishes a content-visibility defect |
| `frontend/Admin-panel/src/pages/admin/ProductsManagement.jsx` | React component/module | admin panel package | reviewed — independent product/store/category requests use Promise.all; results paginate before DOM rendering |
| `frontend/Admin-panel/src/pages/admin/ProductsManagement.module.css` | stylesheet | admin panel package | reviewed — static product table/grid styling; displayed rows are page-bounded |
| `frontend/Admin-panel/src/pages/admin/ReviewsManagement.jsx` | React component/module | admin panel package | reviewed — confirmed repeated full-review aggregates on API-sized list and replaced them with one pass; see fixed `js-combine-iterations` finding below |
| `frontend/Admin-panel/src/pages/admin/ReviewsManagement.module.css` | stylesheet | admin panel package | reviewed — static review-card styling; cards already use content-visibility with intrinsic sizing |
| `frontend/Admin-panel/src/pages/admin/StockTransfers.jsx` | React component/module | admin panel package | reviewed — one abortable list request; follow-up scrolling is render-dependent; no fetch waterfall |
| `frontend/Admin-panel/src/pages/admin/StockTransfers.module.css` | stylesheet | admin panel package | reviewed — static transfer-table styling; no React runtime rule applies |
| `frontend/Admin-panel/src/pages/admin/StoresManagement.jsx` | React component/module | admin panel package | reviewed — single abortable list flow and request-scoped mutations; no independent sequential fetch chain |
| `frontend/Admin-panel/src/pages/admin/StoresManagement.module.css` | stylesheet | admin panel package | reviewed — static store-card styling; no list-size evidence establishes a rendering defect |
| `frontend/Admin-panel/src/pages/admin/UserManagement.jsx` | React component/module | admin panel package | reviewed — user/store loads are parallel and abortable; all users arrive unpaginated; role-summary scans and selected-ID membership are recorded below |
| `frontend/Admin-panel/src/pages/admin/UserManagement.module.css` | stylesheet | admin panel package | reviewed — static user-table styling; rows are page-bounded and bulk actions are reviewed in JSX |
| `frontend/Admin-panel/src/pages/admin/WarehouseAllowances.jsx` | React component/module | admin panel package | reviewed — single abortable data request and paginated output; no network chain |
| `frontend/Admin-panel/src/pages/admin/WarehouseAllowances.module.css` | stylesheet | admin panel package | reviewed — static table styling; rows are page-bounded |
| `frontend/Admin-panel/src/pages/admin/WarehouseFulfillment.jsx` | React component/module | admin panel package | reviewed — one abortable fetch; no dependent secondary request or long all-row render established |
| `frontend/Admin-panel/src/pages/admin/WarehouseFulfillment.module.css` | stylesheet | admin panel package | reviewed — static fulfillment styling; no React runtime rule applies |
| `frontend/Admin-panel/src/pages/admin/pdf/AnalyticsReportPdf.jsx` | React component/module | admin panel package | reviewed — PDF-only document loaded from Analytics export; arrays are report data and not visible app DOM lists |
| `frontend/Admin-panel/src/styles/global.css` | stylesheet | admin panel package | reviewed — static global reset/token utilities; only external Google Fonts CSS import, no React runtime rule applies |
| `frontend/Admin-panel/src/styles/tokens.css` | stylesheet | admin panel package | reviewed — static CSS custom properties; no React runtime/hook/fetch rule applies |
| `frontend/Admin-panel/src/utils/dashboardNavigation.js` | JavaScript/TypeScript module | admin panel package | reviewed — one user-triggered scroll/focus operation; reduced-motion preference is honored |
| `frontend/Admin-panel/src/utils/formatters.js` | JavaScript/TypeScript module | admin panel package | reviewed — deterministic formatting helpers; no repeated cached result or hot-path evidence supports additional memoization |
| `frontend/Admin-panel/src/utils/imageUrl.js` | JavaScript/TypeScript module | admin panel package | reviewed — constant-base URL resolution; regular-expression check is one call per displayed image, not a confirmed hot path |
| `frontend/Admin-panel/src/utils/pdf/FinancialReportDocument.jsx` | React component/module | admin panel package | reviewed — PDF is imported only by lazy report-link code; rows are generated output, not app DOM; PDF source is no longer part of initial entry |
| `frontend/Admin-panel/src/utils/pdf/LazyFinancialReportLink.jsx` | React component/module | admin panel package | reviewed — renderer/document reached through React.lazy from Finance page; no app-shell import |
| `frontend/Admin-panel/src/utils/pdf/_shared.jsx` | React component/module | admin panel package | reviewed — static PDF document helpers, no effects/fetching; filter/map work applies to a small filter metadata record |
| `frontend/Admin-panel/src/utils/pdf/exportTransactionsExcel.js` | JavaScript/TypeScript module | admin panel package | reviewed — XLSX dependency is imported only after export action; row conversion is required output generation |
| `frontend/Admin-panel/src/utils/pdf/fonts.js` | JavaScript/TypeScript module | admin panel package | reviewed — font registration is a module-level idempotent side effect loaded only by PDF documents after user action |
| `frontend/Admin-panel/src/utils/pdf/theme.js` | JavaScript/TypeScript module | admin panel package | reviewed — static React-PDF stylesheet and token-derived palette; no app DOM/runtime behavior |
| `frontend/Admin-panel/src/utils/session.js` | JavaScript/TypeScript module | admin panel package | reviewed — role/home-path predicates are direct single-value computations; auth transport is owned by shared-runtime |
| `frontend/Admin-panel/vite.config.js` | Vite runtime/build config | admin panel package | reviewed — static plugin, React dedupe, dev proxy and dependency optimization; no production React behavior issue |

## Verification assets owned by this boundary

| Path | Consumer / suite | Initial #138 status |
| --- | --- | --- |
| `frontend/Admin-panel/tests/admin.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/branch-settlements.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/dashboards.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/expenses-vendors.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/financial-reports.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/orders-reviews.e2e.ts` | admin panel regression/E2E suite | Not run in #138; #136 review-fix run passed status-tab filtering/accessibility and held-response scene-identity regressions under strict cache, zero model calls |
| `frontend/Admin-panel/tests/product-requests.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/product-images-upload.test.mjs` | exported Admin product-image API regression | Added for #141; run directly with Node |
| `frontend/Admin-panel/tests/session.test.mjs` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/staff-session.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/staff-sessions.setup.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/stock-transfers.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/users-stores.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/warehouse-allowances.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/warehouse-fulfillment.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |

Test assets are listed to preserve the route/test ownership map; they are not counted as source inventory.

### Findings

| Finding status | File:line | Vercel rule | Evidence | Impact | Priority | Disposition | Fix reference | Verification | Blockers |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fixed | `frontend/Admin-panel/src/App.jsx:11-30` | `bundle-dynamic-imports` | Before audit, all 20 pages were static imports; baseline entry was 934.36 kB raw / 253.57 kB gzip. | Dashboard load downloaded all admin pages including chart/PDF/export code. | P1 | Each route page is `lazy()`-loaded under an accessible `Suspense` boundary; layout, session and login shell remain eager. | Current source at `App.jsx:11-30`. | Final `npm run build`: entry 229.01 kB raw / 73.29 kB gzip; `react-pdf.browser` is a separate 1,428.90 kB chunk and absent from `index.html` preload. | none |
| fixed | `frontend/Admin-panel/src/pages/admin/Analytics.jsx:235-239` | `bundle-conditional` | PDF renderer and document are imported only inside the export handler; font registration is awaited there, not during route module load. | Opening Analytics no longer loads PDF renderer/font work unless export is selected. | P1 | Kept the user-triggered export contract and parallelized independent PDF module/font loading. | Current source at `Analytics.jsx:235-239`. | Final Admin build produced a separate 1,428.90 kB PDF chunk with no initial HTML preload. | none |
| fixed | `frontend/Admin-panel/src/pages/admin/FinancialReports.jsx:91-124` | `async-dependencies`, `rerender-dependencies` | Initial notification deep link fetched count detail and the untargeted default-date treasury/counts; measured four extra URLs in the red E2E run. Initial count detail now gates the first financial data effect; failure still releases the default report. | Avoids unrequested default-date reads and preserves notification deep-link selection and later in-page count selection. | P1 | Gate only the initial count detail; do not key it to the changing `countId` state. | Current source at `FinancialReports.jsx:91-124`. | Full Admin E2E green: both Financial Reports journeys pass, including selected-date-only requests and zero untargeted reads on notification deep link. | none |
| fixed | `frontend/Admin-panel/src/api/productImagesApi.js:74-91,129-131` | `client-swr-dedup` | The old API created a fresh `createStaffUpload`/staff client in each call, so two concurrent uploads each bootstrapped CSRF despite sharing the same app session. | Avoids duplicate CSRF bootstrap/refresh work during parallel image uploads. | P2 | Retain one helper per Admin module, while each request still supplies its own progress callback and AbortSignal. No global session singleflight or UI concurrency restriction. | Current source at `productImagesApi.js:74-91`. | Direct exported API regression: red observed 2 bootstrap calls, green 1; progress/cancel isolation green 2/2. Shared staff XHR suite green 8/8. | none |
| fixed | `frontend/Admin-panel/src/pages/admin/OrdersManagement.jsx:168-177` | `js-combine-iterations` | Six status-specific `filter()` passes aggregated an unpaginated order response; `BackofficeService::orders()` uses `get()`. The #136 review also caught that this optimization had dropped the Tabs contract's required `id`, making status clicks select no rows. | Removed five repeated full-list scans while preserving each status tab's identity, selected state, and filtered rows. | P2 | Build keyed counts in one loop and restore `id: status.value`; do not count the tab-contract regression as a second finding. | Current source at `OrdersManagement.jsx:168-177`. | Initial status-tab RED observed Omar's seeded order disappear when selecting `جديد`. Final strict-cache `tests/orders-reviews.e2e.ts` asserts selected/unselected accessibility state, `جديد`/`تم الشحن` filtering, and `الكل` reset; Admin E2E/setup passed 2/2. Final Admin lint/build passed. | none |
| fixed | `frontend/Admin-panel/src/pages/admin/UserManagement.jsx:213-222` | `js-combine-iterations` | Three `filter()` passes aggregated the unpaginated `BackofficeService::users()` result. | Removed repeated O(user count) scans after each list load/mutation. | P2 | Count role groups in one pass. | Current source at `UserManagement.jsx:214-222`. | Full Admin E2E: 13 files/19 tests passed, including the existing user create/status journey; final lint/build passed. | none |
| fixed | `frontend/Admin-panel/src/pages/admin/UserManagement.jsx:381-384` | `js-set-map-lookups` | Bulk action repeatedly used `selectedIds.includes` inside a full users-array filter. | Changed membership checks from a linear selection scan per user to Set lookup. | P2 | Build the selection Set once and preserve filtering/order semantics. | Current source at `UserManagement.jsx:381-384`. | Full Admin E2E: 13 files/19 tests passed, including existing user-management coverage; final lint/build passed. | none |
| fixed | `frontend/Admin-panel/src/pages/admin/ProductRequestsManagement.jsx:79-86,229-232` | `js-combine-iterations` | Two pending counters ran `filter()` during each render over the unpaginated ProductRequestService result (`get()`); the active type separately filters once as a memoized list. | Removed duplicate request scans on every rerender. | P2 | Count pending request types once per response. | Current source at `ProductRequestsManagement.jsx:80-86,229-232`. | Full Admin E2E: 13 files/19 tests passed, including the existing product-request review journey; final lint/build passed. | none |
| fixed | `frontend/Admin-panel/src/pages/admin/ExpensesVendorsManagement.jsx:67-79,268-294` | `js-index-maps` | Each movement scanned all expenses; payment rows flattened every invoice's payment list and found one ID; stores were searched for each movement/vendor association. Endpoint returns unpaginated ledger arrays. | Removed repeated nested arrays and per-row linear scans on the treasury and vendor tables. | P2 | Build expense, payment-to-invoice and store maps once from each response; preserve key types and table labels. | Current source at `ExpensesVendorsManagement.jsx:71-79,268-294`. | Full Admin E2E: 13 files/19 tests passed; the expense/vendor journey verified movement labels and amounts; final lint/build passed. | none |
| fixed | `frontend/Admin-panel/src/pages/admin/ReviewsManagement.jsx:140-165` | `js-combine-iterations` | Review response is unpaginated; the prior stats calculation did a sum, five rating filters, and separate pending/attention filters on each list refresh. `BackofficeService::reviews()` returns all matches. | Reduced seven whole-list passes to one aggregate pass. | P2 | Accumulate average, rating counts, pending and attention in one loop; sorting/filtering and displayed values remain unchanged. | Current source at `ReviewsManagement.jsx:140-165`. | Full Admin E2E: 13 files/19 tests passed, including the existing publish/hide journey; final lint/build passed. | none |
| fixed | `frontend/Admin-panel/src/pages/admin/Notifications.jsx:134-153` | `js-combine-iterations` | `unreadCount` and tab metadata each filtered the same full notification list to compute identical unread counts. | Removed one duplicate array scan per notification update. | P3 | Reuse `unreadCount` in the tabs memo. | Current source at `Notifications.jsx:134-153`. | Full Admin E2E: 13 files/19 tests passed, including notification deep-link coverage; final lint/build passed. | none |

## #141 verification

Checks ran against the completed Admin source at `601e07cb`; the subsequent fast-forward to `1b57c70f` changed only the online-manager return flow, its E2E test, and that app's ledger. Admin inputs and the checks below were unchanged.

- `npm run lint`: passed with 0 errors and 2 baseline warnings (`Toast.jsx` Fast Refresh export shape and `MarketingScenePage.jsx` blob-URL ref cleanup).
- `npm run build`: passed. Initial entry is 229.01 kB raw / 73.29 kB gzip versus baseline 934.36 kB / 253.57 kB. The 1,428.90 kB PDF renderer chunk is separate and absent from the initial HTML preload; export-only XLSX code is also split out.
- `npm run test:e2e -- --reporter list,junit --retries 0`: 13 test files and 19 tests passed. `.e2e/report.json` records zero model tokens/calls; the suite contains no `agent.act`, `agent.assert`, `agent.waitFor`, or `agent.extract` steps. Replay cache was preserved and no recording was added or changed.
- `node frontend/Admin-panel/tests/product-images-upload.test.mjs`: 2/2 passed. The red regression observed two concurrent CSRF bootstraps before the API retained one upload helper; green observes one, while verifying per-call progress and cancellation isolation.
- `node frontend/tests/staff-xhr.test.mjs`: 8/8 passed for shared staff upload/session transport behavior.
- `node frontend/Admin-panel/tests/session.test.mjs`: 4/4 passed.
- Financial Reports E2E red evidence measured four untargeted treasury/count URLs before the effect gate; the full green suite confirms selected-date-only requests for the selected count and no untargeted requests for the notification deep link. A failed initial detail still releases the default report; later count ID changes remain independent of the initial-load gate.

## Reachability notes (not Vercel-rule findings)

- `src/hooks/useFilter.js`, `useSearch.js`, and `usePagination.js` export hooks but have no imports/callers under `frontend/Admin-panel`; repository search found only their declarations plus the historical file-tree listing in `admin-panel-specification.md`. All three trace to `b34c5195`. Registered as possible cleanup context for #145; retained and not classified as React performance violations.
- `src/components/products/ProductImagesManager.jsx` has no current importer. It remains documented as future-reference code for the approved multi-image work tracked by #97/#98/#96 and cataloged by #145. Its API/mock dependencies are reachable only through that dormant module. Nothing in this audit reconnects or deletes the gallery.

## Graphify record

After the `1b57c70f` integration merge, the worktree-local code graph refreshed successfully with `env -u GRAPHIFY_OUT .venv/graphify/bin/graphify update .`: 856 code files checked, 475 re-extracted, 6,830 nodes, and no topology changes. A targeted App/routes/import query surfaced the Admin entry and related page/shell modules; all conclusions were verified against source because the graph's import context is heuristic. The extractor reported unsupported files and 83 files with no symbols; no semantic/LLM extraction was used.

## #136 final-review correction

The final review found a stale marketing-scene response race in the Admin direct flow. It shares one unique P2 finding with the two affected manager flows (branch request and manager direct) recorded in `manager-foundation.md`; this Admin ledger row documents its consumer and verification without counting a duplicate finding. Admin's held browser responses are synthetic UI coverage only; they do not exercise Admin backend scene persistence or call an AI service.

- Regression RED: with the Admin selection guard temporarily absent, the existing journey observed a generated-scene image after its held success response was released for a different product selection.
- Regression GREEN: `E2E_DATABASE_PATH=/tmp/damascene-art-spec-136/review-fixes/admin-scenes-green-20261202-01.sqlite npm run test:e2e -- --strict-cache --retries 0 tests/orders-reviews.e2e.ts` passed (staff-session setup and journey, 2/2). The review journey also verifies the corrected Orders tab identity/filter behavior.
- Final `npm run lint` and `npm run build` passed after the production selection/operation-token and unmount guards; logs are `/tmp/damascene-art-spec-136/review-fixes/admin-lint-final.log` and `admin-build-final.log`. Existing two lint warnings and the existing deferred PDF chunk warning remain.
