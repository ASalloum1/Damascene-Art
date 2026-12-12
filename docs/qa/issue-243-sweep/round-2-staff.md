# Issue #243 round 2: lane staff

Branch `fix/243-r2-staff`, base `027fc913` (PR #267 head plus the latest
sandbox). The regression tests were committed first and each fix followed in
its own commit. Admin tests are in `frontend/Admin-panel/tests/`, store-manager
tests in `frontend/store-manager-dashboard/tests/`.

Every E2E run went through `~/.local/share/damascene-art/e2e-slot.sh timeout 45m`
from the app folder with `--retries 0` and a fresh
`E2E_DATABASE_PATH=/tmp/damascene-243r2-staff-<n>.sqlite`. Admin runs add
`--exclude-tag live-model`. Store-manager runs are
`npx e2e run tests/staff-sessions.setup.e2e.ts tests/<file>.e2e.ts`, each file
in its own stack. `internal-messages` runs with `--grep-invert` on the
credential-revocation test, as the isolated runner does. No test has an
`agent.*` step, so no run made a model call.

## Runs

| Run (`--output` name) | Code | What ran | Result |
| --- | --- | --- | --- |
| `243r2-staff-admin-red` | tests `8c7c0297` on the old code | Admin `product-card-actions`, `treasury-management`, `support-inbox`, `internal-messages`, `dashboards`, `users-stores`, `admin-home-treasury`, `qr-labels-offline` | 9 failed, 15 passed (4 m 23 s) |
| `243r2-staff-sm-red` | tests `c1bcee9b` on the old code | store-manager `dashboards`, `expenses-vendors`, `returns`, `pos-sales`, `internal-messages` in one stack | 10 failed, 8 passed. `dashboards` and `expenses-vendors` failed for the intended reasons; the other failures came after the revocation test signed the sessions out, so those files were run again alone (next three rows) |
| `243r2-staff-sm-red-pos-sales` | same | `pos-sales` alone | 1 failed, 4 passed |
| `243r2-staff-sm-red-returns` | same | `returns` alone | 1 failed, 2 passed |
| `243r2-staff-sm-red-internal-messages` | same | `internal-messages` without the revocation test | 1 failed, 3 passed |
| `243r2-staff-1610-break` | `bb3e1f3c` with the guarded line broken on purpose (below) | Admin `users-stores` | 1 failed, 2 passed |
| `243r2-staff-admin-full` | `92135b79` | the whole Admin suite | 29 files, 98 passed (11 m 5 s) |
| `243r2-staff-sm-green-<file>` | `92135b79` | store-manager `dashboards` (5), `expenses-vendors` (4), `returns` (3), `pos-sales` (5), `internal-messages` (4), `support-and-fulfillment` (4), `pos-draft-recovery` (2), `return-followups-loading` (2), `daily-log-returns` (1), `products` (5), each alone | all passed (counts include session setup) |
| `243r2-staff-13c-red` | `92135b79` with `fonts.js` from `027fc913` | Admin `qr-labels-offline` | 1 failed, 1 passed |
| `243r2-staff-13b-tm-red` | test `89f7d43d` on `92135b79` | Admin `treasury-management`, `--grep "names the online store by kind"` | 1 failed (4 soft assertions) |
| `243r2-staff-13b-tm-green` | `e62fd411` | Admin `treasury-management`, `admin-home-treasury`, `treasury-corrections`, `dashboards` | 18 passed |
| `243r2-staff-13b-details-red` | test `b9516516` on `e62fd411` | Admin `product-card-actions`, `--grep "English catalog"` | 1 failed (3 soft assertions) |
| `243r2-staff-13b-details-green` | `c4f2df75` | Admin `product-card-actions` | 5 passed |
| `243r2-staff-admin-full2` | `c4f2df75` | the whole Admin suite | 29 files, 99 passed (11 m 24 s) |
| `243r2-staff-13b-ledger-red` | test `816fc056` on `c4f2df75` | Admin `treasury-management`, `--grep "management ledger names"` | 1 failed (2 soft assertions) |
| `243r2-staff-13b-ledger-green` | `09a4f07e` | Admin `treasury-management`, `treasury-corrections` | 12 passed |
| `243r2-staff-cross-panel` | `09a4f07e` | store-manager `treasury-cross-panel` with `E2E_TREASURY_CROSS_PANEL=true`, `--strict-cache`: a real direct deposit and funding through the Admin UI, then the branch manager's statement | 1 passed |

