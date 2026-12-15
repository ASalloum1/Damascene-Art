# Staff header controls

The [owner's rule](../../agents/approved-ui.md#language-and-appearance-controls) supersedes the repeated controls on the [#165 workbenches](165.md#pinned-references). The existing references are [home B, fd5a5ef1](https://github.com/ASalloum1/Damascene-Art/commit/fd5a5ef1d6d8c72771dbbe1fc0c1ba9aa26572fa) and [treasury A, a4e996fd](https://github.com/ASalloum1/Damascene-Art/commit/a4e996fd99d41bb973325a82c2d71bcf1ca7d574). This check covers the controls on the rendered pages at `fc0689f1bad937507ad1741556fbe7148cc554f1`, based on `5e2dcda3`.

## Inventory

| Page | Change | What stays |
| --- | --- | --- |
| Admin home, branch home and online manager home | Removed language, light/dark and refresh buttons from `shared/DailyWorkbench.jsx`. Removed unused props and icons from Admin `Dashboard.jsx` and store `DashboardPage.jsx`. | Business day, live and post-action refresh, workbench load retry and Admin treasury card retry. |
| Admin treasury management | Removed the always-visible refresh action labelled «إعادة المحاولة» / “Try again” and its wrapper. This page already used the header for language and appearance. | Load and statement error retries, refresh after posting and conflict recovery. |

Both staff headers (`TopBar.jsx` and `Header.jsx`) use `shared/StaffHeaderControls.jsx`. Open the account menu to change language or choose system, light or dark appearance.

The source search covered the three apps and shared components, including preference setters, `AuthPreferenceControls`, switch labels and both workbench callers. These surfaces keep their existing behavior.

- Shared `StaffLoginForm.jsx`, Admin `SessionScreen.jsx` and store `AuthContext.jsx` keep their login and session-state preferences. The 403 and 404 routes are unchanged. `StaffRouteStatus.jsx` itself renders no preference picker.
- Customer `LoginPage.jsx`, `RegisterPage.jsx`, session states in `App.jsx` and `ContactPage.jsx` keep their selectors. The customer `Navbar.jsx` has no language or appearance controls. Removing Contact's selectors would remove access there. Whether to add them to the navbar remains an owner decision. No customer code or dependency of the storefront changed.

## Existing test coverage

The Admin and store `dashboards.e2e.ts` flows and Admin `admin-home-treasury.e2e.ts`, `product-card-actions.e2e.ts`, store `spec127-design-boundaries.e2e.ts` and `treasury-cross-panel.e2e.ts` now select preferences in the account menu. Only setup and interaction steps changed. No assertion changed or was added, so there is no new red-first assertion evidence. Existing checks cover direction, theme, translated content, dialogs and mobile layout. The captures document removal of the row controls.

## Checks

The staff runs used `e2e-slot.sh timeout 45m` serially with fresh SQLite files, zero retries and strict replay. The first setup specified an output folder outside the app. Admin rejected it and the store inventory was stopped before execution. The actual runs used app-local `.e2e/controls-fc0689f1/` report folders and retained the replay caches.

| Check | Result |
| --- | --- |
| Admin `npm run test:e2e -- --strict-cache --exclude-tag live-model --retries 0` | 137 business tests and 1 setup passed across 37 files. One live-model test excluded. |
| Store `E2E_TREASURY_CROSS_PANEL=true npm run test:e2e:ci` | 112 of 113 business tests passed across 41 isolated groups. All 33 setup executions passed. The opt-in cross-panel test failed after the header checks. |
| Customer | No import of the changed workbench or staff pages. Customer E2E omitted. |
| All three apps | `npm ci`, Vite 8.0.16, `npm run lint` and `npm run build` passed. Existing lint warnings in Admin Toast and MarketingScenePage, store MarketingScenePage and customer visualSearchApi.mock and useSceneEditor (2, 1 and 3 warnings respectively). Both staff builds warned about chunks over 500 kB. |
| Store `npm run verify:zxing-patch` and root `node --test frontend/tests/western-digits.test.mjs` | Passed. The requested production diff scan found 0 mock-data matches. |

Both reports show zero model tokens and zero calls per step. No live agent judgments or new recordings. These are seeded local runs with the stacks' service stand-ins.

### Open failure in the opt-in store test

`treasury-cross-panel.e2e.ts:212` could not find the funding row in the report. The edited account-menu steps, dark English statement at 390 px and return to Arabic all passed. The trace shows business day `14/12/2026` and the report date input set to `2026-12-15`. The isolated database records funding at `2026-12-14 21:53:16` UTC, already the next day in Damascus. `DashboardService.php` and `FinancialReportService.php` use the app timezone (UTC), while `FinancialReportsPage.jsx:23` defaults to the browser's local day. The report, reload and subsequent notification checks remain unverified. The date behavior and assertion were left intact.

## Rendering and Web Design Guidelines review

| Seeded view | Visible result |
| --- | --- |
| [Admin home, Arabic light, 1440 × 900](withdraw-header-controls/fc0689f1/admin-home-ar-light.png) | Business day alone above the navy heading. Account button remains in the header. |
| [Branch home, Arabic light, 1440 × 900](withdraw-header-controls/fc0689f1/branch-home-ar-light.png) | Business day alone, both branch actions retained. |
| [Admin treasury, Arabic light, 1440 × 900](withdraw-header-controls/fc0689f1/treasury-ar-light.png) | Title, icon and description above the summary, with no page refresh button. |
| [Admin home, English dark, 390 × 844](withdraw-header-controls/fc0689f1/admin-home-en-dark-390.png) | Account button remains reachable and business-day text aligns to the start in LTR. |

The document width matched the viewport in all four captures. No new accessibility or layout finding in the changed controls. One existing localization concern remains at `dailyWorkbenchHelpers.mjs:42`, where the business day uses fixed day/month/year order in both languages. Chrome produced the captures after the CLI's pinned Chromium executable proved unavailable. Rendering only, with no independent prototype comparison or sign-off. The online manager and other viewport, language and theme combinations were not captured.
