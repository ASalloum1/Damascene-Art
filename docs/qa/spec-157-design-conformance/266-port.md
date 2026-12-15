# #266 · Round 1, sales and receivables

Owner review pending, 15 December 2026. This is the first port for [#266](https://github.com/ASalloum1/Damascene-Art/issues/266), [B164-09 and B164-10](README.md) under #157. The application revision in every capture is `4f59bb4feb9a13f56dc1d995e5d7b9c2efe62a10`, based on sandbox `a5e14f87`. The implementer prepared these comparisons. Independent review, the popup decision, the complete state matrix and final functional QA remain open.

## References and port

- [#265 run and files](https://github.com/ASalloum1/Damascene-Art/issues/265#issuecomment-7630438484), local `prototype/265-sales-receivables` at `2db1f744931c7d31903d2af8af402c3f4b886bf1`, forked from `eeef3411`. The reference ran in a detached checkout with `npm run prototype:265`, variant C, real data mode. The [13 December owner decisions 39–44](https://github.com/ASalloum1/Damascene-Art/issues/265#issuecomment-7666981144) take precedence over the original screens.
- From that commit’s `frontend/shared/prototype265/` into [shared reports](../../../frontend/shared/reports/), `SalesC.jsx` and its CSS module became `SalesReport.jsx` and its styles. The totals, daily bars, details and admin analytics follow C. Day headings, counts, subtotals and separated groups follow the online ledger in `SalesB.jsx` and its CSS. Both sales and refunds group by the API report timezone, newest first. Today follows the viewer’s calendar as in the prototype. Around midnight this can differ from the server’s day.
- `ReceivablesC.jsx` and its CSS became `Receivables.jsx` and its styles. The balance table, online payment form and status lanes follow C. Light mode uses stronger text and borders. Lane edges, dots, counts and inset cards follow the [approved #244 round 5 board](https://github.com/ASalloum1/Damascene-Art/issues/244#issuecomment-7665443514) at [98790447](https://github.com/ASalloum1/Damascene-Art/commit/98790447), consulted through [the board in sandbox](../../../frontend/shared/specialRequests/RequestsBoard.module.css) at `a5e14f87`. Payments have four states. The manager and admin see only authorized records.
- Adapted `ReportParts.jsx`, `parts.module.css`, `reportFormat.js`, both models and the load/scope hooks. No prototype bar, simulated states, prototype data or design selector entered the apps. The payment popup query is temporary.

## Role wiring and retained decisions

| Role | Sales | All-date payments |
| --- | --- | --- |
| Branch | Own in-store sales. Refunds paid here on online orders are owed back and do not reduce branch sales. | «مستحقّات الأونلاين» shows one branch. Record cash received, including partial receipts. |
| Online | Online sales and refunds by refund date. | «مستحقّات الفروع» shows balances and amounts available. Send and follow payments. |
| Admin | All stores or one store, «التقرير» and «التحليلات». | «مستحقّات الفروع» permits personal receipt and documented release of an open shortage. |

[Manager hub](../../../frontend/store-manager-dashboard/src/pages/ReportsHubPage.jsx) uses the signed-in store API. [Admin hub](../../../frontend/Admin-panel/src/pages/admin/AdminReportsHub.jsx) uses the admin reporting, store and branch settlement endpoints. Both mount the same two reports.

- **40, 43 and 44.** Sales opens on today unless a date or range is supplied. Admin analytics keeps the period and store selection. Under the store ranking, best sellers use the new admin-only `top_products` field of the [financial report](../../../backend/app/Services/treasury/FinancialReportService.php). It sums units in the same online orders and POS sales, taking the top ten with a product ID tie-break. The old unfiltered ranking cannot supply these figures. See [API contract](../../api.md).
- **41.** Removed the duplicate settlement view from the financial pages. Old `section=settlements` links select `tab=settlements`. The board loads the entire settlement list without period filters. Existing payment links open the named record. The previous standalone page files remain unmounted.
- **42.** The expense section shows both period totals and links to «المصاريف والدفعات». Its destination has no period selector. Fixed the report’s omission of online store expenses and vendor payments from the online and combined scopes.
- **#164, #192 and ADRs 0013, 0019–0021.** Keep «متجر» in the admin filter and rankings, distinct POS/online cash treatment, and count links to Treasury. «تغذية متجر», withdrawals, adjustments and reversals belong to Treasury. There was no additional funding action on these tabs. B164-08 is unchanged and awaits separate decisions.
- **ADR 0012 and #76.** Show the payment history, held amounts, outstanding balance and credited receipts. Receipt allows zero. Release requires a reason. The same unchanged submission reuses its idempotency key after a failure. Only admin may release. Existing record links retain the payment identifier.
- **ADRs 0037–0039 and PR #295.** Western digits in both languages, English product name with original fallback, isolated short user values and automatic paragraph direction. The header owns language, theme and refresh. Only load failures offer a retry.

## Owner preview

Use separate browser profiles for staff sessions on the same host. Sign in first at `/staff/login`, then open the reports. The local URLs below expire with the temporary stacks. The week of 9–15 December includes the fixtures even if today alone has no sales.

| Preview | Seeded account | Page |
| --- | --- | --- |
| Admin | `admin@example.com` | [Analytics](http://127.0.0.1:5367/reports?tab=sales&from=2026-12-09&to=2026-12-15&view=analytics) |
| Branch | `manager1@example.com` | [Online receivables](http://127.0.0.1:5366/store/reports?tab=settlements) |
| Online | `online.manager@example.com` | [Sales](http://127.0.0.1:5366/store/reports?tab=sales&from=2026-12-09&to=2026-12-15) and [branch dues](http://127.0.0.1:5366/store/reports?tab=settlements) |
| Approved C | Same roles | [Admin](http://127.0.0.1:5368/admin/reports?tab=sales&variant=C&from=2026-12-09&to=2026-12-15) and [managers](http://127.0.0.1:5368/store/reports?tab=settlements&variant=C) |

Choose a centered payment dialog using the same open admin shortage. The role and payment state control the available actions in all three versions.

- [A, stacked](http://127.0.0.1:5367/reports?tab=settlements&settlement=1&detailsVariant=A) shows history above actions. This is the temporary default.
- [B, split](http://127.0.0.1:5367/reports?tab=settlements&settlement=1&detailsVariant=B) shows history beside actions on wide screens and stacks them on phones.
- [C, balance first](http://127.0.0.1:5367/reports?tab=settlements&settlement=1&detailsVariant=C) emphasizes outstanding cash, then actions and expandable history.

Remove the other two layouts and `detailsVariant` after the owner chooses.

## Comparisons

Each image reads left to right, approved C followed by the port. The last image shows the original detail panel followed by A, B and C. Each width and height is per screen. Differences in the prototype toolbar, in-page refresh, period selector for dues, day groups, board styling, payment dialog and best sellers reflect the decisions above.

| Role and state | Language and theme | Viewport | Capture |
| --- | --- | --- | --- |
| Admin sales, analytics | Arabic light | 1440 × 1480 | [Admin analytics](266/port/4f59bb4f/admin-analytics.png) |
| Branch receivables, all four states | Arabic light | 1440 × 900 | [Branch board](266/port/4f59bb4f/branch-dues.png) |
| Online sales, last seven days | Arabic light | 1440 × 1480 | [Sales ledger](266/port/4f59bb4f/online-sales.png) |
| Online dues and send form | Arabic light | 1440 × 900 | [Online board](266/port/4f59bb4f/online-dues.png) |
| Branch receivables, in transit | English dark | 390 × 844 | [Branch phone](266/port/4f59bb4f/branch-mobile.png) |
| Admin, open $20 shortage | Arabic light | 1440 × 900 | [Payment details](266/port/4f59bb4f/payment-details.png) |

The two built stacks used fresh SQLite files. The default manager seed lacked payments and the admin seed only had shortages. Used the existing dashboard settlement seeder and settlement service on disposable databases to cover sales on two days, returns, in transit, short, received and resolved. Each built database has five payments and two return visits. The approved prototype runs its own richer dataset. Counts, amounts, dates and references differ. The admin shortage is BS-0003 in the reference and BS-0001 in the port. Some test orders have no reference and show a dash. Neither built preview has POS sales. Only the admin database has a store expense and a vendor payment. These captures cannot establish equal-data parity.

## Checks and gaps

- `npm ci` in all three apps, manager `npm run verify:zxing-patch`, Vite 8.0.16 throughout the port. Each app passed `npm run lint` and `npm run build`. Separate ESLint on shared reports passed. Existing lint warnings remain in admin Toast and both MarketingScenePage files, plus three unused lint suppressions in customer visual search and scene editing. Both staff builds warn about chunks above 500 kB.
- PHPUnit first failed for the missing product ranking and omitted online expenses. After the fixes, `vendor/bin/phpunit --do-not-cache-result tests/Feature/System/{FinancialReports,BranchSettlement,ExpensesVendors}SystemTest.php` passed 13 tests and 546 assertions. Pint passed on changed PHP files. The requested production diff scan found 0 matches.
- Browser captures used Playwright CLI against isolated Laravel/Vite stacks. No fixture responses were intercepted. No E2E suite, replay, exploration or live model ran in this round. Final QA still needs both admin suites and the isolated manager runner, including changed selectors, payment writes, old links, loading, errors, empty states and the remaining language/theme/viewport combinations.
- Web Design Guidelines review covered form labels, inline errors, focus visibility, native dialogs, contrast, overflow and reduced motion. Corrected C’s keyboard order to match the visible order. At 390 px the balance table and status strip scroll horizontally within the page. A form draft can be lost when navigating away. Release uses the documented reason and submit action without a separate confirmation step. Keyboard and assistive-technology testing remains open.
- [#194 decision](https://github.com/ASalloum1/Damascene-Art/issues/194#issuecomment-7714937792) awaits a future status and backend. Exclusion of refused-at-the-door orders from sales and the no-fault refusal counter remain open. Staff-paid shipping appears in the expense total when recorded as an existing expense. No refusal records or counts were synthesized.
