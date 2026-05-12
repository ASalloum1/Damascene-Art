# ADMIN_BACKPORT_LOG — Polish patterns ported to Admin-panel

Goal: apply the patterns shipped in `store-manager-dashboard/` and `customer-guest/`
(Part B / cross-cutting follow-ups) to `Admin-panel/`. Admin was previously read-only;
the user explicitly authorized this change wave.

Reference docs read first:
- `frontend/ENHANCEMENT_LOG.md` (promotion verdicts per pattern)
- `frontend/SHARED_COMPONENTS_REPORT.md` (the `:focus-visible` cross-cutting flag)
- `frontend/PLAN_E*_SM.md` and `frontend/PLAN_E*_CG.md` execution logs

For each pattern the verdict is **APPLIED**, **SKIPPED (already present)**, or
**PARTIAL (with reason)**.

---

## P1 — `:focus-visible` on `/ui/Button.module.css`

**Verdict: APPLIED**

Admin's `Button.module.css` had no `:focus-visible` rule (verified by Grep). Added the
canonical rule from customer-guest:

```css
.btn:focus-visible {
  outline: none;
  box-shadow: var(--glow-gold);
}
```

- File: `Admin-panel/src/components/ui/Button.module.css`
- Insertion: lines 31–34 (between `.btn.loading` and the `── Sizes ──` section header)
- Closes BACKEND_FOLLOWUPS.md cross-cutting follow-up #1 / SHARED_COMPONENTS_REPORT
  recommendation #1.
- Side-effect: store-manager-dashboard's Button is byte-identical with admin's; this
  edit is the upstream half of the pair. SM is NOT touched per task constraints; if
  the SM team wants strict byte-parity again, they can mirror the same 4-line block
  in a separate change.

---

## P2 — Sidebar / TopBar focus rings

**Verdict: APPLIED (admin variants of the SM rules)**

Admin's chrome had no `:focus-visible` rules anywhere (verified by Grep on Sidebar
and TopBar modules). Added rules per the SM pattern, adapted to admin's class names
(admin uses `.toggle` not `.toggleBtn`; admin uses `.profile` not `.userChip`; admin
has no `.mobileMenuBtn` because admin TopBar.jsx has no mobile menu button).

### Sidebar.module.css
- `.navItem:focus-visible { outline: none; box-shadow: inset 0 0 0 2px var(--color-gold); }`
- `.navItem.active:focus-visible { box-shadow: inset 0 0 0 2px var(--color-gold), inset 0 0 12px rgba(200, 164, 90, 0.06), var(--glow-gold); }`
- `.toggle:focus-visible { outline: none; box-shadow: inset 0 0 0 2px var(--color-gold); color: var(--color-gold); }`
- File: `Admin-panel/src/components/layout/Sidebar.module.css`
- Insertion: lines 196–203 (after `.active:hover`) and 263–267 (after `.toggle:hover`).

### TopBar.module.css
- `.iconBtn:focus-visible { outline: none; box-shadow: var(--glow-gold); }`
- `.profile:focus-visible { outline: none; box-shadow: var(--glow-gold); }`
- File: `Admin-panel/src/components/layout/TopBar.module.css`
- Insertion: lines 61–64 (after `.iconBtn:hover`) and 102–105 (after `.profile:hover`).

Deviation note: SM's `.userChip:focus-visible` rule maps to admin's `.profile`; SM's
`.mobileMenuBtn:focus-visible` has no admin counterpart because admin's TopBar.jsx
ships no mobile menu button. No new rule was added for a class that doesn't exist.

---

## P3 — AdminProfile avatar gold flourish + name underline grow (B.5)

**Verdict: APPLIED (partially — most pieces were already present)**

Pre-edit audit:
- `.avatarCircle:hover { transform: scale(1.05); box-shadow: var(--glow-gold); }` —
  ALREADY PRESENT (admin AdminProfile.module.css L48–51).
- `.profileName::after` 30px underline + `transition: width var(--transition-base)` —
  ALREADY PRESENT (L80–90).
- `.profileHeader:hover .profileName::after { width: 90px }` — ALREADY PRESENT (L77–79).
- `background-image: var(--gradient-gold-subtle);` layered on `.avatarCircle` — MISSING.

