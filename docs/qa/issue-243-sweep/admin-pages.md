# Lane admin-pages: Admin panel page items (B1 to B9)

Branch `fix/243-admin-pages`, base `c7fc8fc6`. Tests in `frontend/Admin-panel/tests/`,
all tagged `issue-243`. The regression tests were committed first in `4ed53d27`,
and each fix followed in its own commit. Three later test commits made checks
able to fail: `f44c48d3` and `2f2ea011` for B9, `6fa54eac` for B8 (see those rows).

Every E2E run below ran from `frontend/Admin-panel` behind the machine-wide lock
with a fresh database. The red and first green runs used this command; the
others name their files (or `file:line`) in place of `--tag issue-243 --action-timeout 10000`:

```sh
mkdir -p ~/.cache/damascene-art && flock ~/.cache/damascene-art/e2e.lock timeout 45m \
  env E2E_DATABASE_PATH=/tmp/damascene-243-admin-pages-$(date +%s%N).sqlite \
  npx e2e run --tag issue-243 --retries 0 --action-timeout 10000 --output .e2e/runs/<name>
```

| Run (`--output` name) | Code | What ran | Result |
| --- | --- | --- | --- |
| `243-admin-pages-red1` | `c7fc8fc6` + tests `4ed53d27` | `--tag issue-243` | 9 failed, 1 passed (session setup), 1 m 59 s |
| `243-admin-pages-green1` | `b88fc85f` | `--tag issue-243` | 10 passed, 43 s |
| `243-admin-pages-files1` | `b88fc85f` | the files `admin-home-treasury`, `treasury-management`, `warehouse-fulfillment`, `financial-reports`, `orders-reviews`, `product-card-actions`, `stock-transfers`, `admin`, `dashboards`, `product-gallery`, `gallery-window-states`, `warehouse-allowances`, `notification-deep-links`, `--exclude-tag live-model` | 39 passed, 3 m 45 s |
| `243-admin-pages-b9-break-tabreset4` | B9 test as in `2f2ea011`; hub without `setProductAction(null)` on a tab click | `product-card-actions.e2e.ts:113` | failed at `:149` (stale «تعديل البطاقة» window) and `:167` (stale «نقل بضاعة» window) |
| `243-admin-pages-b8-break-datesort2` | B8 test as in `6fa54eac`; date sort value replaced by `() => 0` | `orders-reviews.e2e.ts:205` | failed at `:257`: days `13, 10, 15, 11, 14, 12` (Nov 2026) not ascending |
| `243-admin-pages-green3` | `6fa54eac` (the comment reworded after the run) | `orders-reviews.e2e.ts`, `product-card-actions.e2e.ts` | 7 passed (6 tests and session setup), 46 s |

No run made a model call (report `modelTokens` 0); the tests use locators only.

## Items

