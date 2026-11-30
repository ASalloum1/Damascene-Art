# Manager dashboard foundation audit ledger

**Audit owner:** `manager-foundation`. **Inventory entries:** 143. **Rule review:** 0/143 entries reviewed; all rows are `unreviewed`.

Owns the shared manager dashboard shell, role selection, app-scoped dependencies/config, and non-online-only code. `App.jsx`, `menuData.js`, auth/API context, shared chart/UI components, and shared manager APIs stay here even when consumed by online-manager routes.

The inventory covers tracked React/JavaScript/TypeScript source, app styles, direct dependency manifests/locks, and relevant runtime/test config. Generated output, installed dependencies, E2E artifacts/caches, and binary fixtures are excluded. The central rubric and baseline are in [README.md](README.md).

## Assigned source, dependency, and config items

| Path | Kind | Consumer(s) | Review status |
| --- | --- | --- | --- |
| `frontend/store-manager-dashboard/.env.example` | environment template | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/e2e.config.ts` | E2E verification config | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/e2e.standalone.config.ts` | E2E verification config | store-manager-dashboard standalone staff-login E2E suite | unreviewed |
| `frontend/store-manager-dashboard/eslint.config.js` | lint config | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/index.html` | Vite HTML entry | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/package-lock.json` | locked dependency graph | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/package.json` | direct dependency manifest | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/scripts/e2e-stack.js` | E2E stack launcher | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/App.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/App.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/App.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/api/_client.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/api/index.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/api/productImagesApi.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/api/productImagesApi.mock.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/api/reports.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/api/reports.mock.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/api/reportsApi.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/api/sceneMarketingApi.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ActionBtn.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ActionBtn.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/Badge.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/Badge.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/Button.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/Button.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/FulfillmentTimeline.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/FulfillmentTimeline.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/Header.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/Header.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/MiniBar.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/MiniBar.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/PageCard.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/PageCard.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/SectionTitle.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/SectionTitle.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/Sidebar.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/Sidebar.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/StatCard.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/StatCard.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/SvgIcons.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/Table.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/Table.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/charts/AreaChartWrapper.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/charts/AreaChartWrapper.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/charts/BarChartWrapper.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/charts/BarChartWrapper.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/charts/LineChartWrapper.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/charts/LineChartWrapper.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/charts/PieChartWrapper.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/charts/PieChartWrapper.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/products/ProductImagesManager.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/products/ProductImagesManager.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/scene/ThemeStrip.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/scene/ThemeStrip.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/ActionMenu.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/ActionMenu.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/Badge.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/Badge.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/Button.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/Button.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/ConfirmModal.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/ConfirmModal.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/DataTable.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/DataTable.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/DateRangePicker.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/DateRangePicker.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/EmptyState.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/EmptyState.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/FilterBar.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/FilterBar.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/InputField.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/InputField.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/MiniBar.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/MiniBar.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/Modal.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/Modal.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/SearchInput.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/SearchInput.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/SelectField.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/SelectField.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/StatCard.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/StatCard.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/Tabs.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/Tabs.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/TextArea.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/TextArea.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/Timeline.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/Timeline.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/Toast.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/Toast.module.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/components/ui/toastContext.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/config/index.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/constants/colors.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/constants/statusMaps.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/context/AuthContext.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/context/StoreManagerContext.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/data/menuData.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/data/mockData.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/hooks/useFileUpload.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/index.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/main.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/pages/BranchSettlementsPage.jsx` | React component/module | store-manager and online-manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/pages/BranchSettlementsPage.module.css` | stylesheet | store-manager and online-manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/pages/Dashboard.module.css` | stylesheet | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/DashboardPage.jsx` | React component/module | store-manager and online-manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/pages/ExpensesVendorsPage.jsx` | React component/module | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/ExpensesVendorsPage.module.css` | stylesheet | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/FinancialReportsPage.jsx` | React component/module | store-manager and online-manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/pages/FinancialReportsPage.module.css` | stylesheet | store-manager and online-manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/pages/InventoryPage.jsx` | React component/module | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/MarketingScenePage.jsx` | React component/module | store-manager and online-manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/pages/MarketingScenePage.module.css` | stylesheet | store-manager and online-manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/pages/MessagesPage.jsx` | React component/module | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/MessagesPage.module.css` | stylesheet | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/NotificationsPage.jsx` | React component/module | store-manager and online-manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/pages/NotificationsPage.module.css` | stylesheet | store-manager and online-manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/pages/OrderFulfillmentTasksPage.jsx` | React component/module | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/OrderFulfillmentTasksPage.module.css` | stylesheet | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/OrdersPage.jsx` | React component/module | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/OrdersPage.module.css` | stylesheet | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/PosSalesPage.jsx` | React component/module | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/PosSalesPage.module.css` | stylesheet | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/ProductsPage.jsx` | React component/module | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/ProductsPage.module.css` | stylesheet | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/ProfilePage.jsx` | React component/module | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/ProfilePage.module.css` | stylesheet | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/ReportsPage.jsx` | React component/module | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/ReportsPage.module.css` | stylesheet | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/ReturnsPage.jsx` | React component/module | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/ReturnsPage.module.css` | stylesheet | store-manager role | unreviewed |
| `frontend/store-manager-dashboard/src/pages/StockTransfersPage.jsx` | React component/module | store-manager and online-manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/pages/StockTransfersPage.module.css` | stylesheet | store-manager and online-manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/pages/pages.module.css` | stylesheet | store-manager and online-manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/styles/global.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/styles/tokens.css` | stylesheet | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/utils/dashboardNavigation.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/utils/formatters.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/utils/imageUrl.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/utils/pdf/ReportPdfDocument.jsx` | React component/module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/utils/pdf/fonts.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/utils/pdf/styles.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/src/utils/storeApi.js` | JavaScript/TypeScript module | store-manager-dashboard package, shared by both manager roles | unreviewed |
| `frontend/store-manager-dashboard/vite.config.js` | Vite runtime/build config | store-manager-dashboard package, shared by both manager roles | unreviewed |