Other checks, all on the final code:

- Backend: `php artisan test` passed 720 tests (9163 assertions), and `composer lint` (Pint) passed.
- `node --test shared/*.test.mjs` (from `frontend/`) passed 85 tests.
- The shared ESLint run, and `npm run lint` and `npm run build` in both dashboards: 0 errors. The only warnings were ones that existed before this lane.

## Error display rule (17.3 and Q52)

Each error display that PR #267 added or changed in this lane's files, with
its class:

| Display | File | Class | Now |
| --- | --- | --- | --- |
| B1 card delete refusals (422 open transfer, 409 still publishing) | `AdminCatalog.jsx` | operation | The app toast with the exact 16.6 text for 8 s. The confirm window closes. |
| B1 other delete failures | `AdminCatalog.jsx` | operation | Toast, «تعذّر حذف البطاقة.» or the status text from `apiErrorMessages.mjs` |
| B4 online visibility switch (product, store, order) | `adminOnlineVisibility.js` | operation | Toast; the details window and the page hold no error of their own |
| B2 «كشف» statement load failure | `TreasuryManagement.jsx` | load | Stays in place as a card on `--tm-surface` (white, navy-light in dark), with a warning icon and «إعادة المحاولة» as the app's button |
| B3 home management treasury load failure | `DailyWorkbench.jsx` | load | Stays the rail card with its retry; its title now leads with the danger-token warning icon |
| S2 POS «تثبيت البيع» refusal, «العودة للتعديل» failure | `PosSalesPage.jsx` | operation | Toast above the open review; the review keeps no error line |
| S2 POS lease 409 banner «الفاتورة مفتوحة في مكان آخر» with its retry | `PosSalesPage.jsx` | load (the draft cannot be loaded here) | Unchanged |
| S4 return draft save refusal, draft delete failure | `ReturnsPage.jsx` | operation | Toast |
| Returns order lookup refusal (not delivered, 404, saved amounts) | `ReturnsPage.jsx` | field | Under «رقم الطلب», with `aria-invalid` and `aria-describedby` on the input |
| Returns client-side draft checks (no unit chosen, and similar) | `ReturnsPage.jsx` | field/form | Unchanged |
| Internal conversation start and send | `InternalMessagesWorkspace.jsx` | operation | Toast through `notify` |
| Support start, claim, release, status, reply | `SupportInboxPanel.jsx` | operation | Toast through `notify` |
| Fulfillment message send | `FulfillmentMessagesPanel.jsx` | operation | Toast through `notify` |
| Messaging list, thread, contacts and customers load banners | the three panels | load | Unchanged (banner with retry) |
| M4 gallery save errors (upload, delete, reorder, main photo) | `ProductGalleryGrid.jsx` / `ProductGalleryEditor.jsx` | operation | **Not changed.** See "Open" below. |
| 16.13 expense category missing | `ExpensesVendorsPage.jsx` | field | Under «التصنيف» |

A panel without a `notify` prop keeps its old inline error, so a page that
has not passed one yet still shows the error. The Admin `Messages.jsx` and the
store-manager `MessagesPage.jsx` pass their `showToast`.

## Items

### Error display rule (B1, B4, B2, B3, S2, S4, messaging)

- Tests:
  - `product-card-actions.e2e.ts`: «deleting a product card …» (both refusals as a toast with the exact text, shown at opacity 1 in the viewport, no window left open) and «a failed online visibility switch shows its error as the app toast».
  - `treasury-management.e2e.ts`: «the treasury statement button …». The failure has «إعادة المحاولة», and its background equals the sites panel's card surface.
  - `support-inbox.e2e.ts`: a failed support start shows a toast and no alert in the dialog.
  - Admin and store-manager `internal-messages.e2e.ts`: «a failed internal message send shows the app toast and keeps the draft».
  - `pos-sales.e2e.ts`: «the POS explains a draft held elsewhere …», with toasts for the 409 sale and the failed return to editing, and no alert in the review.
  - `returns.e2e.ts`: «the returns page speaks Arabic …», covering the lookup field error, the draft save 422 toast and the draft delete 500 toast.
