# #165 · Home port

## Round 4 · Stacked Admin store actions

On 2026-12-15 the owner clarified the online store row in the Admin comparison table (owner log line 743), «هدول الزرين قلتلك خلي احجامن نفسها وخليهن فوق بعض». Keep the pair centered per line 738. Place «سحب نقد» above «تدقيق» in every row, including those with disabled withdrawal. At 1440 px in Arabic and English, compare each button's rendered width, height and position using `getBoundingClientRect()`.

The [Arabic light capture](165/port/70d999d1/admin-AL-D-sites-stacked.png) shows the Admin home at `70d999d1`. I compared the table again with R-TRS `a4e996fd` (`ManagerHomePrototype.jsx:2412–2515` and its CSS module). The JSX differences remain exactly those listed in round 3. The owner’s latest instruction replaces the reference’s horizontal flex row and round 3’s two columns with a centered, single-column grid. Equal tracks give both buttons the same height. Both stretch to the wider label. The original 6 px gap and 12 px inline button padding now fit, so the round 3 padding override is gone. No other styles changed.

| Store | Arabic withdrawal / audit (CSS px) | English withdrawal / audit (CSS px) |
| --- | --- | --- |
| Online Store | 95.90625 × 32 / 95.90625 × 32 | 93.96875 × 32 / 93.96875 × 32 |
| Damascene Art Coast (withdrawal disabled) | 95.90625 × 32 / 95.90625 × 32 | 93.96875 × 32 / 93.96875 × 32 |
| Damascene Art Downtown (withdrawal disabled) | 95.90625 × 32 / 95.90625 × 32 | 93.96875 × 32 / 93.96875 × 32 |

At 1440 × 900 in both languages the browser measured exactly 6 px between withdrawal and audit, identical horizontal positions and a maximum center offset of 0.25 px from the cell midpoint. The panel measured 686 px for both client and scroll width. Admin and store-manager lint and builds passed with existing warnings. The added-line scan returned zero matches. Web Design Guidelines review of `DailyWorkbench.module.css:1513` found no new issue. The dashboard regression check now covers vertical order and centering. The E2E suite and other viewport and theme combinations remain unverified this round.

## Round 3 · Admin store comparison table

On 2026-12-15 the owner approved the rest of the home («باقي الاشياء كلها تمام») and requested two changes to «مقارنة المتاجر والأفرع وتدقيق حركتها» (owner log line 738).

- «بس هاد ال table نصص عناصر كل عامود وكل سطر» — verify horizontal and vertical centering of every header, value, group and action cell, retaining isolation of store names per ADR 0039.
- «خلي الزرين قد بعض» — measure both actions in every row, including disabled withdrawal, and require identical width and height in Arabic and English.