Single missing piece added:

```css
/* `--gradient-gold-subtle` layered over the gold-bg color produces the
   audit-spec'd subtle radial flourish (B.5 pattern, mirrors store-manager). */
background-image: var(--gradient-gold-subtle);
```

- File: `Admin-panel/src/pages/admin/AdminProfile.module.css`
- Insertion: lines 36–38 inside `.avatarCircle` (between `background:` and `color:`).

---

## P4 — ProductsManagement product card image hover zoom (B.7)

**Verdict: APPLIED**

Admin's `.productCard` already had `overflow: hidden` (L129 pre-edit, confirmed). Added
the zoom rule wrapped in `prefers-reduced-motion: no-preference`:

```css
/* B.7 — Subtle image zoom on card hover. Wrapper has `overflow: hidden`. */
@media (prefers-reduced-motion: no-preference) {
  .productCard .cardImage {
    transition: transform 200ms ease;
  }

  .productCard:hover .cardImage {
    transform: scale(1.04);
  }
}
```

- File: `Admin-panel/src/pages/admin/ProductsManagement.module.css`
- Insertion: lines 178–188 (after `.cardImage` definition).
- 200ms ≤ 250ms ban; `transform`/`transition` only on the inner `.cardImage`, no
  `transition: all`.

---

## P5 — OrdersManagement order details modal mini-timeline (B.6)

**Verdict: APPLIED (per SM compromise — no per-step icons)**

Admin's `Timeline.jsx` doesn't expose an `icon` slot (verified — L8 signature is
`{ steps = [] }` with `{label, date?, done, active, description?}` per step). Mirrored
SM's identical compromise: text labels only, no Lucide icons per step.

### CSS additions — `Admin-panel/src/pages/admin/OrdersManagement.module.css`
Inserted between `.orderDetailsContent` and `.orderInfoSection,.orderSummarySection`
at lines 116–134:

```css
/* B.6 Timeline section — Order status progression */
.timelineSection {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-block-end: var(--space-5);
  padding-block-end: var(--space-4);
  border-block-end: 1px solid var(--color-cream-dark);
}

.timelineCancelledNote {
  font-size: var(--font-size-sm);
  color: var(--color-red);
  background: var(--color-red-bg);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  font-weight: var(--font-weight-bold);
}
```

### JSX additions — `Admin-panel/src/pages/admin/OrdersManagement.jsx`
- Imported `Timeline` (line 11).
- Added `STATUS_INDEX` map and `TIMELINE_LABELS` array at module scope (lines 33–44):
  - `'جديد' → 0, 'قيد التجهيز' → 1, 'تم الشحن' → 2, 'مكتمل' → 3,
    'ملغي'/'مرتجع' → -1` (cancelled/returned).
- Inserted the timeline IIFE block above `Order Summary` in the modal (lines 327–346):
  past steps `done`, current `active`, future `pending` (admin Timeline already pulses
  the active dot). Cancelled/returned: all steps pending + `.timelineCancelledNote`
  with appropriate Arabic copy ("تم إلغاء الطلب" / "تم إرجاع الطلب").

Follow-up note: admin Timeline could be extended in a future change to accept an
optional `icon` slot per step (Lucide component). Once that ships, this admin block
and SM's mirror can both adopt FileText/Package/Truck/CheckCircle2 icons. Tracked as
a "Timeline icon-slot" follow-up; out of scope for this backport.

---

## P6 — ReviewsManagement sentiment ordering + attention badge (B.8)

**Verdict: APPLIED**

Admin's ReviewsManagement was sorting by chronology only. Mirrored SM's `B.8`:

### JSX changes — `Admin-panel/src/pages/admin/ReviewsManagement.jsx`
- Module-scope predicate (line 29):
  `const needsAttention = (r) => r.rating <= 3 && r.status === 'بانتظار';`
- Added `toArabicNum` to the formatters import (was not previously imported).
- Augmented `filtered` `useMemo` (lines 252–263) to apply a stable priority sort:
  needs-attention rows lift to the top, original order preserved within each group;
  source array (`reviews`) is not mutated.