- Red: `243r2-staff-admin-red`. There was no toast in the region for B1, B4, the internal send and the support start; the alert stayed in the main area or dialog; the statement card background was `rgba(192, 57, 43, 0.133)`. The store-manager reruns had 3, 2 and 6 soft failures. The returns run also showed «not described»: no `aria-invalid` on «رقم الطلب».
- Fixes:
  - `6f1ce373` B1 and B4;
  - `8af70cb5` B2;
  - `93c56231` B3, a polish only, with no behaviour test (the existing «a failed management treasury load on the home page …» stays green);
  - `2eedde20` POS;
  - `f919fa89` returns;
  - `92135b79` messaging.
- Green: `243r2-staff-admin-full` and `243r2-staff-admin-full2`, `243r2-staff-sm-green-*`.

### 16.10 New manager for a store left «بدون متجر»

- Test: `users-stores.e2e.ts`, «an admin clears a store phone, then a manager phone and store …». After «المدير: —», the test creates a new «مدير متجر» for that store from «إضافة مستخدم جديد» (POST 201). It then checks that the users row shows the store and the store card shows `المدير: Next Manager …`.
- It passed on the old code, so the path already worked and needs no fix. To see the test fail, `BackofficeService::createUser` was broken on purpose with `->whereNotNull('store_manager_id')` on the store update: the assignment then only replaces an existing manager. `243r2-staff-1610-break` failed with «the users row has no store». The break was reverted before any commit.
- Green: `243r2-staff-admin-full`.

### 16.13 Expense category starts empty for both roles

- Tests: `expenses-vendors.e2e.ts`, «a branch manager must choose …» and «a online manager must choose …». The category starts at `''`. Saving shows «اختر تصنيف المصروف.» in the dialog, sets `aria-invalid`, and sends no POST. After choosing «نقل», the saved row says «نقل» and one POST went out.
- Red: `243r2-staff-sm-red`, both roles: `toHaveValue` expected `""`, observed `"supplies"`.
- Fix `f935f714`. Green: `243r2-staff-sm-green-expenses-vendors` (4 passed).

### 16.20 «مدير المتاجر» in the claim messages

- Test: `frontend/shared/internalMessagingApi.test.mjs`, «the claim messages name the admin «مدير المتاجر»», plus the English expectations ("the Stores Manager").
- Red: 3 passed, 2 failed. Fix `8a156e66`. Green: 5 passed.

### 13a Funding dialog after «إيداع مباشر»

- Cause: `ManagementOperationDialog` copied `managementBalance` into state when it mounted. It was opened while the home page was still reloading after the deposit, so it kept `0.00 $` and sent it as `management_expected_balance`.
- Test: `admin-home-treasury.e2e.ts`, «the funding dialog opened during the reload after a deposit takes the new management balance». The test holds the reload deterministically and releases it after «تغذية متجر» opens.
- Red: `243r2-staff-admin-red`: the dialog showed «خزينة الإدارة 0.00 $».
- Fix `dfb1f87f`: the dialog takes the page's balances whenever they change, adjusting its state during render. Green: `243r2-staff-admin-full`. The real-backend deposit then funding flow passed in `243r2-staff-cross-panel`.

### 13b English names of the two system locations

- Tests:
  - backend `tests/Feature/System/DashboardEnglishStoreNamesTest.php` (4 tests);
  - `frontend/shared/storeDisplayName.test.mjs`;
  - Admin `dashboards.e2e.ts` (sites table "Online Store");
  - store-manager `dashboards.e2e.ts` (heading "Online Store: Home");
  - `product-card-actions.e2e.ts` «the English catalog names the central warehouse by kind» (the catalog row, then «Stock by Store» in the details window);
  - `treasury-management.e2e.ts` «the English treasury page names the online store by kind» and «the English management ledger names the online store by kind».
- Red:
  - backend: 4 failed;
  - helper (identity stub): 2 passed, 1 failed;
  - `243r2-staff-admin-red` and `243r2-staff-sm-red`: Arabic names in the English cells;
  - `243r2-staff-13b-tm-red`;
  - `243r2-staff-13b-details-red`;
  - `243r2-staff-13b-ledger-red`.
- Fixes:
  - `4b0c77c0` backend: `DashboardService::englishStoreName`;
  - `d03973db` workbench and catalog cells (`shared/storeDisplayName.mjs`);
  - `e62fd411` treasury page and dialogs;
  - `c4f2df75` details window;
  - `09a4f07e` the management ledger's store column.
- Green: backend 4 passed, plus the full suite; helper 3 passed; `243r2-staff-sm-green-dashboards`; `243r2-staff-13b-tm-green`; `243r2-staff-13b-details-green`; `243r2-staff-13b-ledger-green`.
- Scope: only the online store and the central warehouse, by `kind`. Branches keep their stored name. No schema change.

