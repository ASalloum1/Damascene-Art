# Lane admin-pages: Admin panel page items (B1 to B9)

Branch `fix/243-admin-pages`, base `c7fc8fc6`. Tests in `frontend/Admin-panel/tests/`,
all tagged `issue-243`; regression tests committed first in `4ed53d27`, each fix
in its own commit after it. `f44c48d3` later made the B9 test independent of the
other tests' data (see B9).

Every E2E run below ran from `frontend/Admin-panel` behind the machine-wide lock
with a fresh database. The red and green runs used this command; the others
name their files (or `file:line`) in place of `--tag issue-243 --action-timeout 10000`:

```sh
mkdir -p ~/.cache/damascene-art && flock ~/.cache/damascene-art/e2e.lock timeout 45m \
  env E2E_DATABASE_PATH=/tmp/damascene-243-admin-pages-$(date +%s%N).sqlite \
  npx e2e run --tag issue-243 --retries 0 --action-timeout 10000 --output .e2e/runs/<name>
```

- Red run (`243-admin-pages-red1`, tests at `4ed53d27`, code at `c7fc8fc6`):
  9 failed, 1 passed (the admin session setup), 1 m 59 s.
- Green run (`243-admin-pages-green1`, code at `b88fc85f`): 10 passed, 0 failed,
  43 s.
- Touched files run (`243-admin-pages-files1`, code at `b88fc85f`): the files
  `admin-home-treasury`, `treasury-management`, `warehouse-fulfillment`,
  `financial-reports`, `orders-reviews`, `product-card-actions`,
  `stock-transfers`, `admin`, `dashboards`, `product-gallery`,
  `gallery-window-states`, `warehouse-allowances` and `notification-deep-links`
  with `--exclude-tag live-model`: 39 passed, 0 failed, 3 m 45 s.
- B9 break run (`243-admin-pages-b9-break-tabreset3`, test at `f44c48d3`, hub
  without its tab reset): failed at `tests/product-card-actions.e2e.ts:165`, the
  «نقل بضاعة» window reopened by itself. Restored, the file
  (`243-admin-pages-cardactions-green2`): 4 passed (3 tests and the session
  setup), 0 failed.

No run made a model call (report `modelTokens` 0); the tests use locators only.

## Items

