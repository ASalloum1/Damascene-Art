# Admin panel audit ledger

**Audit owner:** `admin-panel`. **Inventory entries:** 138. **Rule review:** 0/138 entries reviewed; all rows are `unreviewed`.

Owns all tracked Admin-panel Vite source/styles and its app-scoped dependencies/config. Imports shared preference/login and staff transport modules owned by `shared-runtime`.

The inventory covers tracked React/JavaScript/TypeScript source, app styles, direct dependency manifests/locks, and relevant runtime/test config. Generated output, installed dependencies, E2E artifacts/caches, and binary fixtures are excluded. The central rubric and baseline are in [README.md](README.md).

## Assigned source, dependency, and config items

| Path | Kind | Consumer(s) | Review status |
| --- | --- | --- | --- |
| `frontend/Admin-panel/.env.example` | environment template | admin panel package | unreviewed |
| `frontend/Admin-panel/e2e.config.ts` | E2E verification config | admin panel package | unreviewed |
| `frontend/Admin-panel/eslint.config.js` | lint config | admin panel package | unreviewed |
| `frontend/Admin-panel/index.html` | Vite HTML entry | admin panel package | unreviewed |
| `frontend/Admin-panel/package-lock.json` | locked dependency graph | admin panel package | unreviewed |
| `frontend/Admin-panel/package.json` | direct dependency manifest | admin panel package | unreviewed |
| `frontend/Admin-panel/scripts/e2e-stack.js` | E2E stack launcher | admin panel package | unreviewed |
| `frontend/Admin-panel/src/App.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/api/adminApi.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/api/index.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/api/productImagesApi.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/api/productImagesApi.mock.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/api/reviewsApi.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/api/sceneMarketingApi.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/charts/AreaChartWrapper.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/charts/AreaChartWrapper.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/charts/BarChartWrapper.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/charts/BarChartWrapper.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/charts/LineChartWrapper.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/charts/LineChartWrapper.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/charts/PieChartWrapper.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/charts/PieChartWrapper.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/layout/AdminLayout.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/layout/AdminLayout.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/layout/Sidebar.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/layout/Sidebar.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/layout/TopBar.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/layout/TopBar.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/products/ProductImagesManager.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/products/ProductImagesManager.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/scene/ThemeStrip.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/scene/ThemeStrip.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/ActionMenu.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/ActionMenu.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/Badge.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/Badge.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/Button.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/Button.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/ConfirmModal.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/ConfirmModal.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/DataTable.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/DataTable.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/DateRangePicker.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/DateRangePicker.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/EmptyState.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/EmptyState.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/FilterBar.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/FilterBar.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/InputField.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/InputField.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/MiniBar.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/MiniBar.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/Modal.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/Modal.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/SearchInput.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/SearchInput.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/SelectField.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/SelectField.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/StatCard.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/StatCard.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/Tabs.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/Tabs.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/TextArea.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/TextArea.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/Timeline.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/Timeline.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/Toast.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/components/ui/Toast.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/config/index.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/constants/colors.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/constants/navigation.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/constants/statusMaps.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/context/AdminContext.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/context/adminContext.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/data/mockData.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/hooks/useCoupons.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/hooks/useFileUpload.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/hooks/useFilter.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/hooks/usePagination.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/hooks/useSearch.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/main.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/LoginPage.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/LoginPage.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/MarketingScenePage.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/MarketingScenePage.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/SessionScreen.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/AdminProfile.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/AdminProfile.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/Analytics.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/Analytics.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/BranchSettlements.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/BranchSettlements.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/CouponsManagement.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/CouponsManagement.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/Dashboard.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/Dashboard.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/ExpensesVendorsManagement.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/ExpensesVendorsManagement.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/FinancialManagement.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/FinancialManagement.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/FinancialReports.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/FinancialReports.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/Messages.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/Messages.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/Notifications.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/Notifications.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/OrdersManagement.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/OrdersManagement.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/ProductRequestsManagement.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/ProductRequestsManagement.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/ProductsManagement.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/ProductsManagement.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/ReviewsManagement.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/ReviewsManagement.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/StockTransfers.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/StockTransfers.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/StoresManagement.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/StoresManagement.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/UserManagement.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/UserManagement.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/WarehouseAllowances.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/WarehouseAllowances.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/WarehouseFulfillment.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/WarehouseFulfillment.module.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/pages/admin/pdf/AnalyticsReportPdf.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/styles/global.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/styles/tokens.css` | stylesheet | admin panel package | unreviewed |
| `frontend/Admin-panel/src/utils/dashboardNavigation.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/utils/formatters.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/utils/imageUrl.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/utils/pdf/FinancialReportDocument.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/utils/pdf/LazyFinancialReportLink.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/utils/pdf/_shared.jsx` | React component/module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/utils/pdf/exportTransactionsExcel.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/utils/pdf/fonts.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/utils/pdf/theme.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/src/utils/session.js` | JavaScript/TypeScript module | admin panel package | unreviewed |
| `frontend/Admin-panel/vite.config.js` | Vite runtime/build config | admin panel package | unreviewed |

## Verification assets owned by this boundary

| Path | Consumer / suite | #138 status |
| --- | --- | --- |
| `frontend/Admin-panel/tests/admin.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/branch-settlements.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/dashboards.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/expenses-vendors.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/financial-reports.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/orders-reviews.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/product-requests.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/session.test.mjs` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/staff-session.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/staff-sessions.setup.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/stock-transfers.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/users-stores.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/warehouse-allowances.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |
| `frontend/Admin-panel/tests/warehouse-fulfillment.e2e.ts` | admin panel regression/E2E suite | Not run in #138 |

Test assets are listed to preserve the route/test ownership map; they are not counted as source inventory or reported as run.

### Findings

No findings are recorded by #138 because the source-rule audit has not started. Do not treat this as a clean audit.

| Finding status | File:line | Vercel rule | Evidence | Impact | Priority | Disposition | Fix reference | Verification | Blockers |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| — | — | — | — | — | — | — | — | — | — |