### 13c QR label PDF fonts offline

- Test: `qr-labels-offline.e2e.ts` (new). It aborts every request to fonts.googleapis.com and fonts.gstatic.com and selects two products. «تنزيل PDF للمطبعة» must then make a PDF that embeds Tajawal and show «جهزت ملصقات QR.»; «طباعة» must load the same kind of PDF into the print frame. `/fonts/Tajawal-Regular.ttf` must be served as a font. Commit `bb3e1f3c` made it pick any two listed products: earlier tests add products that sort first.
- Red: `243r2-staff-13c-red` (the old `fonts.js`): no «جهزت ملصقات QR.» toast.
- Fix `9324fa92`: the store-manager dashboard's `Tajawal-Regular.ttf` and `Tajawal-Bold.ttf` are copied into `Admin-panel/public/fonts/` and loaded through `import.meta.env.BASE_URL`.
- Green: `243r2-staff-admin-full`. A production build with `APP_BASE_PATH=/admin/` resolves the URL to `/admin/fonts/Tajawal-Regular.ttf` and copies both files to `dist/fonts/`.

## Screenshots

Under `/home/asalloum1/.cache/damascene-art/243-round2-shots/staff/` (not in
the repository), AR/EN × light/dark, taken by an uncommitted scratch test on
`09a4f07e` (run `243r2-staff-shots2`):

- `statement-load-failure-*` is the B2 card;
- `delete-refusal-toast-*` is B1 (409);
- `visibility-failure-toast-*` is B4.

Before each capture the test checked that the element was in the viewport at
opacity 1.

## Open for the owner/coordinator

- **M4 gallery errors are not a toast yet.** `ProductGalleryEditor` is used only through `shared/LiveCardGallery.jsx`, which lane flows owns. Passing a `notify` there, with AdminCardGallery and the store-manager ProductsPage, is a change to that lane's file. The M4 inline-confirm layout was left as it is.
- **B1 closes the confirm window on a refusal.** The toast carries the reason. The owner may prefer the window to stay open.
- **Toast duration.** The B1 toast stays 8 s so both refusal sentences can be read. The toast's progress bar animation is fixed at 4 s in the Toast CSS, which is not this lane's file, so the bar ends before the toast does.
- **Not converted, by classification:**
  - the POS lease banner (a load state with its retry, kept as it is, not restyled);
  - `DailyWorkbench.runMutation` feedback (M2), which PR #267 changed but which is outside this brief.
- **13b cells not covered:**
  - `TreasuryCorrections.jsx` dialog titles;
  - the financial reports;
  - `StockTransferParts.jsx` (lane flows).
- **Seen while testing, left as they were (outside this brief):**
  - the Admin users table dates use Eastern Arabic digits (١٢/١٢/٢٠٢٦), against the Western-digits rule;
  - English pages show Arabic category names (stored names);
  - in dark mode the Admin products page keeps light table rows, and the «ظهور منتجات المتاجر أونلاين» heading has almost no contrast.
- **Files outside the brief's list:**
  - Admin `pages/admin/Messages.jsx` and store-manager `pages/MessagesPage.jsx` (passing `notify`);
  - Admin `components/ui/ConfirmModal.jsx` and `.module.css` (the error slot that only B1 used is removed);
  - `adminOnlineVisibility.js` and `AdminProductDetails.jsx` (B4 and 13b);
  - `TreasuryDialogs.jsx` (13a, 13b);
  - `shared/ProductDetailsDialog.module.css`;
  - `shared/storeDisplayName.mjs` (new).

## Not verified

- The full store-manager isolated runner (`npm run test:e2e:ci`). Its affected and dependent files ran green one by one; the coordinator runs the full runner.
- A served `/admin/` deployment printing QR labels. Only the build output's font URL was checked.
- Visual comparison with an approved reference: the screenshots are for the owner's review, and no reviewer other than the implementer has compared them yet.
- Live-model steps: none exist in these tests (zero model calls).
- These toast paths changed without their own test seen failing first: the support claim, release, status and reply failures (only the support start is tested); the fulfillment message send failure; the internal conversation start failure (only the send is tested); and B1's generic delete failure (only the 422 and 409 refusals are tested). They share the code of the tested paths (`notify`, `reportFailure`, the same `showToast` call).
- B3's warning icon: no test or screenshot checks it, in light or dark.