| Id | Checkbox in #243 | Test | Failure before the fix | Fix | Notes and decisions |
| --- | --- | --- | --- | --- | --- |
| B1 | Deleting a product card reports success only on success and explains 409/422 | `tests/product-card-actions.e2e.ts:22` | After the real 422 (open stock transfer) the toast «حُذف E2E Held Lantern …» showed and the confirm window closed, so `dialog 'حذف البطاقة' >> alert` found no node. | `cdf2b2bf` | The 422 comes from a real open transfer; the 409 (gallery still publishing) is stubbed, since producing it needs a product request caught mid-publish. Copy by field `product` (422) and status 409, never the server text. `ConfirmModal` gained an optional `error` prop. |
| B2 | Treasury «كشف» shows loading and errors and works after a failure | `tests/treasury-management.e2e.ts:274` | The button never set `aria-busy="true"` while the statement loaded, a 500 showed no «تعذّر تحميل كشف» alert, and a second «كشف» on the same site after the failure opened nothing. | `f57e0f55` | Each click loads the statement (aborting an older request); the failure alert has a retry. Alert built from the page's existing error pattern, no prototype for it. |
| B3 | Admin home: management treasury load failure shows a message and retry | `tests/admin-home-treasury.e2e.ts:163` | With `/api/admin/treasury/management` answering 500, the page had no «خزينة الإدارة» card and no withdrawal action, and nothing said why (`management-treasury-rail-card >> alert` found no node). | `63f8d0fd` | The card's place shows «تعذّر تحميل خزينة الإدارة.», the status-based reason and «إعادة المحاولة»; a retry brings back the card and «سحب نقد من متجر». A failed refresh keeps the last loaded card. New `ManagementTreasuryRailError` in `frontend/shared/DailyWorkbench.jsx` (staff-messages lane's file, additive props only). |
| B4 | Inventory product details: online visibility switches show their error in the dialog | `tests/product-card-actions.e2e.ts:96` | After `PUT …/online-visibility` answered 500, `dialog 'Wooden Box' >> alert` found no node: the error showed nowhere in the window. | `d7db7719` | `ProductDetailsDialog` takes `visibilityError` and shows it above its actions; closing the window clears it; the catalog hides its page copy of the error while the window is open. |
| B5 | Warehouse fulfillment shows the server's `status_label` | `tests/warehouse-fulfillment.e2e.ts:55` | A `received` allocation showed the raw text "received". | `6eea8403` | Statuses the warehouse acts on keep the page's wording; any other shows `status_label`, then «حالة غير معروفة». Tasks are stubbed: received and cancelled tasks need a whole online order run to reach. |
| B6 | Treasury report: Arabic movement names, no raw `site.timezone` | `tests/financial-reports.e2e.ts:316` | The movements table showed "treasury_withdrawal" and "site_cash_funding". | `ab2cbac0` | Type, direction and source use `frontend/shared/treasuryMovementLabels.mjs`. The heading drops the timezone and shows the day and time. Report data is stubbed. |
| B7 | Order opened from a direct link: the status list shows its real status | `tests/orders-reviews.e2e.ts:177` | Order `DA-E2E-77-DASHBOARD-SETTLEMENT` (status `completed`) opened from `?order=6` showed "new" in «حالة الطلب». | `0ddf7e76` | The select starts at the loaded order's status unless the admin already picked one. |
| B8 | Orders table: sort icons sort or go; checkboxes go | `tests/orders-reviews.e2e.ts:205` | The table showed 7 selection checkboxes, and «المبلغ» had no `aria-sort` after a click (nothing sorted). | `b88fc85f` | Chosen: «المبلغ» and «تاريخ الطلب» sort the whole filtered list (ascending, then descending) instead of removing the icons; the checkboxes are gone (no bulk action used them). Owner question below. |
| B9 | Inventory tab: «تعديل البطاقة» reopens every time; «تحويل مخزون» selects the product | `tests/product-card-actions.e2e.ts:113` | «نقل بضاعة» in the inventory details only switched to the transfers tab: `dialog 'نقل بضاعة'` found no node. With the fix but without the hub's reset on a tab click, the window reopened on a later visit to the transfers tab (`:165`, break run). | `a890adf7`, test `f44c48d3` | The transfers tab opens its create window on that product, from a location that holds it; choosing a tab by hand drops the pending action. The same action in the catalog row menu is wired too. The «تعديل البطاقة» rounds already passed before the fix (see below). `f44c48d3`: the test first borrowed a product the B1 test creates and waited for a transfer card, so alone on a fresh database it failed before its checks; it now adds two products of its own and waits for the tab to load. The red run above used the earlier version, whose failing check is unchanged. |

## Findings left open

- B9's first half: «تعديل البطاقة» opened the edit window on both rounds before
  the fix, and no stale edit window appeared on a later visit to the products
  tab, even with the hub's reset removed. The test keeps both checks, but no
  run showed them red; the defect the sweep saw there was not reproduced.
- The DataTable's sortable headers are clickable `th` cells without keyboard
  access (pre-existing, `src/components/ui/DataTable.jsx`); not changed here.
- The store-manager financial report page still shows the raw timezone (other
  lane's app); not changed here.

## Owner questions

- B8: the sort icons now sort for real rather than being removed. Keep both
  columns sortable, or remove the icons?
- B1: wording of the two refusal messages (open transfer; photos still being
  published).
- B2 and B3: the failure alert in the statement area and the management
  treasury error card follow existing page patterns; no approved prototype
  covers them.