| Id | Checkbox in #243 | Test | Failure before the fix | Fix | Passing run | Notes and decisions |
| --- | --- | --- | --- | --- | --- | --- |
| B1 | Deleting a product card reports success only on success and explains 409/422 | `tests/product-card-actions.e2e.ts:22` | After the real 422 (open stock transfer) the toast «حُذف E2E Held Lantern …» showed and the confirm window closed, so `dialog 'حذف البطاقة' >> alert` found no node. | `cdf2b2bf` | `green1`, `files1`, `green3` | The 422 comes from a real open transfer; the 409 (gallery still publishing) is stubbed, since producing it needs a product request caught mid-publish. Copy chosen by field `product` (422) and status 409, never the server text. `ConfirmModal` gained an optional `error` prop. |
| B2 | Treasury «كشف» shows loading and errors and works after a failure | `tests/treasury-management.e2e.ts:274` | The button never set `aria-busy="true"` while the statement loaded, a 500 showed no «تعذّر تحميل كشف» alert, and a second «كشف» on the same site after the failure opened nothing. | `f57e0f55` | `green1`, `files1` | Each click loads the statement (aborting an older request); the failure alert has a retry. |
| B3 | Admin home: management treasury load failure shows a message and retry | `tests/admin-home-treasury.e2e.ts:163` | With `/api/admin/treasury/management` answering 500, the page had no «خزينة الإدارة» card and no withdrawal action, and nothing said why (`management-treasury-rail-card >> alert` found no node). | `63f8d0fd` | `green1`, `files1` | The card's place shows «تعذّر تحميل خزينة الإدارة.», the status-based reason and «إعادة المحاولة»; a retry brings back the card and «سحب نقد من متجر». A failed refresh keeps the last loaded card. New `ManagementTreasuryRailError` in `frontend/shared/DailyWorkbench.jsx` (staff-messages lane's file, additive optional props). |
| B4 | Inventory product details: online visibility switches show their error in the dialog | `tests/product-card-actions.e2e.ts:96` | After `PUT …/online-visibility` answered 500, `dialog 'Wooden Box' >> alert` found no node: the error showed nowhere in the window. | `d7db7719` | `green1`, `files1`, `green3` | `ProductDetailsDialog` takes `visibilityError` and shows it above its actions; closing the window clears it; the catalog hides its page copy of the error while the window is open. |
| B5 | Warehouse fulfillment shows the server's `status_label` | `tests/warehouse-fulfillment.e2e.ts:55` | A `received` allocation showed the raw text "received". | `6eea8403` | `green1`, `files1` | Statuses the warehouse acts on keep the page's wording; any other shows `status_label`, then «حالة غير معروفة». Tasks are stubbed: received and cancelled tasks need a whole online order run to reach. |
| B6 | Treasury report: Arabic movement names, no raw `site.timezone` | `tests/financial-reports.e2e.ts:316` | The movements table showed "treasury_withdrawal" and "site_cash_funding". | `ab2cbac0` | `green1`, `files1` | Type, direction and source use `frontend/shared/treasuryMovementLabels.mjs`. The heading drops the timezone and shows the day and time. Report data is stubbed. |
| B7 | Order opened from a direct link: the status list shows its real status | `tests/orders-reviews.e2e.ts:177` | Order `DA-E2E-77-DASHBOARD-SETTLEMENT` (status `completed`) opened from `?order=6` showed "new" in «حالة الطلب». | `0ddf7e76` | `green1`, `files1`, `green3` | The select starts at the loaded order's status unless the admin already picked one. |
| B8 | Orders table: sort icons sort or go; checkboxes go | `tests/orders-reviews.e2e.ts:205` | Before the fix: 7 selection checkboxes, and «المبلغ» had no `aria-sort` after a click (nothing sorted). The date half was first seen red only in the break run (`:257`). | `b88fc85f`, test `6fa54eac` | `green1`, `files1` (date half not yet able to fail), `green3` | Chosen: «المبلغ» and «تاريخ الطلب» sort the whole filtered list (ascending, then descending) instead of removing the icons; the checkboxes are gone (no bulk action used them). `6fa54eac`: all seeded orders are placed on the same day, so the date check passed whatever the order; the list answer now places the real orders on shuffled days. |
| B9 | Inventory tab: «تعديل البطاقة» reopens every time; «تحويل مخزون» selects the product | `tests/product-card-actions.e2e.ts:113` | Before the fix: «نقل بضاعة» in the inventory details only switched to the transfers tab (`dialog 'نقل بضاعة'` found no node). With the fix but without the hub's reset, a finished edit or transfer window reopened on every later visit to its tab (`:149`, `:167`, break run). | `a890adf7`, tests `f44c48d3`, `2f2ea011` | `green3` | The transfers tab opens its create window on that product, from a location that holds it; choosing a tab by hand drops the pending action, so neither window reopens later. The same action in the catalog row menu is wired too. «تعديل البطاقة» itself opened the window on each click before the fix; the stale reopen is the part the fix changes. `f44c48d3`: the test borrowed a product the B1 test creates and waited for a transfer card, so alone on a fresh database it failed before its checks; it now adds two products of its own. `2f2ea011`: its detour tapped back to «المنتجات» while the transfers tab was still loading, and the catalog came back as it was without reloading, so the stale-edit check could not fail; it now waits for the tab to load. |

## Findings left open

- The DataTable's sortable headers are clickable `th` cells without keyboard
  access (pre-existing, `src/components/ui/DataTable.jsx`); not changed here.
- The store-manager financial report page still shows the raw timezone (other
  lane's app); not changed here.
- The store-manager dashboard imports both changed shared components
  (`DashboardPage.jsx` uses `DailyWorkbench`, `ProductDetailsHost.jsx` uses
  `ProductDetailsDialog`). The new props are optional with empty defaults, but
  the store-manager suite was not run in this lane.
- No rendered comparison was made for the new error UI in B1 to B4, and no
  approved prototype covers it; each follows an existing page pattern.

## Owner questions

- B8: the sort icons now sort for real rather than being removed. Keep both
  columns sortable, or remove the icons?
- B1: wording of the two refusal messages (open transfer; photos still being
  published).
- B1 to B4: the new error UI (the confirm window's error line, the statement
  failure alert, the management treasury error card, the details window's
  visibility error) has no approved design; approve as built or send to a
  prototype session?