Compare the Arabic light Admin home at 1440 × 900 with [R-TRS](http://127.0.0.1:5297/?prototype=treasury-withdrawal&role=admin&page=home&lang=ar&theme=light) from `a4e996fd`. Check the 1440 px English layout too. Preserve the approved role scope, real-data behavior and legibility of all seven columns.

### Round 3 source comparison

I diffed `SitesAuditTable` (R-TRS `ManagerHomePrototype.jsx:2412–2515`) and its CSS module (832–925, 1204–1273 and 1645–1650) against [DailyWorkbench.jsx](../../../frontend/shared/DailyWorkbench.jsx#L667) and [the table styles](../../../frontend/shared/DailyWorkbench.module.css#L726). The seven columns, order, controls, icons, COD badge, conditional verification badge and action labels follow the reference. I restored the reference's 13 px audit icon. Remaining differences follow the decisions below.

| Difference from R-TRS | Reason |
| --- | --- |
| Injected Lucide icons, production callback names, API store keys, test IDs and store-kind attribute | #105 and #165 integrate the shared workbench with the real dashboard and existing test locators. The reference passes an unused focus argument. Each metric opens the selected store statement in both versions. |
| Dynamic store count and scope copy, actual sales, refunds, ledger balance, count state, receivables and review amounts | #105, #132, ADR 0013 and ADR 0019. The deployed store set excludes management and the warehouse. No fixed four-store claim or example balances. |
| English system names, isolated stored names, shared Western money/count formatting, integer-cent withdrawal check | #243, ADR 0037, ADR 0039 and ADR 0019. |
| The action heading and buttons fall back to audit only when management actions are unavailable | #243 treasury-load failure behavior and the round 1 data gate. |
| Workbench token namespace and explicit heading/button margin, border and background resets | #105 shared-shell integration reproduces the prototype's global reset locally. |
| 8 px inline cell padding, wrapping headers and names, minimum name width, unbroken amounts and button labels | Round 1 #179 fit fix, accepted in the 2026-12-15 eye check. The reference table overflows at 982 px in a 686 px panel. |
| Centered cells, centered wrapped groups, removal of the offset on metric buttons, equal intrinsic grid tracks and 8 px inline action padding | Both 2026-12-15 requests above. Keeping 12 px button padding with equal tracks overflowed the English panel by 9 px. The shared online receivables table retains its own alignment and buttons. |

### Round 3 verification

[Arabic light comparison at 1440 × 900](165/port/4b2abb1d/admin-AL-D-sites-table.jpg) shows R-TRS on the left, horizontally scrolled to its Actions column, and the app at `4b2abb1d` on the right. The reference has four illustrative stores. The API returned three. Before the change the Arabic actions measured about 96 and 79 px wide. After restarting the Admin stack, all 28 headers and cells reported center/middle in each language. Each of the 21 body cells had its content centered to the nearest pixel. Every pair, including disabled withdrawals, measured the same in its row (about 88 × 32 px in Arabic and 86 × 32 px in English). Both tables fit all seven columns at 686 px client and scroll width.

Admin and store-manager lint and build passed, as did explicit shared JSX lint. The same staff lint and bundle warnings remain. Only Admin renders this table. The store preview was left running unchanged. Web Design Guidelines review found no new table issue at the tested width. Semantic cells, native buttons, focus styles, tabular numbers and isolated names remain in place. The dashboard E2E test now checks both languages. E2E, other viewport/theme combinations and owner sign-off on these two edits remain unverified. No live-model calls or cache replays ran. The added-line scan below returned zero matches.

## Round 2 · Admin withdrawal · acceptance checks

The owner approved Q61 for this dialog on 2026-12-15 (owner log line 732), superseding the round 1 deferral below. Compare R-TRS `a4e996fd` from the Admin home with the same Arabic light 1440 × 900 state in the app.

- Open from the header and check the navy heading and subtitle, first positive store, cash and count status, selected full card, partial card, note, collapsed count disclosure, confirmation and two previews. A selected row or audit must retain its own store. With no available cash show the zero state.
- Check partial limits, matched counts, shortages, surplus, reasoned closure, zero count and the two post-withdrawal balances. Preserve ADR 0019–0021, role checks and retry handling. The same dialog opens from Treasury Management. All other treasury and expense UI stays out of scope.

### Round 2 implementation and evidence

[Arabic light, Admin home, 1440 × 900](165/port/003526af/admin-AL-D-withdraw.jpg) shows [the reference](http://127.0.0.1:5297/?prototype=treasury-withdrawal&role=admin&page=home&lang=ar&theme=light) on the left and code `003526af` on the right. Click «سحب نقد من متجر» in the navy heading. Both dialogs measure 560 × 580 px. The row positions match. Centering differs by 3 px because the app locks page scrolling. The available store, amounts and last-count status reflect each dataset.

- [R-TRS #99](https://github.com/ASalloum1/Damascene-Art/issues/99#issuecomment-7231996242) at `a4e996fd`, `ManagerHomePrototype.jsx` 1342, 3204–3526, 4109–4126 and 4227–4258 supplies the opening request, form, compact shell, title and subtitle. The matching CSS module at 1329–1419, 1666–1703, 2150–2169, 2197–2288 and 2351–2357 supplies the modal, variance controls, cash strip, previews, disclosure, preset cards and stacking breakpoint.
- [WithdrawalDialog and WithdrawSiteForm](../../../frontend/Admin-panel/src/pages/admin/TreasuryDialogs.jsx#L40) reuse the workbench modal and field classes and [scoped withdrawal CSS](../../../frontend/Admin-panel/src/pages/admin/WithdrawalDialog.module.css). A native modal dialog provides the focus boundary. Both [home](../../../frontend/Admin-panel/src/pages/admin/Dashboard.jsx#L152) and [Treasury Management](../../../frontend/Admin-panel/src/pages/admin/TreasuryManagement.jsx#L277) use this component. Other operations, correction dialogs and expense screens are unchanged.
- The general action picks the first positive management API site. When none has cash, it shows the first store with withdrawal unavailable. An empty list shows the no-store message. Row and audit targets take precedence. No reference records or fixed store IDs enter the form.
- [Controller](../../../backend/app/Http/Controllers/FinancialReportsController.php#L55) and [ledger](../../../backend/app/Services/treasury/FinancialReportService.php#L982) support the required fields. The optional count, optional reasoned adjustment and withdrawal remain separate idempotent requests with expected balances, conflict refresh and retry feedback. Management receives only the amount transferred. The preview shows remaining physical cash. A deferred variance stays on the books.
- **Contract differences.** ADR 0019 requires a receipt acknowledgement on the uncounted shortcut, so the amount button also displays the existing acknowledgement. Full withdrawal above book balance cannot silently cap the transfer. Choose partial or close the difference with a reason (ADR 0021). A zero physical count can be saved on its own. The API accepts cents down to 0.01, unlike the prototype's whole-unit step. No missing field requires invented data. ADR 0037, ADR 0039, shared select lists and the Admin-only scope remain in effect.

### Round 2 checks and limits

- Before the port the general action opened with an empty select. The restarted Admin preview opened on the online store, 780 available, full selected and a 780 management preview. A 128.50 partial entry left 651.50. An 800 entry was blocked. Counts of 780, 770, 0 and 790 exercised match, shortage, count only and surplus. Closing the surplus required a reason. Closing the dialog returned focus to the header action. At 390 px the cards stacked and the expanded body fit its 354 px inner width with vertical scrolling. These were non-posting DOM checks. Only the initial Arabic desktop state has paired evidence.
- Admin lint and build passed. Existing Toast Fast Refresh, marketing effect cleanup and bundle-size warnings remain. No shared source changed. The required scan below returned zero matches. The Graphify refresh completed and its watcher reported Stopped.
- **Web Design Guidelines.** `TreasuryDialogs.jsx:227–505` uses labelled controls, pressed and expanded states, inline feedback, a live summary, isolated option names and automatic free-text direction. The modal inherits visible focus, scroll containment and reduced motion. Remaining differences from the checklist include validation-disabled submission (99, 483), a text saving state without a spinner, reference-specific note and count hints (363, 399) and no navigation warning for unsaved drafts.
- The Admin home, treasury management and corrections E2E expectations were updated only for the withdrawal interaction. No E2E suite, posting, conflict/retry simulation, assistive-technology audit or independent design acceptance ran this round. Other viewport, language and theme combinations remain unverified. Zero agent steps, live-model calls or cache replays.

## Round 1 record

### Acceptance checks

- Compare the three Arabic light homes at 1440 × 900, one expanded task, Arabic dark branch at 390 × 844 and English dark Admin at 1440 × 900. Use R-HOME (`fd5a5ef1`) for branch and online, R-TRS (`a4e996fd`, home) for Admin.
- Check the navy header and both actions, task count, filters, inline pane, role table and sticky daily summary. On phones the actions share a row and the summary follows the main column. At 1440 in English the online payment action fits.
- Open the centred statement, count, payment and audit popups. Keep the three ledger sections, conditional management movements, live count and collapsed chronological cash log. The online header defaults to a payable branch and row actions keep their specific branch.
- Keep Admin-only management cash and operations separate. No zero-store title or active withdrawal during initial loading. Preserve retry, empty queue, loading and payment validation. Use Western digits and distinguish cash shortage and surplus in both languages.
- Keep shell controls and the deferred withdrawal dialog outside this port. Full flow verification follows the owner's review.

## Port and wiring

Base `a5e14f87`. Captures use code `0f4578a34c82521c3db68cd1525b0267960df469`. This is the implementer's comparison for owner review. The previous [results](165.md) and [independent review](165-review.md) describe the earlier build.

I read the two pinned trees with `git show`. Both prototypes use `frontend/store-manager-dashboard/src/pages/ManagerHomePrototype.jsx` and `ManagerHomePrototype.module.css`. The shipped pages already shared parts of Design B from #105 and #132. I kept matching sections, ported the missing JSX and CSS into [DailyWorkbench](../../../frontend/shared/DailyWorkbench.jsx) and [its CSS module](../../../frontend/shared/DailyWorkbench.module.css), and retained production handlers at the points where the prototypes mutate local records.

| Pinned source | Port in the shared home |
| --- | --- |
| [R-HOME, #87](https://github.com/ASalloum1/Damascene-Art/issues/87#issuecomment-7205609739) `fd5a5ef1`, JSX 746–797, 897–1318, CSS 409–449, 657–1628, 1674–1769 | Navy heading, actions, split grid, sticky summary, panel hierarchy, filter chips and expandable task rows. `WorkbenchTasks` at 786 takes the group/filter and row structures from 927–1034. The open ID, role, category and payload come from the workbench. |
| R-HOME JSX 1322–1636, 1727–1981, 1985–2248 | Branch and online statements, chronological cash log, branch dues, empty queue, count form and centred dialogs. See 111–666, 936–1521 and 2027 onwards. The payment form uses the first payable store for the general action and the selected ID for a row. |
| R-HOME `ManagerHomePrototypeData.js` 791–805 | Grouped amounts with the sign first, dollar placement by language and up to two significant decimal places after the point. The shared formatter uses Western numerals. No prototype records are imported. |
| [R-TRS, #99](https://github.com/ASalloum1/Damascene-Art/issues/99#issuecomment-7231996242) `a4e996fd`, JSX 1252–1350, 1453–1971, CSS 1209 onwards and 1624 onwards | Admin heading and audit actions, discrepancies before operations, store cash scope note (1753–1771), management card and quick actions (1891–1967). See 1524–1612 and 1879–2401. |
| R-TRS JSX 1975–2240, 2412–2510, 3099–3139, 3902 onwards | Conditional management entries and net, audit table and site picker, discrepancy explanation and centred statement. See 198–248, 493–592, 667–785 and 1038–1521. The existing withdrawal dialog remains separate. |

[Store adapter](../../../frontend/store-manager-dashboard/src/pages/DashboardPage.jsx#L48) already supplies the authenticated role, dashboard resource, preferences, refresh, navigation, count, receipt, transfer, allocation, shipping and settlement callbacks. [Admin adapter](../../../frontend/Admin-panel/src/pages/admin/Dashboard.jsx#L74) loads the dashboard and management treasury independently, then provides audit, settlement investigation, warehouse handoff and treasury actions. It withholds treasury handlers until store and management data exist. [DashboardService](../../../backend/app/Services/backoffice/DashboardService.php) supplies bilingual task text and raw action payloads. [FinancialReportService](../../../backend/app/Services/treasury/FinancialReportService.php) supplies ledger descriptions. A successful write refreshes live data. The queue never makes an unsupported task disappear locally.

## Later decisions retained

The owner record `owner-decisions-2026-12-11.md` lines 729–730 asks for the port followed by all decision-backed additions. Line numbers below refer to that external record.

| Retained behavior | Decision or implementation record |
| --- | --- |
| Role-specific queues, scoped cards and operations, inline actions with a full-record route, sales drill-down, refresh after posting and live changes | [#105](https://github.com/ASalloum1/Damascene-Art/issues/105), [#127](https://github.com/ASalloum1/Damascene-Art/issues/127), [earlier evidence B165-05](165.md#scope-rows) |
| Separate branch POS, returns, expenses and other cash movements, online direct net, collections, payments, outstanding receivables, latest count and changed-balance warning | [ADR 0013](../../../decisions/0013-daily-financial-reports-and-cash-counts.md), #105. Only posted cash enters the ledger. |
| «متجر», «تغذية متجر», «نقد المتاجر (المتاح للسحب)», actual number of sales stores, no warehouse or management balance in the store total | [R-192](165.md#pinned-references), [PR #192](https://github.com/ASalloum1/Damascene-Art/pull/192), [ADR 0019](../../../decisions/0019-management-treasury-withdrawals.md) |
| Separate Admin management card, header and per-store withdrawals, spending, direct deposit, funding and management ledger | [#132](https://github.com/ASalloum1/Damascene-Art/issues/132), [#164](https://github.com/ASalloum1/Damascene-Art/issues/164), #192, ADR 0019 and [ADR 0020](../../../decisions/0020-management-treasury-spending-deposits-and-store-funding.md) |
| Conditional management movements and net impact in statements, count history, authorized reversals and variance follow-up | #164, [#116](https://github.com/ASalloum1/Damascene-Art/issues/116), [ADR 0021](../../../decisions/0021-treasury-variance-adjustment-and-movement-reversal.md) |
| Retry on initial treasury failure, preserve prior data on reload, safe action feedback and English system location names | [#243](https://github.com/ASalloum1/Damascene-Art/issues/243), `63f8d0fd`, `93c56231`, `9f26af46`, `d03973db` |
| Western digits, short values isolated with `bdi` on the interface edge, free text using automatic direction | [ADR 0037](../../../decisions/0037-western-digits.md), [ADR 0039](../../../decisions/0039-user-text-direction.md) |
| Shared styled select lists and Escape behavior, with a single closed-field arrow | [PR #294](https://github.com/ASalloum1/Damascene-Art/pull/294), owner log 678 and 698, `a04bd744` |
| Business date retained in a compact daily-summary pill. Language, theme and refresh stay out of the home. | [PR #295](https://github.com/ASalloum1/Damascene-Art/pull/295), `fc0689f1`, owner log 705. Placement beside the summary icon is an implementation choice to preserve the date without another header row. |

## Owner comparison

The left side is the orchestrator's reference on port 5297. The right side is the live page on an isolated seeded stack. Images preserve the viewport without resizing. The reference URLs are [branch](http://127.0.0.1:5297/?prototype=manager-home&role=branch&lang=ar&theme=light), [online](http://127.0.0.1:5297/?prototype=manager-home&role=online&lang=ar&theme=light) and [Admin](http://127.0.0.1:5297/?prototype=treasury-withdrawal&role=admin&page=home&lang=ar&theme=light). The shared server provides both prototype routes. The source revisions above are pinned in Git. I did not independently verify the revision of the server's manager bundle.

| Pair | Observation |
| --- | --- |
| [Branch Arabic light 1440 × 900](165/port/0f4578a3/branch-AL-D.jpg) | The heading, two actions, filter and daily statement line up. One seeded task leaves free space below the queue. |
| [Online Arabic light 1440 × 900](165/port/0f4578a3/online-AL-D.jpg) | The same two columns, incoming queue, payment action and dues table. The condensed live statement reflects the available payments and counts. |
| [Admin Arabic light 1440 × 900](165/port/0f4578a3/admin-AL-D.jpg) | Discrepancies precede operations. The management card follows the store figures. The seed contains two physical stores and one online store. Its aggregate store cash is negative. I left the ledger value unchanged. |
| [Branch Arabic dark 390 × 844](165/port/0f4578a3/branch-AD-P.jpg) | Both buttons share a row. The longer stored branch name occupies two lines. Tasks precede the summary. The production shell takes less vertical space. |
| [Online incoming task expanded](165/port/0f4578a3/online-AL-D-task.jpg) | First incoming allocation expanded inline in both. The live action accepts a whole allocation and exposes its record. See the contract gap below. |
| [Admin English dark 1440 × 900](165/port/0f4578a3/admin-ED-D.jpg) | Mirrored grid and controls. The real count, amounts, names, number of rows and management card position differ with the records. |

## Concept gap audit

- **Quantity on an online allocation.** R-HOME 1922–1960 offers counted receipt and shortage escalation wherever the example has a sent quantity. [Online receipt](../../../backend/app/Http/Controllers/OnlineManagers/PortalController.php#L369) accepts the order, allocation and actor. There is no counted-quantity argument. The UI confirms receipt and opens the record. Real transfer receipts still accept counted quantities.
- **Mark Reviewed.** R-HOME 1900–1919 and R-TRS 3122–3135 dismiss a discrepancy locally. [Admin routes](../../../backend/routes/Admin.php#L41) expose counts, adjustments and reversals. There is no acknowledgement-only endpoint. The home opens the audit and financial reports. A financial correction must never stand in for review.
- **Task completion.** R-HOME 1962–1980 can complete an arbitrary item locally. The API exposes specific writes and navigation tasks. Product requests and transfer investigations open their records. Settlement shortfalls have real outcomes and require a reason when releasing the outstanding amount.
- **Data and names.** Physical stores have one saved name. System locations use the English label by kind. The three seeded stores, their amounts, tasks, counts, dates and history replace the reference's four stores and illustrative transactions. The comparison subtitle describes sales stores without promising four. No fixed site, person, amount, balance or task was copied.
- **Shell and exclusions.** #159 owns the header, sidebar badge and notification flow. Prototype switchers, role chip and empty-state control are absent. Q61, the withdrawal dialog's initial selection, header and focus return stay with the full treasury work per the owner log line 708. The existing dialog still opens from its original callbacks. No POS files changed.
- **States.** An empty queue retains its role-specific explanation, independent of the financial column. The prototype has no network loading or failure response. The live status, error and retry panel and separate management retry use the panel pattern. These states were checked in source only this round.

## #179 disposition

| Item | Round 1 |
| --- | --- |
| 1. Online payment default | Done. The popup chose Downtown with 300.00 filled in when the first row, Coast, had zero available. A row-specific ID takes precedence. Selection is initialized once per opening. |
| 2. Admin loading | Done in code. The heading omits the count until sites exist and withdrawal stays disabled until dashboard and management actions are ready. A failed initial management request retains #243's retry card and hides withdrawal. No throttled-response test this round. |
| 3. Variance | Done. The service uses «نقص 10 $» or «زيادة …» and English shortage or surplus. The audit CTA uses the API label. Stale counts retain their separate signed difference. PHPUnit covers both signs. |
| 4. Phone actions | Done. Two equal columns at the phone breakpoint, observed on branch at 390 px. |
| 5. Width | Done. The shell supplies home gutters. Only the home removes inner padding. The standalone audit dialog retains its inset. Both desktop tables measured 686 px available in the live grid. |
| 6. English Action | Done. At 1440 px the online table measured 686 px client and scroll width. Send Payment ended at x=953 inside x=963. The Admin table also measured 686/686. Smaller screens can scroll inside the table. |
| 7. Money | Done. Shared `formatMoney` and server-generated task copy use grouped Western digits and omit redundant trailing zeros. Raw payloads and editable defaults keep decimal precision. Arabic settlement descriptions also separate the prefix from a Latin store name. |

## Web Design Guidelines review

- [DailyWorkbench.jsx](../../../frontend/shared/DailyWorkbench.jsx#L132) — added input names, autocomplete and input modes, inline popup save failures, loading ellipses and a semantic error heading. Existing controls use visible focus, expanded/pressed attributes and labelled buttons. Residual findings at 171, 792, 980–1187, 1489 and 1735 include disabled invalid submissions, text-only saving feedback, local filter and expansion state, navigation via shell buttons, backdrop click handling alongside Escape and the close button, and no unsaved-draft navigation warning.
- [DailyWorkbench.module.css](../../../frontend/shared/DailyWorkbench.module.css#L199) — improved table fit, wrapping, modal reduced motion and phone actions. The approved hover effects still animate shadow and underline width (199–257). Reduced motion removes those transitions.
- [dailyWorkbenchHelpers.mjs](../../../frontend/shared/dailyWorkbenchHelpers.mjs#L39) — the business date still uses the established fixed day/month/year order. Money uses Intl. Formal contrast, screen-reader and keyboard checks remain open.

## Checks

- Clean installs in all three apps, Vite 8.0.16 in each and store `npm run verify:zxing-patch` passed.
- `npm run lint` and `npm run build` with temporary output directories passed in all three apps. Existing warnings comprise Admin Fast Refresh, two staff marketing effect cleanups, three unused storefront lint directives and staff bundle-size warnings. The store ESLint configuration also passed on the shared JSX and money helper.
- `cd backend && php artisan test --filter=Dashboard` failed first on the previous variance text. After the change, 20 tests passed with 390 assertions. The PHP pre-commit formatter passed.
- Preview spot checks opened the branch statement and count, online statement and payment, and Admin audit without submitting transactions. The phone count was 362 px wide at 390 px. The desktop audit, statement and payment dialogs had no internal horizontal overflow.
- Graphify's final update found no pending code changes. The watcher last reported 12,168 nodes. Host process inspection confirmed its exit after Ctrl+C, although the terminal did not print a final Stopped line.
- The full E2E suites, shared helper unit test, write paths, retry and refresh races, keyboard and focus behavior, all remaining role/language/theme cells and an independent design verdict are deferred. No live agent steps, model calls or E2E cache replays ran.

The required added-line scan returned **0 matches**.

```sh
git diff -U0 a5e14f87..HEAD -- . ':!**/tests/**' ':!**/.e2e/**' ':!docs/**' ':!**/seeders/**' ':!*.md' | grep -E '^\+[^+]' | grep -Ei 'mock|sample|stub|fake|dummy|demo|lorem|placeholder[ _-]*(data|image|product)'
```