## Verification assets owned by this boundary

| Path | Consumer / suite | #138 status |
| --- | --- | --- |
| `frontend/store-manager-dashboard/standalone-tests/staff-login.e2e.ts` | standalone staff-login E2E suite | Not run in #138 |
| `frontend/store-manager-dashboard/tests/branch-settlements.e2e.ts` | store-manager-dashboard browser suite (shared role harness) | Not run in #138 |
| `frontend/store-manager-dashboard/tests/dashboards.e2e.ts` | store-manager-dashboard browser suite (shared role harness) | Not run in #138 |
| `frontend/store-manager-dashboard/tests/expenses-vendors.e2e.ts` | store-manager-dashboard browser suite (shared role harness) | Not run in #138 |
| `frontend/store-manager-dashboard/tests/financial-reports.e2e.ts` | store-manager-dashboard browser suite (shared role harness) | Not run in #138 |
| `frontend/store-manager-dashboard/tests/order-fulfillment.e2e.ts` | store-manager-dashboard browser suite (shared role harness) | Not run in #138 |
| `frontend/store-manager-dashboard/tests/pos-sales.e2e.ts` | store-manager-dashboard browser suite (shared role harness) | Not run in #138 |
| `frontend/store-manager-dashboard/tests/product-marketing-scenes.e2e.ts` | store-manager-dashboard browser suite (shared role harness) | Not run in #138 |
| `frontend/store-manager-dashboard/tests/products.e2e.ts` | store-manager-dashboard browser suite (shared role harness) | Not run in #138 |
| `frontend/store-manager-dashboard/tests/returns.e2e.ts` | store-manager-dashboard browser suite (shared role harness) | Not run in #138 |
| `frontend/store-manager-dashboard/tests/staff-session.e2e.ts` | store-manager-dashboard browser suite (shared role harness) | Not run in #138 |
| `frontend/store-manager-dashboard/tests/staff-sessions.setup.e2e.ts` | store-manager-dashboard browser suite (shared role harness) | Not run in #138 |
| `frontend/store-manager-dashboard/tests/stock-transfers.e2e.ts` | store-manager-dashboard browser suite (shared role harness) | Not run in #138 |

Test assets are listed to preserve the route/test ownership map; they are not counted as source inventory or reported as run.

### Findings

No findings are recorded by #138 because the source-rule audit has not started. Do not treat this as a clean audit.

| Finding status | File:line | Vercel rule | Evidence | Impact | Priority | Disposition | Fix reference | Verification | Blockers |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| — | — | — | — | — | — | — | — | — | — |
