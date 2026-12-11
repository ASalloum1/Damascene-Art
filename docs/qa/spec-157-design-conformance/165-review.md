# #165 design comparison: independent review

Reviewer report for [#165](https://github.com/ASalloum1/Damascene-Art/issues/165) (home and daily workbenches, design B) of spec #157. The reviewer did not write the code under review. It formed this verdict from its own captures before reading the implementer's [`165.md`](165.md); the last section lists where the two differ.

- **Code reviewed:** `756eef5e` (branch `feat/157-165-home-b`). The implementer changed no app code; it judged the homes already a port of design B and added popup focus tests.
- **References:** `R-HOME`, `prototype/manager-home` at `fd5a5ef1` (branch and online homes), and `R-TRS`, `prototype/treasury-withdrawal` at `a4e996fd`, opened with `page=home` (the admin home: `R-HOME` plus the management-treasury layer). `R-192` naming applies on top («متجر» instead of «موقع», «تغذية متجر»). Both prototypes ran from `git archive` trees under `~/.cache/damascene-art/spec157/tmp/165-review/`.
- **App:** the store-manager dashboard's E2E stack (seeded SQLite, PHP and Vite on free ports; `/store/` and `/admin/` on one origin). Each run used its own fresh `E2E_DATABASE_PATH` behind the shared lock, with `--retries 0 --exclude-tag live-model`. No step calls a model.
- **Not judged:**
  - The place of the language and theme buttons and the business-day pill, which is an open owner question for #159.
  - The sidebar and top bar, which belong to #159.
  - Fixture data, names, amounts and counts. These differ between prototype and app by design (register, "View matrix"). For example, the seed has three sales sites, so the admin shows «(3)» where the prototype shows «(4)»; the central warehouse is excluded in both.

## Verdict

**No concept gap in #165's rows.** All three homes (branch, online and admin) are design B at concept level in every cell I saw: the split workbench, the tasks and their filter, the fixed day column, the three-section statements, the centred popups and their behaviour, the conditional management section, and phone stacking. One item sits on the boundary with #164 and needs the owner: see [Owner question](#owner-question).

Cell codes are those of the register's view matrix (`AL-D` = Arabic, light, desktop 1440×900; `ED-P` = English, dark, phone 390×844, and so on). A pair is reference left, app right, under [`165/review/`](165/review/).

| Row | Role | Cells and states seen | Verdict |
| --- | --- | --- | --- |
| B165-01 | branch | Home in all 8 cells; first task expanded in all 8; header and header hover, filter, movements, inline action and stale count status in `AL-D` | **matches** |
| B165-02 | online | Home in all 8 cells; task expanded in all 8; filter, movements and inline action in `AL-D`; «تفصيل مستحقات الفروع على الأونلاين» table and the statement and «تسديد مستحقات الفروع» popups in all 8 cells | **matches**. The «Action» column sits behind the table's horizontal scroll in English desktop (#179) |
| B165-03 | admin | Home in all 8 cells; task expanded in all 8; site audit (online and branch) in all 8 cells; filter and movements in `AL-D` | **matches**, except the header «سحب نقد من متجر» dialog: **open**, see [Owner question](#owner-question) |
| B165-04 | all three | Statement, cash count, dues payment and site audit popups in all 8 cells, both sides (phone: see [Phone popups](#phone-popups)). Focus, Escape, `×` and outside click in `AL-D` for all 6 popups, both sides | **matches** |
| B165-05 | all three | In `AL-D`: an inline task action with an in-page refresh, for branch («تأكيد الاستلام») and online («عدّ وتأكيد الاستلام»): the task leaves the list, a notice appears and the day column and chip counts update without a reload. Admin: «فتح كشف الخزينة» opens the statement popup and Escape returns to the home (open and return only; the admin's in-page act and refresh was not run). Count status: on a fresh load after a save and after a later movement, see [Checks](#checks-behind-the-verdict) | **matches** for what was run; the in-page status refresh straight after a count save is unverified |
| B165-06 | all three | Empty in `AL-D`, both sides; error and loading in `AL-D`, app only (the reference has none). The app's empty state was produced in the capture browser by clearing the tasks in the dashboard response (the implementer's script); the stack itself was not emptied | **matches** (empty); error and loading have no reference |
| B165-07 | all three | Home and expanded task in 4 phone cells per role; no horizontal page overflow in any of the 8 cells, either side | **matches** |

### Checks behind the verdict

- **Header** (B165-01..03, `AL-D`, each role, both sides). The colours, corner radius and gold line are the same on both sides: navy `rgb(26, 31, 58)`, radius `14px`, top border `3px rgb(200, 164, 90)`. On hover the title's gold bar grows from `55px` to `155px` on both sides, and both stylesheets carry a `prefers-reduced-motion` rule. Pairs: `<role>-AL-D-header.jpg`, `<role>-AL-D-header-hover.jpg`.
- **Tasks.**
  - Branch and online have one «بانتظارك» list; the admin has «بحاجة لمتابعتك» with two groups («فروقات وحالات تدخل مفتوحة», then «مهام تشغيلية بانتظار إجراء الإدارة»), as in the reference.
  - The type-filter chips carry the same labels in the same order on both sides, and each chip filters the list to its count: branch «الكل / دفعات / تحويلات / تجهيز أونلاين»; online «الكل / قطع واردة / جاهز للشحن / مراجعة منتجات / تسديد فروع»; admin «الكل / فروقات وتدخل / مهام تشغيلية». Pairs: `<role>-AL-D-filter.jpg`.
  - Tasks expand inline with their actions on both sides: `<role>-<cell>-task.jpg`.
  - **Task order.** The groups and the chip order match on both sides. Within a group, the seeded tasks of one fixture day do not show whether the order follows the reference (urgent first, then time), so within-group order is unverified.
- **Ordered outline.** Headings and table headers were read from both pages' DOM in `AL-D` and `ED-D`. They are the same list on both sides, the admin comparison table's seven columns and the online dues table's six columns included. The data is in [`extra-checks.json`](165/review/extra-checks.json).
- **Statements** (all 8 cells).
  - The branch statement has three sections and a «صافي مبيعات الفرع» badge.
  - The online statement has three sections, with one line per branch payment in section 2 («BS-0001», «BS-0002», oldest first; home day column, `online-AL-D-taskaction.jpg`), and its dues table is kept separate.
  - **Ledger rows instead of sales rows (owner-clarified).** The online statement's section 1 shows «المقبوضات النقدية المسجّلة للأونلاين اليوم» where `R-HOME` shows «مبيعات الأونلاين اليوم (N طلباً)». The branch statement adds «مقبوضات نقدية أخرى مسجّلة للفرع» and, when non-zero, «مدفوعات نقدية أخرى مسجّلة» rows. This is the owner's clarification of the #87 equation on 2026-12-02 in [ADR 0013](../../../decisions/0013-daily-financial-reports-and-cash-counts.md): section 1 is opening cash plus recorded cash inflows minus recorded outflows, and online sales show separately as sales (the home's «صافي مبيعات الأونلاين المباشر»). Not a gap. It is also why the home's visible online rows (887.49, 0, 0) do not add up to the section-1 total of 1,000: the seed recorded no cash for the 887.49 of sales.
  - When the admin has moved cash that day, the admin's branch audit adds the conditional «حركات الإدارة على الخزينة اليوم» before section 3, as `R-TRS` does.
  - Pairs: `branch-<cell>-statement.jpg`, `online-<cell>-statement.jpg`, `admin-<cell>-audit.jpg`, `admin-<cell>-audit-branch.jpg`. These popups were shot unclipped: the reviewer's capture copy lifts the popup's `max-height` on both sides, so the whole statement, the count field and «حركات الخزينة النقدية اليوم» are in the image.
- **«حركات الخزينة النقدية اليوم»** (in the statement and audit popups, `AL-D`, each role, both sides). It starts collapsed (`aria-expanded="false"`) on both sides, and its description separates it from «السجل اليومي». Its rows run oldest first on both sides. For example, the app's online list reads 17:00 opening, 17:00 «BS-0001», 17:01 «BS-0002». Pairs: `<role>-AL-D-movements.jpg`.
- **Popups** (`AL-D`, all 6 popups, both sides).
  - All are centred (`aria-modal="true"`), take focus on open and keep it through 30 Tab presses and 6 Shift+Tab presses.
  - All close on Escape, on `×` and on a click outside.
  - Focus returns to the opener in all popups except the app's withdraw dialog (#164's, see [#179](#179-polish-candidates)).
- **Count status and refresh.**
  - A branch count 10 $ short shows «فرق -10 $» on the home and in the popup on both sides (`branch-<cell>-home.jpg`, `branch-<cell>-cashcount.jpg`).
  - Stale state, app side, supplementary run:
    1. The branch recorded 490 $ while the calculated balance was 200 $. The script read the wrong "expected" figure, so this was not the intended "10 short".
    2. The admin then funded the branch 300 $.
    3. On a fresh load, the branch home showed «تغيّر الرصيد (-10 $)» (490 counted against 500 now): `branch-AL-D-stale-app-only.jpg`.
    4. After the inline receipt of 40 $, it showed «تغيّر الرصيد (-50 $)» without a reload: `branch-AL-D-taskaction.jpg`.

    The reference reaches its own stale state through its own flow (same pair, left).
- **Admin scope.**
  - Only the sales sites appear in the comparison table and in the audit chips; the central warehouse is excluded, and the app's subtitle says so.
  - The management treasury card is separate from «نقد المتاجر (المتاح للسحب)», and the wording is «متجر» and «تغذية متجر».
  - The home card, the API and «إدارة الخزائن» agree on the same database ([`admin-crosscheck.json`](165/review/admin-crosscheck.json), desktop run):
    - Card balance 2,550 $; API `2550.00`.
    - Opening plus incoming 3,000 $; out −450 $.
    - «نقد المتاجر» 400 $ on the card and 400.00 $ on the page.
- **Phone (390).** Columns stack on both sides: tasks, then the day column, then (online) the dues table and (admin) the management card. No cell has horizontal page overflow on either side. Digits are 0–9: no `٠–٩` in the home text of any of the 8 cells on either side, nor in the 6 popups checked in `AL-D`.

### Phone popups

**Matches** in all 4 phone cells for 6 of the 7 popup states; the seventh, the admin withdraw dialog, stays open (see below). 28 pairs (`<role>-<cell>-<state>.jpg` with `-P-`): branch statement and cash count; online statement and dues payment; admin audit, branch audit and withdraw.

- The popups fill the phone width, scroll inside, and keep the same sections in the same order as on desktop.
- The conditional «حركات الإدارة على الخزينة اليوم» appears on both sides where the admin moved cash.
- The admin withdraw dialog shows the same open item as on desktop ([Owner question](#owner-question)).

The pairs come from a popup-only run with unclipped popups: 1 passed, all 7 preparation steps ok, an 8.5-minute hold. An earlier unclipped attempt failed on a page-load timeout in its cross-check before capturing anything. On the phone, the reference's stale count pill in the admin branch audit runs past the popup's edge; the app's wraps inside.

Phone overflow (none) and digits were checked on the phone homes only.

## Method

1. **References.** `git archive fd5a5ef1` and `git archive a4e996fd`, then `npm ci` in each tree, served by Vite on 47411 and 47412 (`--configLoader runner --strictPort`).
2. **Pairs.** I used the implementer's [`capture-home.e2e.ts`](165/capture-home.e2e.ts) as tooling, in a copy with three changes:
   - Every preparation step starts from a freshly loaded home, because of the stale-balance race in [Notes for #243](#notes-for-243-functional-not-design).
   - Popups are shot as the dialog element with `max-height` lifted on both sides, so long statements are captured whole.
   - The cross-check's navigation waits for `domcontentloaded`.

   Runs:
   - Desktop cells: one run, all 6 preparation steps ok, 52 pairs plus 3 empty pairs and the error and loading shots.
   - Phone home and task: an earlier run, all steps ok.
   - Phone popups: a run limited to the popup states (`CAPTURE_STATES`), all steps ok, 28 pairs.
3. **Supplementary checks.** A second scratch test prepares its own day:
   - The admin deposits 3,000 $.
   - The online manager pays Downtown 60 $ and then 40 $.
   - The branch records a count (meant to be 10 $ short; it recorded 490 $ against 200 $, see above).
   - The admin funds Downtown 300 $.

   Then, per role and side, it records the ordered outline, header hover, filter chips, the movements section, the popups' behaviour, one inline task action, overflow and digits in all 8 cells, and `dir`. 1 passed. Its JSON is committed as [`extra-checks.json`](165/review/extra-checks.json). It did not read the count-status text (its locator missed); the images above cover that.
4. Pairs were composed with ImageMagick (reference left, app right, JPEG quality 60).
5. **How every pair was viewed.** Pairs were opened one by one or as 2×2 (desktop) and 1×4 (phone) contact sheets per role and state; every committed pair was viewed at least on a contact sheet.
6. **Scripts.** Both scratch scripts are committed beside the pairs, outside `tests/`, for a rerun: [`capture-home.review.e2e.ts`](165/review/capture-home.review.e2e.ts) (the implementer's script with the three changes) and [`extra-checks.e2e.ts`](165/review/extra-checks.e2e.ts). Copy them to `frontend/store-manager-dashboard/tests/zz-*.e2e.ts` to run.

## #179 polish candidates

- **Online dues table, English desktop.** «Action» / «Send Payment» sit behind the table's horizontal scroll at 1440; the reference shows them. The admin comparison table cuts the trailing columns in both reference and app. Cause, as measured by the implementer: the home's own 24 px inline padding inside the shell's padding. Pair: `online-EL-D-home.jpg`.
- **Phone hero.** The two actions stack full width in the app; the reference keeps them side by side (`branch-AL-P-home.jpg`).
- **«تسديد مستحقات الفروع» popup** preselects the first branch even when it has 0 available. The reference preselects a payable branch with its amount filled (`online-AL-D-receivables.jpg`).
- **Admin variance task wording.** «فرق -10.00 $ في العدّ الفعلي …» / "Variance of -10.00 …" against the reference's «نقص 10 $ …» / "$10 shortage …"; the cash-count task's action reads «فتح كشف الخزينة» against «تدقيق كشف الخزينة» (`admin-ED-P-task.jpg`).
- **«تسديد لـDamascene Art Downtown»** in the online movements has no space between «لـ» and a Latin name.
- **Comparison-table subtitle copy** differs from the reference's («المتاجر والأفرع الأربعة فقط …»). The app's sentence is accurate for three sites (`admin-AL-D-home.jpg`).
- **Admin home withdraw dialog** (#164's component):
  - It has a plain header, without the reference's navy band and subtitle.
  - After it closes, focus does not return to «سحب نقد من متجر» (`admin-<cell>-withdraw.jpg`).

  That it opens on «اختر متجراً» with no form is not in this list: it is the [Owner question](#owner-question).
- **Admin loading.** The hero reads «جميع المتاجر (0)» with the withdraw button enabled before data arrives (`admin-AL-D-loading-app-only.jpg`).

## Notes for #243 (functional, not design)

- **Stale management balance after a save (seen once in two runs).** On the admin home:
  1. «إيداع مباشر» saved 2,000 $ (the API then read `balance: 2000.00`).
  2. «تغذية متجر», opened right after, showed «خزينة الإدارة 0.00 $» and kept «تأكيد التغذية» disabled with «المبلغ يتجاوز رصيد خزينة الإدارة المتاح.».
  3. It still showed 0.00 30 s later, so the dialog did not pick up the refetched balance.

  Screenshot: [`admin-funding-stale-balance-app-only.jpg`](165/review/admin-funding-stale-balance-app-only.jpg).

  `AdminDashboardPage` refetches through `refresh()` after `posted()`, and the dialog takes `managementBalance` as a prop (`frontend/Admin-panel/src/pages/admin/Dashboard.jsx`, around lines 139 to 256), so a dialog opened before the refetch resolves can keep the old figure. This explains the implementer's first popup try, where three admin steps timed out with "the cause … not found".
- **Arabic store names in English cells** («المتجر الإلكتروني: Home», "sent from المستودع المركزي"). This agrees with the implementer's note and owner question 1 in `165.md`.

## Notes for other batches

- **#159:**
  - The reference's sidebar «الرئيسية» carries the open-task count badge; the app's does not.
  - The business-day pill and the language and theme buttons sit in a row inside the home rather than in the top bar. This review does not judge it (open owner question).
- **#164:** The withdraw dialog items above (header band, focus return) and the owner question on its preselection.

## Owner question

**Withdraw from the admin home header.** #99's approved withdrawal is "two taps", with «تصفير كامل» chosen by default. `R-TRS` opens the home's «سحب نقد من متجر» on a store with that form ready. The app opens on «اختر متجراً» and shows the cards only after a store is picked, which adds a step.

PR #192 listed "header withdraw preselection" as deferred to #179. That is a PR note, not an approved exception in the register's "Approved exceptions" table.

**Decision:** confirm that this stays a #179 polish item (with #164 owning the dialog), or treat it as a concept gap to fix. Until then the cell is `exception` only if the owner says so; this review records it as an open item, not a match.

## Unverified cells

- **Single-cell checks.** Header hover, filters, movements order, popup behaviour (focus, Escape, `×`, outside click) and the inline task round trip were run in `AL-D` only. The other 7 cells show the same components statically.
- **Empty state:** `AL-D` only, each role. The other 7 cells are unverified.
- **Error and loading:** app only, `AL-D`. The reference has no such state, so there is nothing to compare.
- **Popups at native height**, with their inner scroll (popup `max-height: min(88vh, 840px)` on both sides): not shot. This review's popup pairs are unclipped instead.
- **The fixed «ملخّص اليوم» column while the task list scrolls:** shots use a grown viewport, so stickiness is not visible.
- **`prefers-reduced-motion` behaviour:** only the presence of the CSS rule was checked, not the rendered effect.
- **Dues payment and site audit acted to completion from the popup:** only the preparation steps did this, in Arabic desktop.
- **A task opened from a notification:** #159's bell, not checked.

## Where this review differs from `165.md`

- **Agrees:** no concept gap in the homes; the #179 items (phone hero, receivables preselection, variance wording, withdraw header, home width) and the #243 note on Arabic store names.
- **Cells the implementer left unverified that this review covers:**
  - Header hover and the gold bar.
  - The movements order (oldest first, both sides).
  - Popup content below 840 px (unclipped pairs).
  - Popup closing and focus in the reference as well as the app.
- **The implementer's unexplained first-try timeouts:** this review found the cause, the stale management balance in the funding dialog (#243 above).
- **Withdraw preselection:** `165.md` files it under PR #192's deferral to #179. This review asks the owner instead, because the deferral is not in the register's approved exceptions and it touches #99's two-tap flow.
- **Ledger rows in the statements** («المقبوضات النقدية المسجّلة للأونلاين اليوم» instead of the reference's online sales row, «مقبوضات نقدية أخرى مسجّلة للفرع»): `165.md` does not mention them. This review records them as covered by ADR 0013's owner clarification, not as gaps.
- **The utility row (language, theme, date pill) in the home:** `165.md` calls it an unfixed concept gap handed to #159. This review does not judge it, per the open owner question.
