# #165 · Home port, round 1

## Acceptance checks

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
