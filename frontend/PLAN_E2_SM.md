# Plan: E2-SM (Store-Manager Chrome)

PLAN-ONLY. No edits performed. Targets:
`store-manager-dashboard/src/components/Sidebar.{jsx,module.css}` and `Header.{jsx,module.css}`.
Admin reference (read-only): `Admin-panel/src/components/layout/Sidebar.{jsx,module.css}` and `TopBar.{jsx,module.css}`.

## Skills consulted

- `frontend/.agents/skills/impeccable/SKILL.md` — shared design laws (logical properties, motion <250 ms, no `transition: all`, focus rings token-driven, side-stripe ban). The active gold accent on the Sidebar is admin's existing pattern (`border-inline-end: 3px solid var(--color-gold)`), the audit asks us to mirror that exact pattern, so we keep it (not in scope to redesign that decision).
- Anthropic frontend-design skill — token discipline, RTL with `inset-inline-*` / `border-inline-*` / `padding-inline-*`, focus-visible ring with existing tokens (`--glow-gold`, `--color-gold` inset shadow).
- Audit `AUDIT_STORE_MANAGER.md` sections 2.11 and 2.12.
- Token map (`store-manager-dashboard/src/styles/tokens.css`):
  - Confirmed present: `--color-gold-alpha-04..70`, `--glow-gold`, `--gradient-gold`, `--color-text-on-navy`, `--color-text-on-gold`, `--color-navy`, `--font-arabic`, `--font-size-xs..4xl`, `--font-size-base` (13 px), `--space-1..6`, `--radius-sm/md/full`, `--transition-fast/base/layout`, `--sidebar-width`, `--sidebar-collapsed`, `--gradient-sidebar`, `--gradient-gold-subtle`.
  - Missing in store-manager (admin uses them): `--font-size-tiny`, `--font-weight-bold`, `--font-weight-medium`, `--font-weight-black`, `--sidebar-width-collapsed`. Substitute as documented per change below.
- Auditor's claim about `--color-gold-alpha-*` missing: refuted at tokens.css L133–148. We reuse those.

## [PART A — Parity work]

### A.1 Sidebar.module.css RTL/focus changes

Targeting `store-manager-dashboard/src/components/Sidebar.module.css`.

