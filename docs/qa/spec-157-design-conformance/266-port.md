# #266 · Sales and receivables

## Round 3 · owner decision and system theme, 15 December 2026

The owner chose [dialog A](http://127.0.0.1:5367/reports?tab=settlements&settlement=1) («بختار هاد التصميم»), confirmed the lower actions («اي خليه متل ما هو») and approved the rest of the port («باقي الاشياء بالنسبة ل 266 صحيحة»). These decisions supersede the alternatives in the earlier comparisons. The centered dialog keeps the timeline above the actions. For an open shortage the admin can record «استلمتُ بنفسي نقداً», then document «نقص لن يصل» with «سبب الحسم الموثّق». Receipt and release remain separate operations under [ADR 0012](../../../decisions/0012-branch-settlement-events.md) and #76. No submission logic changed.

### Cause and source differences

Both apps set `body[data-auth-theme]` and the layout’s `data-staff-theme` to the stored preference. With «النظام» the value stays `system`. The shells use the OS media query to choose the dark palette. The hub styles only matched explicit dark. On a dark OS the tab bar therefore kept a white background and beige border while inheriting cream text from the shell. The active and inactive buttons also kept the light palette. The in-store bar and legend in admin analytics had the same missing system selector.

Compared all 11 report files and both hub stylesheets against `2db1f744` again at `a7cdaa4e`. Eight report diffs match the round 2 audit exactly. The following entries cover all changes to that audit and the two hub files.

| Files | Remaining difference and authority | Other affected pages |
| --- | --- | --- |
| [Admin hub CSS](../../../frontend/Admin-panel/src/pages/admin/HubTabs.module.css) and [manager hub CSS](../../../frontend/store-manager-dashboard/src/pages/HubTabs.module.css) | The owner’s system-theme correction adds the explicit dark bar, border, tab and selection colors under the system preference and a dark OS. | Admin customer orders, including Fulfillment Tasks and All Orders, and online manager Customer Orders, including Orders and Returns. Only the common tab bars change. |
| [SalesReport.module.css](../../../frontend/shared/reports/SalesReport.module.css) | The same correction applies the explicit dark in-store color to the analytics mix and legend in system dark. | Admin sales analytics only. |
| [Receivables.jsx](../../../frontend/shared/reports/Receivables.jsx) and [Receivables.module.css](../../../frontend/shared/reports/Receivables.module.css) | The owner’s A decision retains the centered dialog rather than the prototype sidebar. Removed the alternative query selection, variant prop and attribute, split layout, collapsible history and balance-first styles. | All three roles’ payment details only. |

No global token, theme helper, Treasury content or order content changed. The rest of the source differences and their authority are in the round 2 table below.

### Browser evidence

[Admin receivables, Arabic RTL, 1440 × 1000, system preference on a dark OS](266/port/a7cdaa4e/admin-system-dark.png) shows the report tabs, balance table and all four lanes. The capture uses application revision `a7cdaa4e`.

The browser comparison failed before the fix on both staff apps. After the fix, 48 authenticated page loads passed across the three roles. System dark matched explicit dark on a light OS, and system light matched explicit light on a dark OS. Compared computed backgrounds, text, borders and color schemes for the tabs, segments, chart, tables, board, dialog and available controls, plus admin analytics and both order hub tab bars. In system dark the bar changed from RGB (255, 255, 255) to (37, 43, 74) and its border from (221, 208, 190) to (45, 52, 96). Checked the Arabic action labels and the two admin, one branch and zero online receipt/release forms. No payment was submitted.

All three app lints and builds and standalone shared report lint passed. The existing warnings listed below remain. Production diff scan returned 0 matches. This round used Playwright CLI with temporary fixtures, no live model calls or E2E replay. Full functional QA, unsampled viewport/language combinations and keyboard or assistive technology coverage remain open.

## Round 1 · initial port

The first port for [#266](https://github.com/ASalloum1/Damascene-Art/issues/266), [B164-09 and B164-10](README.md) under #157 used application revision `4f59bb4feb9a13f56dc1d995e5d7b9c2efe62a10`, based on sandbox `a5e14f87`. The implementer prepared the six initial comparisons at that revision.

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

The three alternatives in the initial comparison used the same open admin shortage. Only A remains available after round 3.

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

## Round 2 · source audit before owner review

Compared each of the 11 files in `frontend/shared/reports/` at `21f4961d`, then at `8df98a09`, with its source in `frontend/shared/prototype265/` at `2db1f744`. The two additional sources are the day groups in `SalesB.jsx` and `SalesB.module.css` at that same pin, and [the approved board](https://github.com/ASalloum1/Damascene-Art/issues/244#issuecomment-7665443514) in `frontend/shared/specialRequests/RequestsBoard.jsx` and `RequestsBoard.module.css` at `98790447`. No prototype files were modified. The images above document round 1 only.

Reproduce the file comparisons from the repository root with this loop.

```bash
for path in frontend/shared/reports/*; do
  file=${path##*/}
  source=${file/SalesReport/SalesC}
  source=${source/Receivables./ReceivablesC.}
  git diff -U0 "2db1f744:frontend/shared/prototype265/$source" "8df98a09:$path"
done
```

### Corrections to the first port

- Restored C’s exact daily chart, including the grid, label allocation, title, accessible figure and date formatting. Restored its 92-day calendar fill limit. Actual rows outside the filled range still create their own days. C’s original sales CSS rules are intact.
- Restored C’s tab list, panel associations, table component, English expenses label, refund column order, refund date heading, store scope sentence structure and refund-only stores in analytics. Restored B’s day headings, counts, spacing, mobile padding and shadows. Removed the extra wrapping, rendering hints and hover styling.
- Copied the pinned #244 board structure, counts, lane headers and dots, card containers, opening buttons, scrolling and phone controls. Removed the custom pseudo-element dots, hand-set card sizes, rendering hints and scrolling phone strip.
- Restored C’s shared grid, date controls, store selector width, segment spacing, loading shimmer, type sizes, heading wrapping, tap behavior and form layout. Restored the release reason below the amount/action row, original hint wording, default focus behavior and dark status colors. Removed extra field attributes and layout overrides absent from the source.

### Remaining differences by source

The line ranges below refer to the prototype side of the diff. Decisions 39–44 and the four notes refer to [the owner’s #265 approval](https://github.com/ASalloum1/Damascene-Art/issues/265#issuecomment-7666981144). Wiring covers [#266’s requirement](https://github.com/ASalloum1/Damascene-Art/issues/266) to use the real apps, roles, routes and API states and omit prototype-only paths.

| Source and area | Difference and authority |
| --- | --- |
| All files, imports, names and identifiers | #266 wiring and 39. Removed prototype headers, variant-specific comments, forced-state imports and unused B-only exports. Renamed C’s components and CSS modules to the app names, replaced prototype IDs with matching report label, panel, input and hint IDs, and changed logging contexts. No switcher, state query or alternate report screens. |
| SalesC.jsx 45–97, SalesC.module.css after 102 | #265 day-group note and 39. B’s ledger wraps C’s tables. Each tab filters its own rows, newest day first. Empty handling moved to the ledger. Headers show that tab’s count and subtotal, instead of B’s combined daily net. Date appears in the header, time in the report timezone in each row. Keys include the sales channel to distinguish overlapping POS and online IDs. Missing references show a dash. The only day CSS addition is B’s ledger and header rules, including the phone header padding. |
| SalesC.jsx 63–80, 161–208 | 40, 43 and #266 wiring. Report/analytics and sales/refunds/expenses use route state. A supplied range or date wins over today. Role-aware fetch keys, a stable callback, real store results and a store-load error with retry replace the prototype callbacks. PR #295 removes in-page refresh. |
| SalesC.jsx 72, 100–105 and added spending CSS | 42. The expense item table and mapping give way to the two period totals and a base-path-aware link to expense details. Reuses C’s totals and adds the summary row and link styles. |
| SalesC.jsx 116–156, including Analytics | 39, 40 and ADR 0013 require the actual channel mix. Zero sales gives both channels zero share in the bar, legend and accessible name. No synthetic sliver for a zero channel. 44 adds the period/store-filtered product ranking and empty state after the store ranking, reusing its CSS. ADR 0038 selects the English name when available. |
| SalesC.jsx 82–95, 143–149, 171 and ReportParts.jsx 66–69, 92 | #192 and ADRs 0019–0021 use store terminology for the scope, filter, sale/refund columns, forbidden message and ranking. ADR 0039 isolates names, fixed-direction order references and native option text. |
| ReceivablesC.jsx 34, 66–70, 77–102, 106–130, 184 and matching detail CSS | ADR 0039 isolates branch, sender, reference and select values. The #265 popup note replaces the sticky aside and split workspace with a centered native dialog, backdrop, scroll containment, close/Escape and payment-card dialog triggers. Query selection keeps existing payment deep links, clears the selection on close or success and shows an unavailable-record notice for a missing ID. A keeps the timeline above actions, B places them side by side where space permits, C highlights outstanding cash and places collapsible history after actions. The selected ID keys the form. |
| ReceivablesC.jsx 109–117, 130, 142–184 and filter CSS | 41 removes date state, secondary report load, date controls, period messages and filtered counts. All authorized payments load together. The role and reload revision identify the request. PR #295 removes the page refresh control. |
| ReceivablesC.jsx 152–182 and board CSS 28–74, 102–136 | #265 board note and #244 round 5. Ported the lane, count, card and phone markup and CSS from the board pin. Four payment states replace three request turns. Status colors map to C’s information, warning, positive and muted tokens. Retained C’s two-column intermediate width and payment data, role-specific branch label, amount, shortfall or date. The #244 phone grid at 760 px shows one lane. Its counters use the payment lists. Request-only hints, type tags, unread flags, age and workflow actions have no payment equivalents. The card class is scoped as payCard to avoid the balance card. Report tokens supply surfaces, borders, hover, shadows and focus. |
| ReportParts.jsx 109–145, 177–240, 259–296 | PR #295 removes RefreshButton. 39 removes the unused compact timeline and external form export. ADR 0039 isolates event actors, receiving store, send label and receipt hint values, with automatic direction for reasons. #76, ADR 0012 and the live endpoints allow zero receipts, require a nonblank release reason up to 1000 characters, clear obsolete errors when editing it and guard concurrent submissions. #266 wiring logs only safe IDs and status. |
| parts.module.css 5–73, 165–187, 292, 311, 344–356 | #265 light-clarity note strengthens muted text, borders, accents and four status tokens. The staff theme controls native input color scheme. Dark tokens use the source’s exact RGB channels in both dark modes under the no-hex rule. ADR 0039 keeps the currency suffix aligned with the LTR amount. PR #295 and 39 remove refresh, alternate compact timeline and stand-in marker styles. |
| reportFormat.js and receivablesModel.js | #266 wiring moves unchanged translation and status helpers out of the JSX module for React Fast Refresh. Omitted the undefined timezone constant, leaving the same default. 39 removes forced-empty data, B’s branch-level payment and open subsets, released aggregate and separate shortages list. C uses the API balances, totals and state groups. |
| salesModel.js | 39 removes forced data, unused channel scope, combined day net and B-only per-store channel, count and refund accumulators. Refund stores still enter the ranking. The day-group note adds a refund count. 42 and 44 consume real expenses and top products directly. |
| useReportLoad.js and useSalesScope.js | #266 wiring removes forced states, simulated payloads and stale results during a filter change. Loads depend on the actual callback, key and context with cancellation and safe status logging. The same loader handles store results, errors and retries. Manager roles have no store selector or store request. 43 fixes today as the default. |

The two report hubs mount these components with the existing role APIs. Their URL adapters, the duplicate section removal, and the financial endpoint changes are covered under role wiring above. No Treasury layout change.

Round 2 checks passed for all three apps’ lint and builds, standalone shared reports lint, whitespace and the production diff scan (0 matches). The warnings listed for round 1 remain. No backend changes, E2E, live agent calls or replay in this round. Web Design Guidelines review flagged inherited constraints in C, including narrow table scrolling, visibly labeled fields without HTML name or autocomplete attributes, no explicit focus transfer on server error, no draft navigation warning and no second release confirmation. The board now uses #244’s mobile grid. The owner’s source-port rule takes precedence over discretionary styling or interaction changes. Independent visual review and final QA remain pending.