- New `attentionCount` `useMemo` (lines 265–268).
- Header Badge (lines 329–334) — variant=`danger`, hidden when `attentionCount === 0`.

The header keeps its existing `.headerIcon` + grow-on-hover-underline; the badge
appears as a third flex child after the title block.

---

## P7 — Page-header icon-tile + grow-on-hover-underline pattern

**Verdict: MIXED** — applied to 3 pages, skipped on 3 already-compliant pages.

| Page                  | Pre-state                                      | Action                       |
| --------------------- | ---------------------------------------------- | ---------------------------- |
| ReviewsManagement     | Has `.headerIcon` + grow-on-hover              | SKIP (already present)       |
| Notifications         | Has `.headerIcon` + grow-on-hover              | SKIP (already present)       |
| AdminProfile          | Different shape — `.profileHeader` + avatar    | SKIP (different page atom)   |
| Analytics             | Has grow-on-hover via `.topBar:hover`; complex right-side filter rail. Adding an icon tile would visually disrupt the filter row. | SKIP (deliberate — see deviation below) |
| ProductsManagement    | Has grow-on-hover; no icon tile                | APPLIED (`Package` icon)     |
| OrdersManagement      | Has grow-on-hover; no icon tile                | APPLIED (`ShoppingCart` icon)|
| UserManagement        | Has grow-on-hover; no icon tile                | APPLIED (`Users` icon)       |

### ProductsManagement
- CSS `.headerTitleBlock`, `.headerIcon`, `.pageHeader:hover .headerIcon` added at
  lines 24–47 of `ProductsManagement.module.css`.
- JSX wraps the existing `<div>` title block with `.headerTitleBlock` and prefixes a
  `Package` icon tile (32px, `strokeWidth={2}`). Lines 401–410 of
  `ProductsManagement.jsx`. The `.headerActions` block on the right-hand side is
  unchanged; flex still distributes title-block ↔ actions across the card.

### OrdersManagement
- `.pageHeader` retargeted from `flex-direction: column` to `align-items: center;
  flex-wrap: wrap` (lines 9–14 of `OrdersManagement.module.css`).
- `.headerIcon` rule added at lines 22–37. `ShoppingCart` icon imported in JSX.
- JSX (lines 184–193 of `OrdersManagement.jsx`) wraps the title in an icon-tile + 
  title block; `<p className={styles.pageSubtitle}>` is inside the title block.

### UserManagement
- CSS `.headerTitleGroup`, `.headerIcon`, `.pageHeader:hover .headerIcon` added at
  lines 16–43 of `UserManagement.module.css`. `.pageHeader`'s `align-items` flipped
  from `flex-end` to `center` so the icon-tile aligns with the title baseline.
- JSX wraps the existing `.headerTitle` block with `.headerTitleGroup` and prefixes a
  `Users` icon tile. Lines 244–254 of `UserManagement.jsx`. The "إضافة مستخدم جديد"
  Button is unchanged on the right.

### Deviation: Analytics not modified
The task lists Analytics as a candidate. Inspecting the JSX shows `.topBar` is a
single-row flex container holding the title block and a 3-element filter rail
(`SelectField` for store + `DateRangePicker` + Export `Button`). On narrow screens
this row already wraps; injecting a 60×60 icon tile in front of the title would
cause the filter rail to drop to a second line on more breakpoints. The grow-on-hover
underline already ships (`.topBar:hover .pageTitle::after { width: 155px }` at L30–32
of `Analytics.module.css`). Net assessment: skipping is the conservative call.
Re-evaluate when/if Analytics's filter rail is moved to a secondary toolbar row.

---

## P8 — KPI trend deltas in Analytics (B.2)

**Verdict: SKIPPED (already present)**

Admin's Analytics already wires `trend` and `trendUp` props on every `<StatCard>` in
the KPI row. `KPI_DATA` (lines 88–122 of `Analytics.jsx`) carries `trend` strings
for all four tiles (revenue, conversion, AOV, satisfaction) and the iteration at
lines 322–333 spreads them onto each card. No change needed.

ENHANCEMENT_LOG promotion verdict for B.2 was "NO — admin's `/ui/StatCard.module.css`
already supplies the trend slots; this was Reports-page wiring only." Confirmed
post-implementation.