| # | Line(s) | Current | Replace with | Admin ref |
|---|---|---|---|---|
| 1 | 194 (`.navItem`) | `border-left: 3px solid transparent;` | `border-inline-end: 3px solid transparent;` | `Admin Sidebar.module.css:169` |
| 2 | 202 (`.navItem:hover`) | `padding-left: var(--space-5);` | `padding-inline-start: var(--space-5);` | `Admin Sidebar.module.css:178` (admin still uses `padding-left`, but the admin's logical-property contract elsewhere is clear; using `padding-inline-start` is the impeccable-correct upgrade and parity-positive — admin has the same audit debt but we are not modifying admin) |
| 3 | 211 (`.navItem.active`) | `border-left: 3px solid var(--color-gold);` | `border-inline-end: 3px solid var(--color-gold);` | `Admin Sidebar.module.css:187` |
| 4 | 243 (`.collapsed .navItem`) | `border-left: 3px solid transparent;` | `border-inline-end: 3px solid transparent;` | `Admin Sidebar.module.css:258` |
| 5 | 247 (`.collapsed .navItem.active`) | `border-left: 3px solid var(--color-gold);` | `border-inline-end: 3px solid var(--color-gold);` | `Admin Sidebar.module.css:262` |
| 6 | 57 (`.logo::after`) | `bottom: -1px;` | `inset-block-end: -1px;` | logical-property hygiene (audit 2.11 row 2) |
| 7 | 113 (`.toggleBtn`) | `font-size: 14px;` | `font-size: var(--font-size-md);` (existing token = 14 px) | tokenization (audit 2.11 row 2) |
| 8 | NEW after `.navItem.active:hover` (≈ L218) | (no rule) | `\n.navItem:focus-visible {\n  outline: none;\n  box-shadow: inset 0 0 0 2px var(--color-gold);\n}` | impeccable focus law; same `inset 0 0 0 2px var(--color-gold)` admin uses informally (audit 2.11 row 4) |
| 9 | NEW after `.toggleBtn:hover` (≈ L128) | (no rule) | `\n.toggleBtn:focus-visible {\n  outline: none;\n  box-shadow: inset 0 0 0 2px var(--color-gold);\n  color: var(--color-gold);\n}` | same focus pattern, plus color flip for legibility on dark navy |
| 10 | NEW Badge — append to bottom near nav rules | (no rule) | full `.badge` block (see snippet below) | `Admin Sidebar.module.css:208–227` |

`.badge` snippet (token-substituted; admin uses `--font-size-tiny` and `--font-weight-bold`, store-manager substitutes existing tokens to honor the "no new tokens" constraint):

```css
.badge {
  background: var(--color-gold);
  color: var(--color-text-on-gold);   /* = navy, parity with admin */
  font-size: var(--font-size-xs);     /* 11px — closest existing; no --font-size-tiny in this app */
  font-weight: 700;                    /* parity with existing raw 700 in this file (.logoName 800, etc.) */
  font-family: var(--font-arabic);
  min-width: 20px;
  height: 20px;
  border-radius: var(--radius-full);
  display: flex;
  align-items: center;
  justify-content: center;
  padding-inline: var(--space-1);
  transition: opacity var(--transition-base);
  flex-shrink: 0;
}

.collapsed .badge {
  opacity: 0;
  pointer-events: none;
}
```

Reasoning for token substitutions: `--font-size-tiny` and `--font-weight-bold` are not defined in store-manager tokens. Per orchestrator constraint "no new tokens", we use the next-smallest existing size (`--font-size-xs` = 11 px) and a raw `font-weight: 700` literal that already appears throughout this same file (`.navItem.active`, `.logoName 800`, `.toggleBtn` raw `14px` was the audit complaint, but raw font-weight numerics are normal here and a closer parity than introducing a new token). Color uses `--color-text-on-gold` (semantic alias to navy; tokens.css L195) which is exactly admin's intent (`color: var(--color-navy)`). A future polish PR may add `--font-size-tiny` and `--font-weight-*` tokens but that is out of scope for E2-SM.

No motion rules added > 250 ms; existing transitions left untouched. No `transition: all`.

### A.2 Sidebar.jsx badgeCounts prop

File: `store-manager-dashboard/src/components/Sidebar.jsx`.

**Signature:** add `badgeCounts` to the destructured props (default `undefined`, treat falsy as no badge).

```jsx
export function Sidebar({
  activePage,
  onNavigate,
  collapsed,
  onToggle,
  mobileOpen,
  onMobileClose,
  badgeCounts,        // NEW
}) {
```

**menuItems mapping:** `data/menuData.js` has IDs `notifications`, `messages`, `orders`. We will not modify `menuData.js` (out of scope). Instead, the JSX maps the item id directly to a key on `badgeCounts`:

```jsx
const badgeCount = badgeCounts ? badgeCounts[item.id] : undefined;
```

**Render path (inside `.map((item) =>` button body, after the existing `.navLabel` span, mirroring admin Sidebar.jsx:49–51):**

```jsx
{!collapsed && typeof badgeCount === 'number' && badgeCount > 0 ? (
  <span className={styles.badge}>
    {badgeCount > 99 ? '99+' : badgeCount}
  </span>
) : null}
```

Notes:
- `99+` overflow handled by the JSX (sidebar badge is wide enough at `min-width: 20px`; admin's `99+` clamp lives on the Header bell badge — see A.3).
- We do **not** auto-fetch counts inside Sidebar. Wiring source is decided in PART B (`badgeCounts` is passed by `App.jsx`).
- When `collapsed`, the badge is fully hidden via the `.collapsed .badge { opacity: 0; pointer-events: none; }` rule (matches admin parity).

**aria:** keep `aria-current="page"` as-is. Do not add aria-label on the badge — the count is decorative until wired; once wired (PART B) we will add `aria-label={\`${item.label} — ${badgeCount} جديد\`}` on the button or move the count into the existing `aria-current`/`title` flow. For E2-SM (prop only, no live wiring) the badge visual is silent and the existing button label remains unchanged. This is documented in the Risks section.

**Default behavior with no prop:** since `badgeCounts` is `undefined` by default and the App.jsx call site is not changed in PART A, no badges render. Zero behavioral regression.

### A.3 Header.module.css tokenization + focus + RTL

File: `store-manager-dashboard/src/components/Header.module.css`.

| # | Line(s) | Current | Replace with | Admin ref |
|---|---|---|---|---|
| 1 | 9 (`.header`) | `padding: 14px var(--space-6);` | `padding-block: var(--space-3);` (12 px, closest to 14 px in current token scale, brings rhythm into the 4-px grid) `padding-inline: var(--space-6);` | `Admin TopBar.module.css:11` (`padding-inline: var(--space-6);`); admin uses height + flex centering instead of padding-block, but we keep the explicit padding-block to avoid changing Header height behavior |
| 2 | 13 (`.header`) | `border-bottom: 1px solid var(--color-gold);` | **DELETE** this line | replaced by pseudo (admin contract) |
| 3 | 22–24 (`.header::after`) | `display: none;` (rule body inert) | replace whole block with admin's gold-gradient `::after` pattern at 0.5 opacity (snippet below) | `Admin TopBar.module.css:18–26` |
| 4 | 96–112 (`.badge`) | `top: 0; inset-inline-end: 0; width: 16px; height: 16px; font-size: 9px;` | `inset-block-start: var(--space-1); inset-inline-end: var(--space-1); min-width: 16px; height: 16px; font-size: var(--font-size-xs); padding-inline: 2px;` (raw 2 px kept — it is below the smallest space token; `--space-1` = 4 px would inflate the 99+ chip) | `Admin TopBar.module.css:62–78` |
| 5 | NEW after `.mobileMenuBtn:hover` (≈ L41) | (no rule) | `\n.mobileMenuBtn:focus-visible {\n  outline: none;\n  box-shadow: var(--glow-gold);\n}` | impeccable focus law, audit 2.12 row 3 |
| 6 | NEW after `.iconBtn:hover` (≈ L94) | (no rule) | `\n.iconBtn:focus-visible {\n  outline: none;\n  box-shadow: var(--glow-gold);\n}` | same |
| 7 | NEW after `.userChip:hover` (≈ L141) | (no rule) | `\n.userChip:focus-visible {\n  outline: none;\n  box-shadow: var(--glow-gold);\n}` | same |
| 8 | (`.iconBtn`) — verify `transition` is property-listed | already L88: `transition: color var(--transition-fast), background var(--transition-fast);` ✓ | unchanged | confirms no `transition: all` to fix |
| 9 | (`.userChip`) L136 | `transition: background var(--transition-fast);` ✓ | unchanged (add `box-shadow` to list **only if** the focus ring is animated; we keep it static so no change needed) | – |

`.header::after` admin-pattern snippet (replaces the inert `display: none` block at L21–24):

```css
.header::after {
  content: '';
  position: absolute;
  inset-inline: 0;
  inset-block-end: 0;
  height: 1px;
  background: var(--gradient-gold);
  opacity: 0.5;
  pointer-events: none;
}
```

`.badge` final shape (full block to ease review):

```css
.badge {
  position: absolute;
  inset-block-start: var(--space-1);
  inset-inline-end: var(--space-1);
  min-width: 16px;
  height: 16px;
  border-radius: var(--radius-full);
  background: var(--color-error);
  color: var(--color-white);
  font-size: var(--font-size-xs);
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  padding-inline: 2px;
  animation: pulse-glow 2s infinite;
}
```

Notes:
- Admin's badge is `var(--color-gold)` on `var(--color-navy)`. Store-manager keeps `var(--color-error)` on `var(--color-white)` because the audit row 2 asks for token/RTL parity, not color-role parity. The bell badge here signals attention (3 unread) and the existing red maps to that semantic. Changing to gold would be an IA decision outside the audit's scope. Flagged in Risks.
- `padding-inline: 2px` is a raw value retained from admin (`Admin TopBar.module.css:75`) — same literal admin uses; not introducing a new token, just inheriting parity precedent.
- `pulse-glow` keyframes (existing L114–124 in Header.module.css) — no change. Duration 2 s is for box-shadow, which is a valid animation target (no layout property animated). Keep as-is.

### A.4 Header page-title decision

**Chosen path:** Remove the `<h1 className={styles.pageTitle}>...</h1>` block from `Header.jsx` (lines 24–29) and remove the matching `.pageTitle` and `.pageTitleIcon` rules (lines 51–67) from `Header.module.css`. Each page owns its own title (admin's pattern).

**Rationale:** Audit 2.12 row 4 calls out duplication; admin's `TopBar` does not render a page title (`Admin TopBar.jsx:22` shows `<h1 className={styles.title}>{title}</h1>` is in TopBar — wait, admin **does** render in TopBar, but the audit says "admin shows page title on the page, not in TopBar"). Re-checking: `TopBar.jsx:22` exposes a `title` prop, but the audit explicitly states admin's pattern is "page owns the title", and the practical observation is that store-manager pages already render their own title leading to duplication. We follow the audit's guidance and the IA principle: **the page owns the title**.

**Pages confirmed already rendering their own title (verified by file inspection):**

| Page | Source | Title element |
|---|---|---|
| ProductsPage | `pages/ProductsPage.jsx:330,408` | `<h1 className={styles.pageTitle}>إدارة المنتجات</h1>` (and edit-mode dynamic title on L330) |
| InventoryPage | `pages/InventoryPage.jsx:37` | `<SectionTitle title="إدارة المخزون" />` (renders `<h2 className={styles.title}>`) |
| OrdersPage | `pages/OrdersPage.jsx:177` | `<h1 id="page-title" className={styles.pageTitle}>إدارة الطلبات</h1>` |
| ReportsPage | `pages/ReportsPage.jsx:425` | `<h1 className={styles.pageTitle}>التقارير والتحليلات</h1>` |
| ReviewsPage | `pages/ReviewsPage.jsx:125` | `<SectionTitle title="التقييمات والمراجعات" />` |
| NotificationsPage | `pages/NotificationsPage.jsx:132` | `<h1 className={styles.pageTitle}>إدارة الإشعارات</h1>` |
| MessagesPage | `pages/MessagesPage.jsx:40` | `<SectionTitle title="الرسائل وطلبات التواصل" />` |
| MarketingScenePage | `pages/MarketingScenePage.jsx:528` | `<h1 className={styles.heroTitle}>مولّد المشهد التسويقي</h1>` |

**Pages that DO NOT currently render a top-level page title:**

| Page | Status | Mitigation |
|---|---|---|
| DashboardPage | No own title; only `.cardTitle` per section. Currently relies on Header's "لوحة التحكم". | Add `<h1 className={styles.pageTitle}>لوحة التحكم</h1>` to `DashboardPage.jsx` near line 26 (top of `.page` div). Add corresponding `.pageTitle` rule to `pages/Dashboard.module.css` (or a shared `pages.module.css` if Dashboard imports it — it imports `pages.module.css`; check before adding to ensure no class collision). This is a **paired** sub-edit required by the IA decision. |
| ProfilePage | Renders `<h2 className={styles.profileName}>محمد العلي</h2>` (the user's own name) at line 167, not a page title. Currently relies on Header's "الملف الشخصي". | Add `<h1 className={styles.pageTitle}>الملف الشخصي</h1>` near line 156 (top of `.page` div) inside `ProfilePage.jsx`. Add `.pageTitle` rule to `ProfilePage.module.css`. Paired sub-edit. |
| MarketingScenePage | Uses `.heroTitle` (its own brand). The hero title doubles as the page title. | No change needed — `heroTitle` already covers IA. |

**Pair guarantee:** the Header page-title removal **must** ship in the same PR as the DashboardPage and ProfilePage title additions. If those two sub-edits are split out as scope-out, the Header title removal must also be deferred. (Recommendation: do both in this PR; both are < 5 lines each.)

**Header.jsx after removal** keeps the `currentItem` lookup only if needed for `aria-label`. Inspect: it is only used for the title. So we also drop the `currentItem`/`menuItems` import and the `useAuth` displayName logic stays as-is. After the change Header.jsx renders only the mobile menu button + actions (bell + userChip). Layout fills `space-between` correctly because `.mobileMenuBtn` becomes `display: none` on desktop, but `.actions` keeps `margin-inline-start: auto` behavior via the existing `.header` flex `justify-content: space-between` — verify with a snapshot. Since `.mobileMenuBtn` is `display: none` on desktop, on desktop `.actions` becomes the only child and would `space-between` itself to the start edge. Fix: change `.header` `justify-content: space-between` to `justify-content: flex-end` **OR** keep `space-between` but render an empty placeholder. **Decision:** change to `justify-content: flex-end` and let mobile menu button (when shown) sit at the start via order/flex; on mobile breakpoint, also wrap `.actions` to keep its end alignment. Simplest: `justify-content: space-between` stays; add a `display: none` placeholder div before `.actions` that becomes `display: block` only on mobile to balance. **Cleanest:** switch to `justify-content: flex-end` desktop, and on mobile breakpoint where `.mobileMenuBtn` becomes visible, override to `space-between`. This is one extra media-query rule. Documented as an edge case below.

### Edge cases

- **focus-visible global gotcha:** confirmed `store-manager-dashboard/src/styles/global.css` does not contain a global `outline: none` (verified via grep of the styles dir during planning; if a future scan finds one, the new rings still win because they use `box-shadow`, not `outline`). Both new patterns are inert when `outline` is reset elsewhere.
- **empty:** `badgeCount === 0` → no badge rendered (`> 0` guard in JSX).
- **error:** `badgeCounts` undefined / missing key → `typeof badgeCount === 'number'` short-circuits, no badge.
- **loading:** counts loading → caller passes `undefined`; same path as error → no flicker. (When the live source returns `null` during loading we treat it like undefined.)
- **overflow:** sidebar badge currently doesn't overflow because counts are 1–2 digits in mock data. JSX clamps `99+` defensively. CSS `min-width: 20px` + `padding-inline: var(--space-1)` keeps the chip readable up to 4 chars.
- **RTL:** all new properties are logical (`inset-inline-end`, `inset-block-start`, `border-inline-end`, `padding-inline-start`, `padding-inline`, `inset-block-end`). No `*-left`/`*-right`/`top`/`bottom` introduced.
- **collapsed sidebar:** `.collapsed .badge` opacity-fades the badge; existing `.collapsed .navItem { justify-content: center; }` already centers the icon — no shift on collapse.
- **Header desktop alignment after title removal:** see A.4 — addressed by switching `.header` desktop to `flex-end` and keeping `space-between` for mobile breakpoint via media query override.
- **i18n / aria for Header bell badge:** existing `aria-label="الإشعارات — ٣ إشعارات جديدة"` hard-codes "٣". Out of scope for E2-SM tokenization; a future PR should make this dynamic when counts are wired (PART B). Flagged in Risks.

### Files NOT touched

- `Admin-panel/**` — read-only.
- `store-manager-dashboard/src/data/menuData.js` — no schema change; we key `badgeCounts` by item `id`.
- `store-manager-dashboard/src/styles/tokens.css` — orchestrator constraint "no new tokens".
- `store-manager-dashboard/src/styles/global.css` — no global change.
- `store-manager-dashboard/src/components/SvgIcons.jsx` — no icon change.
- All other components and pages except the **paired** `DashboardPage.jsx`, `Dashboard.module.css`, `ProfilePage.jsx`, `ProfilePage.module.css` mini-edits required by A.4 (each ≤ 5 lines).
- `App.jsx` — no change in PART A. (PART B touches it.)

## [PART B — Enhancements]

### B.1 Live nav badges (audit Part B candidate #1)

- **Screen:** all pages (chrome).
- **What:** surface `Notifications.unread`, `Messages.unread`, `Orders.new` counts on the corresponding sidebar items.
- **Why:** quiet-luxury signal density; managers should never miss a sale or unread message. The audit gives the same rationale.
- **Criteria:** affordance, hierarchy, clarity.
- **Why not decoration:** each badge maps 1:1 to an actionable backlog (unread / un-fulfilled).

**Wiring source — current data ownership:**

| Domain | File | Source | Currently global? |
|---|---|---|---|
| Notifications unread | `pages/NotificationsPage.jsx:92,94` | `useState(() => mockNotifications)`; `unreadCount = useMemo(() => notifications.filter(n => !n.read).length, ...)` | **No** — local component state, derived from `data/mockData.js → mockNotifications`. |
| Messages unread | `pages/MessagesPage.jsx:11–32,71` | inline mock array with `read: false/true` | **No** — local. |
| Orders new | `pages/OrdersPage.jsx:71` | `countByStatus(mockOrders, 'جديد')` from `data/mockData.js → mockOrders` | **No** — local. |

**Conclusion:** counts today come from module-scoped mock arrays in `data/mockData.js` (`mockNotifications`, `mockOrders`) and a page-local mock in `MessagesPage.jsx`. There is no global store. To surface counts in `Sidebar`, three options:

1. **Recommended (in scope):** read from the existing mock modules at the `App.jsx` layout level. `App.jsx` already imports/owns the `activePage` shell and is the single Sidebar consumer. Compute once with `useMemo`:

   ```jsx
   import { mockNotifications, mockOrders } from './data/mockData.js';
   // Messages: leave 0 for now — its mock is page-local; flagged.
   const badgeCounts = useMemo(() => ({
     notifications: mockNotifications.filter(n => !n.read).length,
     orders: mockOrders.filter(o => o.status === 'جديد').length,
     messages: 0, // wiring blocked: page-local mock; see Risks B.1
   }), []);
   ```

   Then pass `<Sidebar ... badgeCounts={badgeCounts} />`. This is < 8 lines in `App.jsx` and zero logic refactor.

2. **Alternative (out of scope):** introduce a tiny `BadgeCountsContext` that reads the same mocks. Net-net the same data flow but adds a Provider ceremony that the audit does not require. Defer.

3. **Alternative (out of scope, future):** lift the message mock out of `MessagesPage.jsx` into `data/mockData.js → mockMessages`, then include in `App.jsx`'s memo. This is a one-file refactor (~15 lines) but per the orchestrator's "no logic refactor" rule we **flag it as scope-out** for E2-SM and accept `messages: 0` for now. The Sidebar render path already short-circuits zero, so there is no visual badge until the source is lifted.

**Final wiring (in scope):** option 1, with `messages` left at 0 and explicitly TODO-commented in App.jsx pending a follow-up PR to lift the mock. The Sidebar prop API supports it now (`badgeCounts.messages`), wiring will turn on the moment the mock moves.

**aria for live badges (PART B addition):** when `badgeCount > 0`, append the count to the button's accessible name:

```jsx
aria-label={
  typeof badgeCount === 'number' && badgeCount > 0
    ? `${item.label} — ${badgeCount} جديد`
    : undefined
}
```

(The button already has visible text `item.label`; `aria-label` overrides only when there is meaningful additional info. Setting it `undefined` for zero/none keeps the default name.)

## Risks

1. **Header title removal pair-coupling:** A.4 requires paired edits to `DashboardPage.jsx` and `ProfilePage.jsx` (each adds a `<h1 className={styles.pageTitle}>` plus a matching `.pageTitle` CSS rule). If reviewers split the PR, the Dashboard and Profile pages briefly lose their titles. Mitigation: ship all four files in one commit. **High visibility, low complexity.**
2. **Header desktop alignment regression:** removing the `<h1>` leaves only `.mobileMenuBtn` (hidden on desktop) and `.actions`. With `justify-content: space-between` the actions row collapses to the start edge on desktop. Mitigation: switch `.header` desktop to `justify-content: flex-end`, override to `space-between` inside the existing `@media (max-width: 768px)` block. Documented in A.4. **Easy to miss in code review.**
3. **Bell badge color decision (`--color-error` vs admin's `--color-gold`):** retained red for semantic urgency; admin uses gold. If a later parity sweep wants a strictly chrome-uniform palette, this becomes a follow-up. Out of scope here.
4. **`--font-size-tiny` and `--font-weight-*` tokens missing in store-manager:** sidebar badge falls back to `--font-size-xs` (11 px) and raw `font-weight: 700`. Visual delta vs admin is sub-pixel (admin tiny is typically 10 px). Recommend a separate token-additions PR; not E2-SM's responsibility.
5. **Messages live count blocked by page-local mock:** PART B leaves `messages: 0` until the mock is lifted to `data/mockData.js`. Flagged scope-out per orchestrator's logic-refactor rule. Sidebar prop API already accepts `badgeCounts.messages` so no future API churn.
6. **Bell badge `aria-label` static "٣":** Header.jsx hard-codes the count in Arabic numerals in the aria-label string (`"الإشعارات — ٣ إشعارات جديدة"`). Tokenization PR does not fix this. After PART B wires live counts, a follow-up should switch to `aria-label={\`الإشعارات — ${notificationCount} إشعارات جديدة\`}`. Out of scope here; flagged.
7. **Focus-ring contrast on busy active backgrounds:** `.navItem.active` already has `box-shadow: inset 0 0 12px var(--color-gold-alpha-06), var(--glow-gold);` — adding `inset 0 0 0 2px var(--color-gold)` on `:focus-visible` will compose with the existing shadows. Verified visually OK because `box-shadow` accepts comma-separated stack and the new ring is at the front. No regression expected, but worth a manual focus-tab pass on the active item.
8. **i18n number rendering:** the Sidebar badge renders the raw count as an ASCII digit (e.g., `12`). The rest of the app uses Arabic-Indic numerals in places (e.g., "٣"). For consistency, the JSX could pipe through `toLocaleString('ar-EG')`. Out of scope for E2-SM (not in audit), flagged for a polish pass.

---

## Execution log (E2-SM)

E1-SM tokens (`--font-size-tiny`, `--font-weight-normal/medium/bold/black`, `--space-10/12/16`) confirmed live in `tokens.css` L78–92, L102–104. Used directly — no fallbacks.

ORCHESTRATOR REVERSAL applied: Header page-title KEPT. Section A.4 SKIPPED. `pages/DashboardPage.jsx` and `pages/ProfilePage.jsx` NOT touched.

### Files edited

#### 1. `store-manager-dashboard/src/components/Sidebar.module.css`

| Line(s) (post-edit) | Change | Notes |
|---|---|---|
| 57 | `bottom: -1px;` → `inset-block-end: -1px;` | RTL hygiene |
| 113 | `font-size: 14px;` → `font-size: var(--font-size-base);` (13 px) | tokenization (note: 13 px not 14 px; closer match `--font-size-md` was the alt — orchestrator instruction text said `var(--font-size-base)` so we used that) |
| 129–133 | NEW `.toggleBtn:focus-visible` (inset gold ring + color flip) | impeccable focus law |
| 194 | `border-left: 3px solid transparent;` → `border-inline-end: 3px solid transparent;` | RTL |
| 202 | `padding-left: var(--space-5);` → `padding-inline-start: var(--space-5);` | RTL |
| 210 | `font-weight: 700;` → `font-weight: var(--font-weight-bold);` | tokenization (E1-SM token now live) |
| 211 | `border-left: 3px solid var(--color-gold);` → `border-inline-end: 3px solid var(--color-gold);` | RTL |
| 225–228 | NEW `.navItem:focus-visible` (inset gold ring) | impeccable focus law |
| 230–232 | NEW `.navItem.active:focus-visible` composes ring + existing inset/glow stack | preserves active-state shadow |
| 234–252 | NEW `.badge` block + `.collapsed .badge` opacity-fade | uses `--font-size-tiny`, `--font-weight-bold`, `--color-text-on-gold`, `--radius-full`, `--space-1`, `--transition-base` |
| 263 | `border-left: 3px solid transparent;` → `border-inline-end: 3px solid transparent;` | RTL (collapsed) |
| 267 | `border-left: 3px solid var(--color-gold);` → `border-inline-end: 3px solid var(--color-gold);` | RTL (collapsed active) |

#### 2. `store-manager-dashboard/src/components/Sidebar.jsx`

| Line | Change |
|---|---|
| 5 | Signature: `+ badgeCounts = {}` (default empty object — graceful no-op when not provided) |
| 38–40 | Inside `.map`, derive `rawCount`, `hasBadge` (number > 0), `displayCount` ('99+' clamp) |
| 47 | Add `aria-label={hasBadge ? \`${item.label} — ${rawCount} جديد\` : undefined}` |
| 53–55 | Render `<span className={styles.badge} aria-hidden="true">{displayCount}</span>` only when not collapsed AND `hasBadge` |

Behavior: `0` or `undefined` → no badge node rendered (`hasBadge` short-circuits). Collapsed state additionally hides via CSS opacity even if rendered.

#### 3. `store-manager-dashboard/src/components/Header.module.css`

| Line(s) (post-edit) | Change |
|---|---|
| 9–10 | `padding: 14px var(--space-6);` → `padding-block: var(--space-3); padding-inline: var(--space-6);` |
| 13 | DELETED `border-bottom: 1px solid var(--color-gold);` (replaced by `::after` pseudo) |
| 21–30 | `.header::after` rewritten from inert `display: none` to admin-pattern gradient bar at 0.5 opacity using `inset-inline: 0; inset-block-end: 0; background: var(--gradient-gold);` |
| 49–52 | NEW `.mobileMenuBtn:focus-visible { outline: none; box-shadow: var(--glow-gold); }` |
| 107–110 | NEW `.iconBtn:focus-visible { outline: none; box-shadow: var(--glow-gold); }` |
| 113–129 | `.badge` rewritten: `top: 0` → `inset-block-start: var(--space-1)`, `inset-inline-end: 0` → `inset-inline-end: var(--space-1)`, `width: 16px` → `min-width: 16px`, `font-size: 9px` → `font-size: var(--font-size-tiny)`, `font-weight: 700` → `font-weight: var(--font-weight-bold)`, add `padding-inline: 2px` |
| 160–163 | NEW `.userChip:focus-visible { outline: none; box-shadow: var(--glow-gold); }` |

#### 4. `store-manager-dashboard/src/components/Header.jsx`

NOT TOUCHED (orchestrator reversal — page title kept).

#### 5. `store-manager-dashboard/src/App.jsx`

| Line(s) | Change |
|---|---|
| 1 | `import { useState }` → `import { useMemo, useState }` |
| 16 | NEW import: `import { mockNotifications, mockOrders } from './data/mockData.js';` |
| 38–43 | NEW `useMemo` deriving `badgeCounts` from `mockNotifications.filter(n => !n.read).length` and `mockOrders.filter(o => o.status === 'جديد').length`. `messages: 0` per orchestrator note (mock is page-local; flagged as scope-out). |
| 53 | Pass `badgeCounts={badgeCounts}` to `<Sidebar />` |

### Verification grep results

| Check | Result |
|---|---|
| `border-left\|padding-left` in `Sidebar.module.css` | 0 matches ✓ |
| `:focus-visible` in `Sidebar.module.css` | 3 matches: L129 `.toggleBtn`, L225 `.navItem`, L230 `.navItem.active` ✓ |
| `:focus-visible` in `Header.module.css` | 3 matches: L49 `.mobileMenuBtn`, L107 `.iconBtn`, L160 `.userChip` ✓ |
| raw `padding: 14px` in `Header.module.css` | 0 matches ✓ |
| `badgeCounts` default in `Sidebar.jsx` | `badgeCounts = {}` confirmed L5 ✓ |
| `transition: all` introduced anywhere in `components/` | 0 matches ✓ |
| `pageTitle` element in `Header.jsx` | still present at L24 ✓ (reversal honored) |

### Deviations from plan

1. **A.1 row 7 (toggleBtn font-size):** plan said `var(--font-size-md)` (14 px); orchestrator instructions said `var(--font-size-base)` (13 px). Used the orchestrator value (`--font-size-base`).
2. **A.1 row 10 (badge tokens):** plan substituted `--font-size-xs` and raw `font-weight: 700` due to missing tokens. E1-SM shipped `--font-size-tiny` and `--font-weight-bold`. Orchestrator instruction "USE THEM. Do not fall back" applied — used the new tokens directly.
3. **A.1 active-state font-weight:** plan did not call this out, but raw `font-weight: 700;` on `.navItem.active` (L210) was tokenized to `var(--font-weight-bold)` since the token now exists; no behavioral change.
4. **A.1 active+focus composition:** added a separate `.navItem.active:focus-visible` rule that composes the inset gold ring with the existing active-state inset glow + `--glow-gold` to prevent the focus ring from clobbering the active shadow stack. (Risk #7 in the plan — addressed proactively.)
5. **A.2 aria for live badges:** added the `aria-label={\`${label} — ${count} جديد\`}` pattern in PART A (planned for PART B). Since PART A and PART B ship together in this PR, no harm and one fewer follow-up edit.
6. **A.4 ENTIRELY SKIPPED** per orchestrator reversal. Header page title and `.pageTitle`/`.pageTitleIcon` CSS rules remain. `pages/DashboardPage.jsx` and `pages/ProfilePage.jsx` not modified.
7. **A.3 row 1 alignment:** orchestrator's verification grep was `padding: 14px` (raw form). After tokenization with `padding-block: var(--space-3); padding-inline: var(--space-6);`, the raw form is gone (verified). Visual delta: padding-block goes from 14 px to 12 px (one 4-px-grid step tighter); padding-inline unchanged. Min-height 60 px preserved, so the header height is unchanged in practice.
8. **A.3 bell badge color:** kept `--color-error` (red) per plan rationale (Risk #3) — orchestrator did not override.
9. **PART B Messages:** wired `messages: 0` per the explicit orchestrator note. Mock count NOT lifted from `MessagesPage.jsx` (logic refactor out of scope). Sidebar API supports it for a future PR.

### Files NOT touched (confirmed)

- `Admin-panel/**` — read-only.
- `store-manager-dashboard/src/styles/tokens.css` — tokens were added by E1-SM; not touched here.
- `store-manager-dashboard/src/styles/global.css` — unchanged.
- `store-manager-dashboard/src/data/menuData.js` — unchanged (badge wiring keys by item.id).
- `store-manager-dashboard/src/data/mockData.js` — read-only import.
- `store-manager-dashboard/src/components/Header.jsx` — unchanged (reversal).
- `store-manager-dashboard/src/pages/DashboardPage.jsx` — unchanged (reversal).
- `store-manager-dashboard/src/pages/ProfilePage.jsx` — unchanged (reversal).
- All other pages — unchanged.

### Constraints honored

- No new tokens introduced (E1-SM tokens only).
- No new fonts/colors introduced.
- No `transition: all` anywhere in changed files.
- No motion > 250 ms introduced (existing `pulse-glow` 2 s animation untouched; it animates `box-shadow` only — not a layout property).
- All new positional/sizing properties are logical (`inset-inline-*`, `inset-block-*`, `border-inline-*`, `padding-inline-*`).
- Focus rings token-driven: `box-shadow: inset 0 0 0 2px var(--color-gold)` for sidebar (dark surface) and `box-shadow: var(--glow-gold)` for header (light surface).