---

## Verification

### Grep checks
- `:focus-visible` in admin Button / Sidebar / TopBar modules — ALL PRESENT.
- `transform: scale(1.04)` in `ProductsManagement.module.css` — PRESENT (L184).
- `background-image: var(--gradient-gold-subtle)` in `AdminProfile.module.css` —
  PRESENT (L38).
- `attentionCount` in `ReviewsManagement.jsx` — PRESENT (3 references).
- `STATUS_INDEX` / `TIMELINE_LABELS` / `timelineSection` in `OrdersManagement` —
  ALL PRESENT.

### Build
- `npm run build` from `Admin-panel/`: **PASS** (`vite v8.0.3 / built in 1.17s`,
  2525 modules transformed). The chunk-size warning on `react-pdf.browser` is
  pre-existing and unrelated.

### Lint
- `npm run lint`: **2 warnings, 0 errors** — both warnings are pre-existing and
  located in files this backport did not touch (`Toast.jsx` and `MarketingScenePage.jsx`).

---

## Files modified

| File                                                            | Change                          |
| --------------------------------------------------------------- | ------------------------------- |
| `Admin-panel/src/components/ui/Button.module.css`               | +4 lines (`:focus-visible`)     |
| `Admin-panel/src/components/layout/Sidebar.module.css`          | +13 lines (3 focus rules)       |
| `Admin-panel/src/components/layout/TopBar.module.css`           | +10 lines (2 focus rules)       |
| `Admin-panel/src/pages/admin/AdminProfile.module.css`           | +3 lines (avatar gradient)      |
| `Admin-panel/src/pages/admin/ProductsManagement.module.css`     | +35 lines (header tile + zoom)  |
| `Admin-panel/src/pages/admin/ProductsManagement.jsx`            | +6 lines (icon-tile JSX)        |
| `Admin-panel/src/pages/admin/OrdersManagement.module.css`       | +37 lines (timeline + icon)     |
| `Admin-panel/src/pages/admin/OrdersManagement.jsx`              | +35 lines (Timeline + icon-tile)|
| `Admin-panel/src/pages/admin/ReviewsManagement.jsx`             | +20 lines (sentiment + Badge)   |
| `Admin-panel/src/pages/admin/UserManagement.module.css`         | +28 lines (icon-tile)           |
| `Admin-panel/src/pages/admin/UserManagement.jsx`                | +6 lines (icon-tile JSX)        |

---

## Constraint compliance

- No new tokens / fonts / colors / radii. Reused existing tokens
  (`--glow-gold`, `--gradient-gold-subtle`, `--color-red`, `--color-red-bg`,
  `--color-gold`, `--color-gold-bg`, `--color-cream-dark`, `--space-*`,
  `--radius-*`, `--font-*`, `--shadow-*`, `--transition-*`).
- All transitions are explicit lists (no `transition: all` introduced).
- No motion >250ms (zoom is 200ms; underline grow uses existing
  `--transition-base`).
- Side-stripe ban respected — no permanent `border-left/right ≥ 3px solid <gold>`
  introduced; `border-block-start: 3px solid transparent` reveal-on-hover signature
  was already part of the pattern admin shipped.
- No behavioral changes — props, callbacks, data shapes preserved across all edits.
- store-manager-dashboard/ and customer-guest/ are untouched (verified by `git
  status` scope).

---

## New follow-ups discovered

1. **Timeline icon-slot extension.** Admin's `Timeline.jsx` has no `icon` prop on
   each step. SM's B.6 deferred the same gap. A small extension (`step.icon` →
   render a Lucide component inside the dot) would let Orders timelines surface
   `FileText / Package / Truck / CheckCircle2` per step in both apps. Same change
   shipped to admin and SM at once. Tracked.
2. **Store-manager Button focus parity.** P1 closed the admin half of the cross-cutting
   `:focus-visible` gap. SM's Button.module.css was previously byte-identical with
   admin and now diverges by 4 lines. Mirroring the same `:focus-visible` rule into
   SM (single edit, 4 lines) restores byte-parity. Out of scope for this backport;
   record for a future SM polish wave.
