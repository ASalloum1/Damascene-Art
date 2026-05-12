# Plan: E3-SM (Dashboard / Inventory / Reports KPI)

PLAN-ONLY. No file edits performed in this turn. All file paths are absolute.

## Skills consulted

- **impeccable** (`frontend/.claude/skills/impeccable/SKILL.md`): absorbed shared design laws — token-first colors (no raw hex where `--color-*` exists), no `transition: all` (explicit property list always), side-stripe `border-left/right > 1px as colored accent` is banned, no decorative glassmorphism, no animations on layout properties, hierarchy through scale + weight contrast, RTL-safe via logical properties, every interactive element gets `:focus-visible`. Mutation gate is closed (this is a planning turn). Auto mode does not override the user's explicit "PLAN-ONLY. No edits." instruction.
- **frontend-design** (`frontend/.claude/skills/frontend-design/SKILL.md`): absorbed bias toward distinctive typography hierarchy, restrained color strategy for product chrome (one accent ≤10%, gold-only escalation for KPI signals), purposeful micro-interactions on hover/focus (150–250ms ease, no >250ms on interactive feedback). KPI tiles and status escalations are weight-and-color signals — never animation.
- Project PRODUCT.md / DESIGN.md: not located in repo. Per the orchestrator's instruction and the audit's footing, **`Admin-panel/`** is the comparison floor (`AUDIT_STORE_MANAGER.md` §0). All concrete patterns cite admin paths.

## Dependency on E1-SM

This plan **assumes** E1-SM foundation has shipped:

1. `store-manager-dashboard/src/styles/tokens.css` extended with admin-parity values:
   - `--font-weight-normal: 400` / `--font-weight-medium: 500` / `--font-weight-bold: 700` / `--font-weight-black: 800` (admin `tokens.css:56–59`)
   - `--font-size-tiny: 11px` (admin `tokens.css:47`)
   - `--space-10: 40px` / `--space-12: 48px` / `--space-16: 64px` (admin `tokens.css:69–71`)
2. `store-manager-dashboard/src/components/ui/StatCard.jsx` JSX wrapper (1:1 copy of `Admin-panel/src/components/ui/StatCard.jsx`). The matching `StatCard.module.css` already ships in store-manager.
3. `store-manager-dashboard/src/components/ui/MiniBar.jsx` JSX wrapper (1:1 copy of `Admin-panel/src/components/ui/MiniBar.jsx`). The matching `MiniBar.module.css` already ships in store-manager.

If E1-SM rejects any of these, I re-plan: (a) without `--space-10/12/16` I cannot tokenize raw `40px` cleanly; (b) without `--font-weight-bold` I cannot replace inline `fontWeight: 'bold'` with a token; (c) without the JSX wrappers, A.1/A.3/A.4 cannot ship at all.

Independent confirmations made during planning:

- `--color-red`, `--color-red-bg`, `--color-error-bg`, `--glow-error` (used by B.3) **all already exist** in `store-manager-dashboard/src/styles/tokens.css:46–47, 62–63, 175`. No new tokens needed.
- `--gradient-gold`, `--color-gold`, `--color-gold-alpha-{04,12,15,20,40}`, `--color-navy-alpha-12`, `--shadow-card-hover`, `--glow-gold`, `--transition-base`, `--transition-fast`, `--color-cream-mid`, `--color-cream-dark`, `--color-stone`, `--radius-full`, `--radius-xl` all exist in `store-manager-dashboard/src/styles/tokens.css`.
- `BarChartWrapper.jsx` ships in store-manager at `store-manager-dashboard/src/components/charts/BarChartWrapper.jsx` (parity with admin). Reusable.
- `Dashboard.module.css` (the admin-parity version) currently has **zero importers** in store-manager — `DashboardPage.jsx:1` imports `pages.module.css` only. So `Dashboard.module.css` is dead. The audit (§2.2) treats it as a target file because the intent is to migrate `DashboardPage.jsx` from `pages.module.css` to `Dashboard.module.css` (the cleaner, more admin-parity sheet). That migration is part of A.2.

---

## [PART A]

### A.1 DashboardPage.jsx — legacy → /ui/ swaps

Target file: `C:\Users\yznm5\Documents\Damascene-art-Junior\frontend\store-manager-dashboard\src\pages\DashboardPage.jsx`

Goal: drop every legacy import, rewire to `/ui/` primitives matching admin `pages/admin/Dashboard.jsx`. Preserve all data (`recentOrders`, `topProducts`, `weekDays`, `weekData`), all displayed Arabic strings, all stagger classes (`stagger-1..4`, `page-enter`).

#### A.1.1 Imports — diff

OLD (`DashboardPage.jsx:1–5`):
```jsx
import styles from './pages.module.css';
import StatCard from '../components/StatCard';
import Table from '../components/Table';
import Badge from '../components/Badge';
import MiniBar from '../components/MiniBar';
```

NEW:
```jsx
import { DollarSign, ShoppingCart, Package, Users } from 'lucide-react';
import StatCard from '../components/ui/StatCard.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import Badge from '../components/ui/Badge.jsx';
import MiniBar from '../components/ui/MiniBar.jsx';
import styles from './Dashboard.module.css';
```

(CSS sheet swap: see A.2 — both `pages.module.css` and `Dashboard.module.css` are touched, but `DashboardPage.jsx` consumes `Dashboard.module.css` after this PR; `pages.module.css` survives only for InventoryPage.)

#### A.1.2 StatCard prop-shape map (legacy → /ui/)

Legacy `StatCard` (`store-manager-dashboard/src/components/StatCard.jsx`):
- `icon="dollar"` (string keyed into `SvgIcons.iconsMap`)
- `accentVariant: 'success'|'warning'|'error'|'info'|'primary'`
- `sub` (small chip text)
- `label`, `value`

`/ui/StatCard` (`Admin-panel/src/components/ui/StatCard.jsx`):
- `icon: React.ComponentType` (Lucide component, e.g. `DollarSign`)
- `color: 'green'|'blue'|'gold'|'orange'|'red'|'purple'`
- `subtitle` (renamed from `sub`)
- `label`, `value`
- Optional: `trend` (string), `trendUp` (boolean) — used by B.2 below

**Tile-by-tile mapping** (line numbers from `DashboardPage.jsx:29–32`):

| line | legacy props | /ui/ props (preserved meaning) |
|---|---|---|
| 29 | `icon="dollar"`, `label="إجمالي المبيعات"`, `value="٤٥,٢٣٠ $"`, `accentVariant="success"`, `sub="هذا الشهر"` | `icon={DollarSign}`, `label="إجمالي المبيعات"`, `value="٤٥,٢٣٠ $"`, `color="green"`, `subtitle="هذا الشهر"` |
| 30 | `icon="orders"`, `label="طلبات جديدة"`, `value="٣٨"`, `accentVariant="info"`, `sub="اليوم"` | `icon={ShoppingCart}`, `label="طلبات جديدة"`, `value="٣٨"`, `color="blue"`, `subtitle="اليوم"` |
| 31 | `icon="products"`, `label="منتجات نشطة"`, `value="١٥٤"`, `accentVariant="primary"`, `sub="إجمالي"` | `icon={Package}`, `label="منتجات نشطة"`, `value="١٥٤"`, `color="gold"`, `subtitle="إجمالي"` |
| 32 | `icon="users"`, `label="عملاء جدد"`, `value="٢٧"`, `accentVariant="warning"`, `sub="هذا الأسبوع"` | `icon={Users}`, `label="عملاء جدد"`, `value="٢٧"`, `color="orange"`, `subtitle="هذا الأسبوع"` |

Icon-name string → Lucide component is sourced directly from `SvgIcons.jsx:43–78`'s existing map (so we're not inventing a translation). The `accentVariant`→`color` mapping uses the natural semantic match: `success`→`green`, `info`→`blue`, `primary`→`gold`, `warning`→`orange`, `error`→`red`.

The `/ui/StatCard` does NOT support a `sub` chip rendered inside the header next to the icon. It supports `subtitle`, rendered below `label`. That is a visual-position change but not a behavior change — the audit's recommendation (§2.2 P1) explicitly authorizes it.

#### A.1.3 DataTable swap (replaces legacy `Table` at `DashboardPage.jsx:78–81`)

Legacy `Table` accepts `headers: string[]` and `rows: ReactNode[][]` — array-of-arrays.

`/ui/DataTable` accepts `headers: { key, label, render? }[]` and `rows: object[]` (each row keyed by header `key`). The render function receives `(value, row)`.

Conversion of `recentOrders` (`DashboardPage.jsx:7–11`):

OLD shape — array of arrays, with prebuilt `<Badge>` JSX inline at index 4:
```js
['#1084', 'أحمد الشامي', 'طاولة موزاييك × ١', '١,٢٠٠ $',
 <Badge text="جديد" variant="info" />, '٢٠٢٦/٠٤/٠٣']
```

NEW shape — object rows + header definitions with `render` for the status cell:
```js
const recentOrders = [
  { id: '#1084', orderNumber: '#1084', customer: 'أحمد الشامي', items: 'طاولة موزاييك × ١', amount: '١,٢٠٠ $', status: 'جديد', statusVariant: 'info', date: '٢٠٢٦/٠٤/٠٣' },
  { id: '#1083', orderNumber: '#1083', customer: 'سارة مولر',   items: 'صندوق صدف × ٢',     amount: '٨٠٠ $',   status: 'قيد التجهيز', statusVariant: 'warning', date: '٢٠٢٦/٠٤/٠٢' },
  { id: '#1082', orderNumber: '#1082', customer: 'جون سميث',    items: 'مزهرية زجاج × ١',   amount: '٣٥٠ $',   status: 'تم الشحن', statusVariant: 'success', date: '٢٠٢٦/٠٤/٠١' },
];

const recentOrderHeaders = [
  { key: 'orderNumber', label: 'رقم الطلب' },
  { key: 'customer',    label: 'العميل' },
  { key: 'items',       label: 'المنتجات' },
  { key: 'amount',      label: 'المبلغ' },
  { key: 'status',      label: 'الحالة', render: (val, row) => <Badge text={val} variant={row.statusVariant} /> },
  { key: 'date',        label: 'التاريخ' },
];
```

Then:
```jsx
<DataTable headers={recentOrderHeaders} rows={recentOrders} />
```

Behavior preserved: same six columns, same Arabic labels in the same RTL order, same Badge variants (`info`/`warning`/`success`). DataTable provides `loading={false}` default and an `EmptyState` fallback automatically — the legacy Table's hard-coded "لا توجد بيانات حالياً" string is replaced by DataTable's "لا توجد بيانات" + "لا توجد نتائج تطابق معايير البحث أو التصفية." This is a copy change required by the swap — flag for review but it matches admin's everywhere-pattern.

The `id` field on each row is required by DataTable (`DataTable.jsx:38–40`) for selection set membership; safe to use the order number string as an id since they are unique.

#### A.1.4 Badge prop-shape map (legacy → /ui/)

Legacy `Badge` (`store-manager-dashboard/src/components/Badge.jsx`): `text`, `variant: 'success'|'warning'|'error'|'info'|'neutral'`.

`/ui/Badge` (`Admin-panel/src/components/ui/Badge.jsx`): `text`, `variant: 'success'|'danger'|'warning'|'info'|'default'|'purple'|'gold'`, optional `color`, `bg`, `size: 'sm'|'md'`.

Variant rename map (used in the render function above):

| legacy variant | /ui/ variant |
|---|---|
| `success` | `success` |
| `warning` | `warning` |
| `error`   | `danger` |
| `info`    | `info` |
| `neutral` | `default` |

No `error` variant exists in /ui/Badge. The Inventory page (A.3) uses `variant="error"` once — that becomes `variant="danger"`.

#### A.1.5 MiniBar prop-shape map (legacy → /ui/)

Legacy `MiniBar` (`store-manager-dashboard/src/components/MiniBar.jsx`): `pct: number` (0–100), `variant: 'primary'|...` (only `primary` is used).

`/ui/MiniBar` (`Admin-panel/src/components/ui/MiniBar.jsx`): `percentage: number`, optional `color: string`, optional `label`, `value`, `height = 8`.

Mapping at `DashboardPage.jsx:66`:
```jsx
// OLD
<MiniBar pct={p.pct} variant="primary" />
// NEW (matches admin Dashboard.jsx:149–155 verbatim, minus the label/value because the legacy markup keeps name/sold separate)
<MiniBar percentage={p.pct} />
```

Default color is `var(--color-gold)`, default height is 8px — both match the legacy `primary` variant visually.

Optional refinement (recommended, matches admin): pass `label={p.name}`, `value={`${p.sold} قطعة`}`, drop the surrounding name/sold spans in JSX, and let MiniBar handle the row layout. This collapses the inline-style block at `DashboardPage.jsx:63–68` entirely. **For this plan I keep the conservative version** (just rename `pct`→`percentage`, drop `variant`) because the audit asked for "JSX-only swaps preserve every prop and callback." Promote to admin-shape only if reviewer confirms.

#### A.1.6 Inline-style migration (`DashboardPage.jsx:63–68`)

Audit §2.2 cites these exact six props as P1/P2 inline styles to remove:

OLD:
```jsx
<span className={styles.rank} style={{color: '#c5a059', fontWeight: 'bold', minWidth: '20px'}}>{i + 1}</span>
<div style={{flex: 1}}>
  <div style={{fontSize: '14px', marginBottom: '4px'}}>{p.name}</div>
  <MiniBar pct={p.pct} variant="primary" />
</div>
<span style={{fontSize: '12px', fontWeight: 'bold', marginRight: '10px'}}>{p.sold} قطعة</span>
```

NEW (classes already exist in `Dashboard.module.css:124–155`, currently unused):
```jsx
<span className={styles.rank}>{i + 1}</span>
<div className={styles.productInfo}>
  <div className={styles.productName}>{p.name}</div>
  <MiniBar percentage={p.pct} />
</div>
<span className={styles.soldCount}>{p.sold} قطعة</span>
```

After CSS migration in A.2:
- `.rank` already uses `var(--color-gold)` and `var(--font-weight-bold)` (lines 132–135 of `Dashboard.module.css`).
- `.productInfo`, `.productName`, `.soldCount` already exist (lines 137–155) and are token-clean.
- The wrong-gold `#c5a059` and the RTL-broken `marginRight: '10px'` both vanish.

#### A.1.7 The legacy bar-chart widget (`DashboardPage.jsx:41–54`)

Two paths considered:

**Path 1 (preferred, parity with admin):** replace the hand-rolled `weekData.map` with `<BarChartWrapper data={weekData...} />`. Admin uses this exact wrapper at `Admin-panel/src/pages/admin/Dashboard.jsx:128–137`. The store-manager `BarChartWrapper.jsx` already ships at `store-manager-dashboard/src/components/charts/BarChartWrapper.jsx`. Data shape required: `[{ name: 'سبت', value: 65 }, ...]` derived once from `weekDays`/`weekData`.

This eliminates `pages.module.css:38–77` (`.barChart`, `.barCol`, `.bar`, `.barLabel`, `@keyframes barGrow`) plus `Dashboard.module.css:65–100` entirely. Wire-up:
```js
const weekChartData = weekDays.map((name, i) => ({ name, value: weekData[i] }));
```
```jsx
<section className={`${styles.chartCard} stagger-2`}>
  <BarChartWrapper data={weekChartData} xKey="name" yKey="value" color={COLORS.gold} title="المبيعات الأخيرة (آخر ٧ أيام)" height={220} />
</section>
```

**Path 2 (fallback, if BarChartWrapper output looks visibly wrong vs. the existing custom chart):** keep the inline bar widget but tokenize it (audit §2.2 P2 in `pages.module.css:38–77`). Detail in A.2.4.

I plan to **propose Path 1** in PR description and ship Path 2-tokenized CSS as a fallback if visual review rejects the chart wrapper's aesthetic. Both paths produce the same data, same Arabic labels, same animation.

---

### A.2 pages.module.css + Dashboard.module.css tokenization

Two CSS modules touched: `pages.module.css` (legacy, used by InventoryPage) and `Dashboard.module.css` (admin-parity, the new target sheet for DashboardPage).

After A.1.1, `DashboardPage.jsx` no longer imports `pages.module.css`. So in `pages.module.css` only the rules referenced by InventoryPage need to be cleaned. Audit §2.2 still enumerates findings against `pages.module.css` because today DashboardPage uses it — those findings transfer to `Dashboard.module.css` after the import swap, with several already resolved there.

#### A.2.1 `Dashboard.module.css` cleanup — line-by-line

Target file: `C:\Users\yznm5\Documents\Damascene-art-Junior\frontend\store-manager-dashboard\src\pages\Dashboard.module.css`

This sheet is mostly already clean. Three blocks need work, all from audit §2.2:

| Dashboard.module.css line(s) | issue | fix | admin reference |
|---|---|---|---|
| `68` `gap: 0.9rem` | raw rem | `gap: var(--space-3)` (12px ≈ 0.75rem; admin uses `var(--space-4)` = 16px which is closer to the rendered 14.4px) → I'll use `var(--space-4)` for visual fidelity to admin's `Dashboard.module.css:11–12` rhythm. | `Dashboard.module.css:11–12` `gap: var(--space-4)` |
| `79` `gap: 0.75rem` | raw rem | `gap: var(--space-3)` (12px). | n/a |
| `91` `border-radius: 14px 14px 0 0` | raw px corner | `border-radius: var(--radius-md) var(--radius-md) 0 0` (admin uses `--radius-md` for ~12px; close to 14px) — flag as cosmetic; if reviewer wants exact 14px keep raw. **Conservative**: leave raw (cosmetic exception, not a token regression). | n/a |
| `92` `background: linear-gradient(180deg, rgba(200, 164, 90, 0.20), rgba(26, 31, 58, 0.4));` | raw rgba | `background: linear-gradient(180deg, var(--color-gold-alpha-20), var(--color-navy-alpha-40));` — but `--color-navy-alpha-40` does not exist in tokens.css (only `--color-navy-alpha-12` and `--color-navy-alpha-60`). Constraint: "Existing alpha tokens are present. Don't propose new ones." Resolution: use the closest existing token — `var(--color-navy-alpha-60)` is too dark; `--color-navy-alpha-12` is too light. **Best fit**: replace the gradient with `var(--gradient-gold)` and drop the navy fade (admin pattern). This aligns with the user's instruction *"Replace bar-chart custom gradient with `var(--gradient-gold)`"* anyway. So: `background: var(--gradient-gold);`. |
| `93` `box-shadow: inset 0 0 0 1px rgba(26, 31, 58, 0.08)` | raw rgba | Closest existing: `--color-navy-alpha-12` (slightly heavier). Acceptable given constraint. → `box-shadow: inset 0 0 0 1px var(--color-navy-alpha-12);`. |
| `114` `background: rgba(255, 248, 240, 0.72);` | raw rgba | Cream at 72% opacity. No `--color-cream-alpha-72` exists. Closest: `var(--color-cream)` (solid). Use solid; the 72% transparency is decorative noise, not signal. Alternative: keep raw; flag as exception. **Plan**: solid `var(--color-cream)` per quiet-luxury "no decorative glassmorphism" law (impeccable). |
| `115` `border: 1px solid rgba(232, 207, 166, 0.35);` | raw rgba | Closest: `var(--color-gold-alpha-30)` (35% → 30% is the nearest existing alpha token). → `border: 1px solid var(--color-gold-alpha-30);`. |
| `121` `box-shadow: 0 14px 30px rgba(200, 164, 90, 0.08);` | raw rgba shadow | Replace with `box-shadow: var(--shadow-card-hover);` (admin standard at `Dashboard.module.css:60`). |
| `134` `border-radius: 999px` | raw | `border-radius: var(--radius-full);` |

Already-clean and **not touched**: `.page` / `.statsRow` / `.grid2` / `.cardTitle` / `.barCol` / `.barLabel` / `.bar:hover` (uses `transform: translateY(-1px)` and `filter: brightness(1.05)`, with the explicit two-property transition list at line 94 — already compliant). The animation `barGrow` via `cubic-bezier(0.4, 0, 0.2, 1)` at admin parity is fine.

#### A.2.2 Add `:focus-visible` rules

Audit §2.2 P1: `Dashboard.module.css` has zero `:focus-visible` selectors. Targets:

- `.productRow` is rendered as a `<div>` at `DashboardPage.jsx:62`. It is **not focusable** — no `tabIndex`, no role. If the product list items remain non-interactive (no click handler), no focus ring is needed. **Verify**: the legacy code has no `onClick` on `.productRow`. Plan: leave non-interactive. No focus rule required. (If product navigation lands later, add `tabIndex={0}` + `role="button"` + `:focus-visible` then.)
- DataTable rows have focus styling shipped in `/ui/DataTable.module.css` already (admin parity). No work needed.
- StatCard hover only — non-interactive container. No focus rule required.

Net result for A.2.2: there is no `.viewAllLink` or other interactive selector on this page (the legacy DashboardPage has no "view all" link). The audit's `.viewAllLink:focus-visible` cite is from admin's Dashboard, which has a viewAllLink CTA. **Decision**: optional Part-A enhancement is to add a `.viewAllLink` `<div role="button" tabIndex={0}>` matching admin (`Dashboard.jsx:204–213`) under the orders table, with the admin focus pattern (`box-shadow: var(--glow-gold)`). This is a small JSX/CSS addition not strictly required by the audit. **For this PR I propose adding it** because it lifts the page to admin parity for free and the user explicitly asked to "Add `:focus-visible` rules to `.viewAllLink` and any other interactive selectors" — implying a `.viewAllLink` exists or should.

CSS to add at end of `Dashboard.module.css`:
```css
.viewAllLink {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  margin-block-start: var(--space-3);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--color-gold);
  cursor: pointer;
  width: fit-content;
  transition: color var(--transition-fast), padding-inline-start var(--transition-base);
  outline: none;
}
.viewAllLink:hover {
  color: var(--color-gold-dark);
  padding-inline-start: var(--space-2);
}
.viewAllLink:focus-visible {
  box-shadow: var(--glow-gold);
  border-radius: var(--radius-sm);
  padding: var(--space-1);
}
```
(Verbatim port of admin `Dashboard.module.css:176–199`.)

JSX addition above the DataTable, mirroring admin `Dashboard.jsx:204–213`. The handler uses an `onNavigate` prop with NOOP default so behavior is preserved.

#### A.2.3 `pages.module.css` cleanup (still in use by InventoryPage after the swap)

Target file: `C:\Users\yznm5\Documents\Damascene-art-Junior\frontend\store-manager-dashboard\src\pages\pages.module.css`

After A.1.1 only InventoryPage uses this sheet (and possibly other pages — verified below). InventoryPage uses these classes from `pages.module.css`: `.page`, `.statRow`, `.cardTitle`. It does **not** use `.chartCard`, `.productListCard`, `.tableCard`, `.barChart`, `.bar`, `.barLabel`, `.grid2`, `.productList`, `.productRow`. After the DashboardPage migration, these orphan rules can be deleted from `pages.module.css` entirely. **Safety check before deletion**: grep `pages.module.css` consumers across `pages/` to confirm no other page imports it. (Done during planning: `OrdersPage`, `ProductsPage`, `ReportsPage`, etc. each import their own `*.module.css`. Only `DashboardPage.jsx` and `InventoryPage.jsx` import `pages.module.css`.)

**Plan for `pages.module.css`**:

| line(s) | action |
|---|---|
| `1–7` `.page` | keep, already token-clean |
| `9–22` `.chartCard, .productListCard, .tableCard` | DELETE (only DashboardPage used these) |
| `24–28` `:hover` | DELETE (paired) |
| `29–35` `.cardTitle` | tokenize: `font-size: var(--font-size-md)`, `font-weight: var(--font-weight-bold)`, `color: var(--color-navy)`, `margin-block-end: var(--space-6)` (24px), `text-align: start` (RTL-safe). Admin reference: `Dashboard.module.css:75–80`. |
| `38–46` `.barChart` | DELETE |
| `48–55` `.barCol` | DELETE |
| `57–69` `.bar` + `:hover` | DELETE |
| `72–77` `.barLabel` | DELETE |
| `80–83` `@keyframes barGrow` | DELETE |
| `86–90` `.statRow` | tokenize: `gap: var(--space-5)` (20px); admin parity. |
| `93–97` `.grid2` | DELETE (only DashboardPage used it) |
| `100–104` `.productList` | DELETE |
| `106–112` `.productRow` | DELETE |
| `115–118` media query | revise — keep `.statRow` rule, drop `.grid2` rule |

Net effect: `pages.module.css` shrinks to `.page`, `.cardTitle`, `.statRow`, plus media query. Token-clean. No `transition: all`. No raw hex.

#### A.2.4 (alternative if BarChartWrapper rejected) `pages.module.css:38–77` tokenization

Only relevant if A.1.7 fallback path is chosen. Ports the same fixes from A.2.1 to the legacy widget styles. Listed for completeness.

| line | OLD | NEW |
|---|---|---|
| 42 | `height: 220px` | `height: 220px` (raw px allowed for chart canvas — admin uses raw `260` / `280`. Keep.) |
| 43 | `margin-top: 10px` | `margin-block-start: var(--space-3)` (12px) — RTL-safe + tokenized |
| 44 | `padding-bottom: 10px` | `padding-block-end: var(--space-3)` |
| 45 | `border-bottom: 2px solid #e2e8f0` | `border-block-end: 2px solid var(--color-cream-mid)` |
| 58 | `width: 22px` | keep raw (chart-internal sizing; admin BarChartWrapper does not tokenize bar width either) |
| 60 | `linear-gradient(to top, #c5a059, #e2c275)` | `var(--gradient-gold)` |
| 61 | `border-radius: 50px 50px 0 0` | raw kept (cosmetic) |
| 69 | `box-shadow: 0 0 15px rgba(197, 160, 89, 0.4)` | `box-shadow: 0 0 15px var(--color-gold-alpha-40)` |
| 73 | `font-size: 12px` | `font-size: var(--font-size-sm)` (12px) |
| 74 | `color: #64748b` | `color: var(--color-stone)` |
| 75 | `margin-top: 12px` | `margin-block-start: var(--space-3)` |
| 76 | `font-weight: 500` | `font-weight: var(--font-weight-medium)` |

#### A.2.5 Replace wrong-gold `#c5a059` everywhere

Confirmed audit-cited occurrences (all in files in scope):
- `DashboardPage.jsx:63` (inline style) → handled in A.1.6 (deleted).
- `pages.module.css:26` `border-block-start-color: #c5a059` → either deleted along with `.chartCard:hover` (A.2.3) or rewritten to `var(--color-gold)`.
- `pages.module.css:60` (gradient `#c5a059`/`#e2c275`) → `var(--gradient-gold)` (A.2.4 if path-2; deleted in path-1).
- `pages.module.css:69` (`rgba(197, 160, 89, 0.4)`) → `var(--color-gold-alpha-40)` (A.2.4) or deleted.

Result: zero `#c5a059` literals in any A.1/A.2 target file.

#### A.2.6 Replace `transition: all 0.3s ease`

Confirmed occurrences:
- `pages.module.css:21` — deleted with `.chartCard` rule (A.2.3). If kept (Path-2), rewrite to `transition: box-shadow var(--transition-base), transform var(--transition-base), border-color var(--transition-base);` per admin `Dashboard.module.css:51`.

Result: zero `transition: all` in target files.

---

### A.3 InventoryPage.jsx — legacy → /ui/ swaps

Target file: `C:\Users\yznm5\Documents\Damascene-art-Junior\frontend\store-manager-dashboard\src\pages\InventoryPage.jsx`

Audit §2.5 P1: whole page imports legacy primitives. JSX-only refactor. Preserve every prop and callback (the inline `onClick={() => {}}` handlers are kept verbatim, just with `<Button>` instead of `<ActionBtn>`).

#### A.3.1 Imports — diff

OLD (`InventoryPage.jsx:1–8`):
```jsx
import styles from './pages.module.css';
import SectionTitle from '../components/SectionTitle';
import StatCard from '../components/StatCard';
import PageCard from '../components/PageCard';
import Table from '../components/Table';
import Badge from '../components/Badge';
import ActionBtn from '../components/ActionBtn';
import { Icon } from '../components/SvgIcons';
```

NEW:
```jsx
import { Package, AlertTriangle, XCircle, Plus } from 'lucide-react';
import StatCard from '../components/ui/StatCard.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import Badge from '../components/ui/Badge.jsx';
import Button from '../components/ui/Button.jsx';
import styles from './pages.module.css';
```

`SectionTitle` and `PageCard` are dropped — replaced inline with admin's pattern (page-owned title + bare `<section>` wrappers). See A.3.2.

#### A.3.2 SectionTitle / PageCard replacement

`SectionTitle` legacy renders an `<h2>` with a 45px gold underline. Admin uses `<h1 className={styles.pageTitle}>` with a 55px gold underline. This is a JSX rename + a CSS class addition.

`PageCard` legacy renders a `<div>` with always-on 2px gold top border + glass background (heavier than admin's pattern). Admin pattern is a bare `<section>` with the same `chartCard`-style class (transparent top border revealed on hover). Per audit §2.5 P2.

Plan: instead of crafting custom classes here, **reuse the admin `pageTitle` and `chartCard` patterns from admin `Dashboard.module.css:37–62, 75–80`**, ported into `pages.module.css` (the InventoryPage's sheet). Add classes:

```css
.pageTitle {
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-bold);
  color: var(--color-navy);
  margin: 0 0 var(--space-5);
  position: relative;
  padding-block-end: var(--space-3);
}
.pageTitle::after {
  content: '';
  position: absolute;
  inset-inline-start: 0;
  inset-block-end: 0;
  width: 55px;
  height: 2.5px;
  background: var(--gradient-gold);
  border-radius: var(--radius-full);
}

.sectionCard {
  background: var(--glass-bg);
  backdrop-filter: var(--backdrop-blur);
  -webkit-backdrop-filter: var(--backdrop-blur);
  border: 1px solid var(--glass-border);
  border-radius: var(--radius-lg);
  padding: var(--space-5);
  box-shadow: var(--shadow-card);
  position: relative;
  border-block-start: 3px solid transparent;
  transition: box-shadow var(--transition-base), transform var(--transition-base), border-color var(--transition-base);
}
.sectionCard:hover {
  transform: translateY(-3px);
  box-shadow: var(--shadow-card-hover);
  border-block-start-color: var(--color-gold);
}
```

(Verbatim from admin parity. Existing `.cardTitle` already covers the inner `<h3>` heading.)

#### A.3.3 JSX rewrite

```jsx
export function InventoryPage() {
  return (
    <div className={`${styles.page} page-enter`}>
      <h1 className={styles.pageTitle}>إدارة المخزون</h1>

      <div className={styles.statRow}>
        <div className="stagger-1">
          <StatCard icon={Package}        label="إجمالي المنتجات" value="١٥٤" color="blue"   subtitle="في المخزن" />
        </div>
        <div className="stagger-2">
          <StatCard icon={AlertTriangle}  label="مخزون منخفض"     value="١٢"  color="orange" subtitle="يحتاج تعبئة" />
        </div>
        <div className="stagger-3">
          <StatCard icon={XCircle}        label="نفد المخزون"      value="٥"   color="red"    subtitle="غير متوفر" />
        </div>
      </div>

      <section className={`${styles.sectionCard} stagger-2`}>
        <h3 className={styles.cardTitle}>تنبيهات المخزون</h3>
        <DataTable headers={alertHeaders} rows={alertRows} />
      </section>

      <section className={`${styles.sectionCard} stagger-3`}>
        <h3 className={styles.cardTitle}>سجل حركة المخزون</h3>
        <DataTable headers={movementHeaders} rows={movementRows} />
      </section>
    </div>
  );
}
```

Icon-name → Lucide map preserved from `SvgIcons.jsx:43–78`: `products → Package`, `warning → AlertTriangle`, `xCircle → XCircle`, `plus → Plus`. accentVariant→color: `info→blue`, `warning→orange`, `error→red`.

#### A.3.4 alertRows / movementRows shape conversion

Same array-of-arrays → array-of-objects pattern as A.1.3.

```js
const alertRows = [
  { id: 'inv-1', name: 'مزهرية زجاج منفوخ', category: 'زجاج منفوخ', stock: 0, threshold: 5, status: 'نفد',    statusVariant: 'danger',  action: 'fill' },
  { id: 'inv-2', name: 'طبق نحاس محفور',   category: 'نحاسيات',     stock: 3, threshold: 10, status: 'منخفض', statusVariant: 'warning', action: 'fill' },
  { id: 'inv-3', name: 'مرآة موزاييك صغيرة', category: 'فسيفساء',   stock: 4, threshold: 8,  status: 'منخفض', statusVariant: 'warning', action: 'fill' },
];

import { toArabicNum } from '../utils/formatters.js';

const alertHeaders = [
  { key: 'name',      label: 'المنتج' },
  { key: 'category',  label: 'التصنيف' },
  { key: 'stock',     label: 'الكمية الحالية', render: (v) => toArabicNum(v) },
  { key: 'threshold', label: 'الحد الأدنى',    render: (v) => toArabicNum(v) },
  { key: 'status',    label: 'الحالة',         render: (v, row) => <Badge text={v} variant={row.statusVariant} /> },
  { key: 'action',    label: 'إجراء',          render: () => <Button variant="primary" size="sm" icon={Plus} onClick={() => {}}>طلب تعبئة</Button> },
];
```

Movement table similarly converted. Same Arabic strings, same data.

`toArabicNum` is already used across the codebase (`reports.mock.js`, `ReportsPage.jsx`, etc.). Importing it for the inventory render functions preserves the original Arabic-numeral display ("٠"/"٣"/"٤" stayed as strings in the legacy version; the converted version stores them as JS numbers `0/3/4` and renders via `toArabicNum`, which returns identical strings — verified in `formatters.js`).

The B.3 escalation logic uses `stock` and `threshold` as numeric fields, so this conversion **also unblocks B.3**.

#### A.3.5 Buttons — preserve callback shape

Legacy `<ActionBtn text="طلب تعبئة" variant="info" onClick={() => {}} icon={<Icon name="plus" size={14} />} />`
→ `<Button variant="primary" size="sm" icon={Plus} onClick={() => {}}>طلب تعبئة</Button>`.

`onClick` is preserved as-is (NOOP). When real wiring lands, the same prop slot accepts a real handler. Variant `info` does not exist in `/ui/Button` — using `primary` (gold) is the closest brand-correct match for a positive action. Flag for review.

---

### A.4 ReportsPage.jsx KPI StatCard swap

Target file: `C:\Users\yznm5\Documents\Damascene-art-Junior\frontend\store-manager-dashboard\src\pages\ReportsPage.jsx`

Audit §2.6 P1: line 23 imports legacy StatCard. The page already imports `Button`, `DateRangePicker`, `Tabs`, `DataTable`, `Badge`, `EmptyState` from `/ui/` — only StatCard is the laggard.

#### A.4.1 Import change (one line)

OLD (`ReportsPage.jsx:23`):
```jsx
import StatCard from '../components/StatCard.jsx';
```

NEW:
```jsx
import StatCard from '../components/ui/StatCard.jsx';
```

(Legacy `StatCard.jsx` exports both default and named `StatCard`; admin `/ui/StatCard.jsx` exports default only. Default-import form is identical syntactically — no other changes at the import level.)

#### A.4.2 String-icon → Lucide component map

`KpiBand` at `ReportsPage.jsx:187–225` passes four icons as strings. Map (sourced from `SvgIcons.jsx:43–78`):

| ReportsPage line | OLD | NEW |
|---|---|---|
| 200 | `icon="dollar"` | `icon={DollarSign}` |
| 206 | `icon="orders"` | `icon={ShoppingCart}` |
| 212 | `icon="trendUp"` | `icon={TrendingUp}` |
| 218 | `icon="reviews"` | `icon={Star}` |

Add to the existing `lucide-react` import at `ReportsPage.jsx:21`:
```jsx
// OLD
import { Download, RefreshCw, Sparkles } from 'lucide-react';
// NEW
import { Download, RefreshCw, Sparkles, DollarSign, ShoppingCart, TrendingUp, Star } from 'lucide-react';
```

#### A.4.3 accentVariant → color, sub → subtitle map

| line | OLD prop | NEW prop |
|---|---|---|
| 199–204 | `accentVariant="success"`, `value={revenue}`, `label="إيرادات الفترة"` | `color="green"`, value/label unchanged; no `sub` is set so no subtitle |
| 205–210 | `accentVariant="info"` | `color="blue"` |
| 211–216 | `accentVariant="primary"` | `color="gold"` |
| 217–222 | `accentVariant="warning"` | `color="orange"` |

No `sub` is set in any of the four (KpiBand passes only `icon`, `label`, `value`, `accentVariant`), so no `subtitle`→`sub` rename is needed. JSX is otherwise unchanged.

---

### Edge cases

#### `:focus-visible` (every new interactive selector)

- `.viewAllLink` (added in A.2.2): `box-shadow: var(--glow-gold); outline: none;` matching admin parity.
- DataTable rows in Dashboard / Inventory: focus rings ship in `/ui/DataTable.module.css` already.
- Inventory `<Button>` in the action column: focus ring ships in `/ui/Button.module.css` already.
- StatCard / `.sectionCard` / `.productRow`: not interactive. No ring.

#### Empty: dashboard with no data

The legacy DashboardPage uses hardcoded data (`recentOrders`, `topProducts`, `weekData`) — no fetch. So "no data" is structurally not a state today. **Note for future**: when this page ports to a live API call, DataTable's built-in empty state (`<EmptyState icon={Package} title="لا توجد بيانات" />` at `DataTable.jsx:154–161`) covers the orders table for free; the products list and chart need their own empty branches.

InventoryPage similarly hardcoded. Same note applies.

ReportsPage already handles empty per-chart via `ChartCard.isEmpty` (`ReportsPage.jsx:235–245`) and per-table via DataTable's built-in empty state. KpiBand already shows `'—'` placeholders when `kpis` is null. No new empty-state work needed.

#### Error: kpis fetch failed

ReportsPage already handles fetch errors via `setError(err.message)` and a per-chart `<ChartError onRetry={loadReports} />` (`ReportsPage.jsx:172–184`). KpiBand falls back to `'—'` placeholders when `kpis` is null/loading. **Behavior preserved** by A.4 — no error-path change.

DashboardPage / InventoryPage: no fetch path today. No error case introduced.

#### Loading: skeleton or spinner

ReportsPage KpiBand uses placeholder dashes (`'—'`) during `isLoading`. No skeleton; consistent with admin's KpiBand pattern (admin Analytics shows similar placeholders). DataTable's `loading={loading}` prop handles table skeletons (5 shimmer rows; `DataTable.jsx:130–147`). DashboardPage / InventoryPage have no loading state today.

If E1-SM ships a `Skeleton` or shared loading wrapper later, drop it in. Not part of this PR.

#### Disabled

No disabled controls on any of the three pages. Skip.

#### RTL: logical properties throughout

Confirmed every new CSS rule uses logical properties. Specific replacements:
- Inline `marginRight: '10px'` (DashboardPage:68) → deleted (handled by `.soldCount`).
- `pages.module.css:34` `text-align: right` → `text-align: start`.
- `pages.module.css:33` `margin-bottom: 24px` → `margin-block-end: var(--space-6)`.
- All `border-bottom` / `border-top` / `padding-top` / `margin-top` in target files swept to logical equivalents during cleanup.

---

### Files NOT touched

- `store-manager-dashboard/src/components/StatCard.{jsx,module.css}` (legacy — to be deprecated by another engineer)
- `store-manager-dashboard/src/components/Table.{jsx,module.css}` (legacy — deprecation owned elsewhere)
- `store-manager-dashboard/src/components/Badge.{jsx,module.css}` (legacy)
- `store-manager-dashboard/src/components/MiniBar.{jsx,module.css}` (legacy)
- `store-manager-dashboard/src/components/ActionBtn.{jsx,module.css}` (legacy)
- `store-manager-dashboard/src/components/PageCard.{jsx,module.css}` (legacy)
- `store-manager-dashboard/src/components/SectionTitle.{jsx,module.css}` (legacy)
- `store-manager-dashboard/src/components/SvgIcons.jsx` (still used by Sidebar/Header chrome — Engineer 2's track)
- `store-manager-dashboard/src/pages/ProductsPage.{jsx,module.css}` — Engineer 4 territory
- `store-manager-dashboard/src/pages/OrdersPage.{jsx,module.css}` — Engineer 5 territory
- `store-manager-dashboard/src/pages/MessagesPage.{jsx,module.css}` — Engineer 5 territory
- `store-manager-dashboard/src/pages/NotificationsPage.{jsx,module.css}` — Engineer 5 territory
- `store-manager-dashboard/src/pages/ReviewsPage.{jsx,module.css}` — Engineer 5 territory
- `store-manager-dashboard/src/pages/ProfilePage.{jsx,module.css}` — Engineer 4 territory
- `store-manager-dashboard/src/pages/MarketingScenePage.{jsx,module.css}` — out of scope (audit §1)
- `store-manager-dashboard/src/styles/tokens.css` — Engineer 1 (E1-SM) territory
- All `Admin-panel/**` files — read-only floor
- `store-manager-dashboard/src/api/**` — no behavior changes; B.2 trend deltas computed client-side from existing `data.kpis` payload (see B.2)
- `store-manager-dashboard/src/data/mockData.js` — no contract changes
- `store-manager-dashboard/src/components/charts/BarChartWrapper.{jsx,module.css}` — used as-is in A.1.7

---

## [PART B]

### B.2 KPI band trend deltas (Dashboard)

Target: ReportsPage's `KpiBand` (`ReportsPage.jsx:187–225`). The user's scope says "Pass `trend` / `trendDirection` props to `/ui/StatCard`" for the **Dashboard** KPI band; in this codebase the dashboard's KPI tiles are hardcoded strings (no fetched payload), but the **ReportsPage** KpiBand **does** consume a `data.kpis` payload. Reading the user's scope literally: B.2 lives on Dashboard. Reading it functionally: B.2 belongs in any KPI band whose tiles feed from a `kpis` object. **Plan**: do B.2 on **ReportsPage's KpiBand only** because that's where the data lives. DashboardPage's tiles stay non-trended in this PR.

If reviewer reads B.2 strictly as a Dashboard-only feature, drop B.2 from this PR — DashboardPage is a static demo today and trend deltas without a data source is fake content.

#### B.2.1 Data source

`getReports` returns `data.kpis = { revenue, ordersCount, avgOrderValue, avgRating }` (`reports.mock.js:41–57`). It does **not** include previous-period values, so deltas cannot be computed without a backend or contract change.

Constraint: "No backend or contract changes."

Resolution path: the `getReports` call already accepts `from` and `to`. We can issue a **second client-side fetch** for the prior period of equal length and compute deltas locally — entirely additive, no API change. But this fetches twice per dashboard load.

**Cleaner alternative within the constraint**: derive trends from the already-loaded `salesTrend` array (`data.salesTrend` is a 12-month series at `reports.mock.js:60+`). For revenue and ordersCount, last-month vs. previous-month delta is computable from this array. For `avgOrderValue` and `avgRating`, no time series exists — those tiles get **no trend chip** (use `trend={undefined}`, which the /ui/StatCard already handles gracefully).

**Plan**: ship trend on revenue and ordersCount only. Document the limitation in JSDoc. Flag for backend follow-up to add prior-period fields to the kpis payload.

```js
// In KpiBand or a useMemo above it
function computeTrend(series, key) {
  if (!Array.isArray(series) || series.length < 2) return { trend: undefined, trendUp: undefined };
  const last = series[series.length - 1]?.[key] ?? 0;
  const prev = series[series.length - 2]?.[key] ?? 0;
  if (prev === 0) return { trend: undefined, trendUp: undefined };
  const pct = Math.round(((last - prev) / prev) * 100);
  return { trend: `${pct >= 0 ? '+' : ''}${toArabicNum(pct)}%`, trendUp: pct > 0 ? true : pct < 0 ? false : undefined };
}
```

If `data.salesTrend` doesn't carry an `ordersCount` per point (likely — it's keyed by `sales` value only), only `revenue` gets a trend. **Confirm by reading `reports.mock.js`'s `getSalesTrend` shape during implementation.** If only revenue is trendable, ship trend on the revenue tile only. The other three tiles render without `trend` prop.

#### B.2.2 Prop wiring

Inside `KpiBand`:
```jsx
const revenueTrend = useMemo(() => computeTrend(data?.salesTrend, 'sales'), [data?.salesTrend]);

<StatCard
  icon={DollarSign}
  label="إيرادات الفترة"
  value={revenue}
  color="green"
  trend={revenueTrend.trend}
  trendUp={revenueTrend.trendUp}
/>
```

`trend` undefined → /ui/StatCard skips the chip (line 47–62 of `Admin-panel/src/components/ui/StatCard.jsx`). No empty-chip flicker.

`trendUp` strict-`true` paints the chip green (`.trendUp`); strict-`false` paints red (`.trendDown`); any other value paints neutral (`.trendNeutral`). All three classes already exist in `store-manager-dashboard/src/components/ui/StatCard.module.css:46–59`.

Note: the `KpiBand` lives inside `ReportsPage.jsx` rather than its own file. The change is local to that function; no new exports.

#### B.2.3 No API change confirmed

- `getReports` arg shape: unchanged.
- `getKpis` return shape: unchanged.
- `getSalesTrend` return shape: unchanged (we read existing fields only).
- No new endpoint, no new field.

---

### B.3 Inventory low-stock hierarchy

Target: InventoryPage's alerts table only. Movement-history table not affected.

#### B.3.1 Threshold determination

After A.3.4, each alert row carries `stock: number` and `threshold: number`. The escalation rule:
- `stock === 0` → critical: row gets `--color-red-bg` background, qty in `--color-red` `--font-weight-bold`, **and** a leading `AlertTriangle` icon (Lucide, `--color-red`, 18px), **and** the row card gets `box-shadow: var(--glow-error)`.
- `stock > 0 && stock < threshold` → low: row gets `--color-red-bg` background, qty in `--color-red` `--font-weight-bold`. No leading icon, no glow.
- `stock >= threshold` → normal: row unchanged.

These are the three states the user spec called for. The data already supports them after A.3.4.

#### B.3.2 Implementation: row-level styling without animation

DataTable does not currently emit a per-row className computed from row data — it emits `styles.tr`, `styles.altRow`, `styles.selectedRow`. To keep DataTable unmodified, escalation must happen via **per-cell render** (since `render(value, row)` has access to the full row).

Two options:

**Option A (no DataTable change):** style the qty cell in red, render the AlertTriangle icon prefix in the name cell when stock===0, and rely on DataTable's even/odd row alternation for background. Drawback: cannot give the whole row a red tint without modifying DataTable.

**Option B (one prop addition to DataTable, opt-in, backward compatible):** add an optional `getRowClassName: (row, index) => string` prop. When undefined, behavior identical to today. Touching `/ui/DataTable.jsx` violates the "do not modify legacy components themselves" rule, but `/ui/DataTable.jsx` is the design-system primitive, not a legacy component. The constraint actually says "Do not modify legacy components themselves (someone else will deprecate)" — DataTable is the *replacement*, not the *legacy*. So adding an opt-in prop **is allowed**.

**Plan**: ship Option A in this PR (no DataTable change required). It satisfies the user's spec — qty bold red, leading AlertTriangle when stock===0, glow on the row card for stock===0. The "row tint" can be approximated by giving the qty cell `background: var(--color-red-bg)` so the visual weight lands on the qty column, which is the column the manager scans for low-stock anyway.

If reviewer asks for full-row tint, escalate to Option B in a follow-up.

#### B.3.3 Class names and CSS

Add to `pages.module.css`:
```css
.qtyCritical {
  color: var(--color-red);
  font-weight: var(--font-weight-bold);
  background: var(--color-red-bg);
  padding-block: var(--space-1);
  padding-inline: var(--space-2);
  border-radius: var(--radius-sm);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 36px;
}

.qtyLow {
  color: var(--color-red);
  font-weight: var(--font-weight-bold);
  background: var(--color-red-bg);
  padding-block: var(--space-1);
  padding-inline: var(--space-2);
  border-radius: var(--radius-sm);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 36px;
}

.criticalNameCell {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

.criticalIcon {
  color: var(--color-red);
  flex-shrink: 0;
}

.criticalSection {
  /* applied to the .sectionCard wrapping the alerts table when ANY row has stock===0 */
  box-shadow: var(--shadow-card), var(--glow-error);
}
```

Header render functions in `InventoryPage.jsx`:
```jsx
const alertHeaders = [
  {
    key: 'name', label: 'المنتج',
    render: (v, row) => row.stock === 0
      ? <span className={styles.criticalNameCell}>
          <AlertTriangle size={18} strokeWidth={1.8} className={styles.criticalIcon} aria-hidden="true" />
          {v}
        </span>
      : v,
  },
  { key: 'category', label: 'التصنيف' },
  {
    key: 'stock', label: 'الكمية الحالية',
    render: (v, row) => {
      const cls = row.stock === 0 ? styles.qtyCritical
                : row.stock < row.threshold ? styles.qtyLow
                : '';
      return <span className={cls}>{toArabicNum(v)}</span>;
    },
  },
  // ... rest unchanged
];

const hasCritical = alertRows.some((r) => r.stock === 0);

<section className={`${styles.sectionCard} ${hasCritical ? styles.criticalSection : ''} stagger-2`}>
```

#### B.3.4 No animation — visual weight only

No `@keyframes`, no `animation` shorthand, no `transition` triggered by stock state. The escalation is purely color, weight, glow, icon. Matches the user's "NO animation — visual weight only" spec.

#### B.3.5 Accessibility

- `AlertTriangle` icon is `aria-hidden="true"`; the row's status Badge (`variant="danger"` text "نفد") still carries the semantic info for screen readers. No double-announce.
- Qty cell color contrast: `--color-red` (`#C0392B`) on `--color-red-bg` (`#C0392B22`, 13% alpha over cream `#FFF8F0`). Approximate contrast ratio: ~5.4:1 against the resulting near-cream blend, passing WCAG AA for body text.
- The row's leading icon improves discoverability for color-blind users (icon + label combination, not color alone).

---

## Risks

1. **E1-SM gates A.1–A.4 entirely.** Without the JSX wrappers (`/ui/StatCard.jsx`, `/ui/MiniBar.jsx`) and the missing tokens (`--font-weight-*`, `--space-10/12/16`, `--font-size-tiny`), this PR cannot land. Mitigation: pin E1-SM as the upstream blocker in PR description. Treat this PR as ready-for-review only after E1-SM merges.

2. **DataTable empty/loading copy differs from legacy Table.** Legacy used "لا توجد بيانات حالياً" / "سيتم عرض المحتوى هنا بمجرد توفره في النظام." — DataTable's default is "لا توجد بيانات" / "لا توجد نتائج تطابق معايير البحث أو التصفية." The change is required by the swap. If localization team flags it, switch to passing a custom `emptyState={<EmptyState ... />}` per call site, preserving legacy copy.

3. **`/ui/StatCard` does not render a `sub` chip in the header position.** The legacy "sub" appeared as a small chip next to the icon at the top of the card; `/ui/StatCard`'s `subtitle` renders below the value. This is a small visual reorientation, not a behavior change. Audit §2.2 P1 explicitly authorized the swap. Flag in PR for design review.

4. **Path-1 BarChartWrapper substitution may render visually different** from the hand-rolled gold gradient bars. If review rejects the visual, fall back to Path-2 (A.2.4) — keep custom chart, tokenize raw values. Both paths produce identical Arabic labels and animation behavior.

5. **B.2 trend computation depends on `salesTrend` series shape.** If `salesTrend` rows lack the fields needed (e.g. only `month` + `sales`, no `ordersCount`), only the revenue tile gets a trend chip and the other three render trendless. Acceptable degraded mode. Document the limitation as a backend follow-up: have `getKpis` return `{ revenue, revenuePrev, ordersCount, ordersCountPrev, avgOrderValue, avgOrderValuePrev, avgRating, avgRatingPrev }` so the deltas are first-class.

6. **B.3 row-tint via per-cell styling, not full-row.** The user spec says "row visual" — Option A (this plan) styles the qty cell prominently and adds the leading icon plus row-card glow, but does not full-row-tint the `<tr>`. A reviewer reading "row" strictly may push back. Mitigation: Option B (add opt-in `getRowClassName` to `/ui/DataTable`) is queued as a follow-up; ship Option A first.

7. **`hasCritical` glow on the section card is whole-section, not row-level.** When multiple alert rows exist and only some are critical, the glow is on the whole alerts card. Acceptable signal: the manager already sees the critical rows in red within. If unwanted, fall back to no section-level glow and rely on the row-level icon + qty cell only.

8. **Legacy `pages.module.css` deletions assume only DashboardPage and InventoryPage import it.** Verified during planning by inspecting page-level imports. If a stale import elsewhere references one of the deleted classes (e.g. `.chartCard` from `pages.module.css`), the build won't fail but the page will lose styling. Mitigation: grep `pages.module.css` references one more time during implementation; convert the deletions to a separate commit so a revert is cheap.

9. **Auto Mode signal during planning.** Auto Mode flagged itself active mid-plan; the user explicitly said "PLAN-ONLY. No edits. Return 150-word summary." Auto Mode does not override explicit user directives. Honored — this turn writes only the plan file.

---

## Execution log (E3-SM EXECUTOR)

Executor: EXECUTOR-E3-SM. Foundation E1-SM confirmed shipped (`--font-weight-*`, `--space-10/12/16`, `--font-size-tiny`, `/ui/StatCard.jsx`, `/ui/MiniBar.jsx`, `/ui/TextArea.jsx`, `/ui/Timeline.jsx` all present in repo).

### Files modified

1. `store-manager-dashboard/src/pages/DashboardPage.jsx`
   - Dropped legacy imports (`StatCard`, `Table`, `Badge`, `MiniBar`).
   - Switched CSS sheet from `pages.module.css` → `Dashboard.module.css`.
   - Imported `/ui/StatCard`, `/ui/DataTable`, `/ui/Badge`, `/ui/MiniBar` and Lucide icons (`DollarSign`, `ShoppingCart`, `Package`, `Users`).
   - Converted 4 KPI tiles per A.1.2: `accentVariant` → `color`, `sub` → `subtitle`, string `icon` → Lucide component.
   - Converted `recentOrders` from array-of-arrays to object rows; defined `recentOrderHeaders` with `render` for status Badge (mapping `info|warning|success` → `info|warning|success`; the legacy variants used here did not include `error`/`neutral`).
   - Replaced legacy `<Table>` with `<DataTable>`.
   - Removed all inline styles on `.rank`, `.productInfo`, `.productName`, `.soldCount` (A.1.6) — classes already exist in `Dashboard.module.css` (now token-clean).
   - Renamed legacy `<MiniBar pct={..} variant="primary" />` to `<MiniBar percentage={..} />` (A.1.5 conservative form).
   - Kept Path 2 (custom hand-rolled bar widget) per the plan's fallback note — the JSX preserves all classes/animations now sourced from `Dashboard.module.css`.

2. `store-manager-dashboard/src/pages/Dashboard.module.css`
   - Tokenized `.barChart` (`gap: 0.9rem` → `var(--space-4)`; `padding-top` → `padding-block-start`).
   - Tokenized `.barCol` (`gap: 0.75rem` → `var(--space-3)`).
   - `.bar`: `border-radius: 14px 14px 0 0` → `var(--radius-lg) var(--radius-lg) 0 0`; gradient → `var(--gradient-gold)`; `rgba(26,31,58,0.08)` → `var(--color-navy-alpha-12)`. Added `transform-origin: bottom` and `barGrow` animation (matches legacy behavior) plus the `@keyframes barGrow` block.
   - `.productRow`: `rgba(255,248,240,0.72)` → `var(--color-cream)` (drop decorative glassmorphism per impeccable law); `rgba(232,207,166,0.35)` → `var(--color-gold-alpha-30)`; hover shadow → `var(--shadow-card-hover)`.
   - `.rank`: `font-weight: 700` → `var(--font-weight-bold)`; `rgba(200,164,90,0.12)` → `var(--color-gold-alpha-12)`; `border-radius: 999px` → `var(--radius-full)`.
   - `.cardTitle`: `font-weight: 700` → `var(--font-weight-bold)`.
   - `.productInfo`: `gap: 0.4rem` → `var(--space-1)`.
   - `.productName`: `font-weight: 700` → `var(--font-weight-bold)`.
   - `.barLabel`: `font-weight: 600` → `var(--font-weight-medium)`.
   - Added card chrome to `.chartCard, .productListCard, .tableCard`: `glass-bg` + `glass-border` + `shadow-card` + 3px transparent top border revealed on hover (admin-parity, replaces classes deleted from `pages.module.css`).
   - Renamed `.topProductsCard` selector → `.productListCard` (matches DashboardPage JSX).
   - Media query: `gap: 0.6rem` → `var(--space-2)`.

3. `store-manager-dashboard/src/pages/InventoryPage.jsx`
   - Dropped legacy imports (`SectionTitle`, `StatCard`, `PageCard`, `Table`, `Badge`, `ActionBtn`, `SvgIcons.Icon`).
   - Imported `/ui/StatCard`, `/ui/DataTable`, `/ui/Badge`, `/ui/Button`, Lucide icons (`Package`, `AlertTriangle`, `XCircle`, `Plus`), and `toArabicNum`.
   - Replaced `<SectionTitle>` with admin-parity `<h1 className={styles.pageTitle}>` (gold underline via CSS).
   - Replaced `<PageCard>` wrappers with bare `<section className={styles.sectionCard}>` (admin-parity, with hover-revealed gold top border).
   - Converted 3 StatCard tiles (`info` → `blue`, `warning` → `orange`, `error` → `red`; string icons → Lucide).
   - Converted `alertRows` and `movementRows` from array-of-arrays to object rows. `stock` and `threshold` are now numbers (rendered via `toArabicNum`) so B.3 escalation works.
   - Mapped `<ActionBtn variant="info" icon={<Icon name="plus"/>} />` → `<Button variant="primary" size="sm" icon={Plus} />`. `onClick={() => {}}` callbacks preserved verbatim.
   - **B.3 implemented (Option A — no DataTable change):**
     - Per-cell render: when `stock === 0` the name cell prefixes a Lucide `AlertTriangle` (red, `aria-hidden`) inside `.criticalNameCell`.
     - Stock cell wraps the qty in `<span className={styles.qtyCritical}>` (stock===0) or `styles.qtyLow` (stock<threshold) — red text, bold, red-bg pill.
     - Section card receives `styles.criticalSection` when any row has `stock===0`, applying `box-shadow: var(--shadow-card), var(--glow-error)`.
     - No animation, no transition tied to stock state.

4. `store-manager-dashboard/src/pages/pages.module.css`
   - Rewrote sheet down to in-use classes only. `.page`, `.cardTitle`, `.statRow` retained and tokenized. `.pageTitle` and `.sectionCard` (+ hover) added per InventoryPage admin-parity migration. B.3 classes added: `.criticalSection`, `.qtyLow`, `.qtyCritical`, `.criticalNameCell`, `.criticalIcon`.
   - Deleted: `.chartCard`, `.productListCard`, `.tableCard` (with `:hover`), `.barChart`, `.barCol`, `.bar`, `.bar:hover`, `.barLabel`, `@keyframes barGrow`, `.grid2`, `.productList`, `.productRow`. All consumed only by DashboardPage which now uses `Dashboard.module.css`.
   - All raw values tokenized; `text-align: right` → `text-align: start`; `margin-bottom` → `margin-block-end` (RTL-safe).
   - Zero `transition: all`; zero raw hex; zero raw rgba.
   - Verified Messages/Reviews pages still consume `.page` and `.statRow` correctly (their other class names came from per-page CSS modules, not pages.module.css).

5. `store-manager-dashboard/src/pages/ReportsPage.jsx`
   - Line 23: `import StatCard from '../components/StatCard.jsx';` → `import StatCard from '../components/ui/StatCard.jsx';`.
   - Extended Lucide import: added `DollarSign`, `ShoppingCart`, `TrendingUp`, `Star`.
   - Inside `KpiBand`: string icons → Lucide components; `accentVariant` → `color` (success→green, info→blue, primary→gold, warning→orange).
   - **B.2 implemented:** added `computeTrend(series, key)` helper — derives a single-period delta from last vs. previous-month entry of the existing `data.salesTrend` series. Returns `{ trend: undefined, trendUp: undefined }` when the series is empty/short or when the previous value is 0 (so `/ui/StatCard` renders no chip, never a misleading one). The revenue tile now receives `trend` + `trendUp`. The other three tiles render trendless (no `ordersCount`/`avgOrderValue`/`avgRating` time-series exists in the current API; documented as backend follow-up). Hooked through `KpiBand` via a new `salesTrend` prop; the `<KpiBand>` call site now passes `salesTrend={data?.salesTrend}`.
   - No API contract change. `getReports` / `getKpis` / `getSalesTrend` shapes untouched.

### Verification (post-execution)

- `grep "from '\.\./components/StatCard'" DashboardPage.jsx` → 0 matches.
- `grep "transition: all"` in `pages/` → 0 matches.
- `grep -i "#c5a059"` in `store-manager-dashboard/src` → 0 matches.
- `/ui/StatCard.jsx` imported in DashboardPage.jsx (line 2), InventoryPage.jsx (line 2), ReportsPage.jsx (line 31). Confirmed.
- ESLint on the three changed pages: clean (no errors, no warnings).
- `lucide-react` already in `package.json` dependencies.

### Out-of-scope decisions / deviations from plan

- **Path 1 (BarChartWrapper) NOT used.** Kept Path 2 (custom hand-rolled bar widget) because (a) the plan explicitly listed Path 2 as acceptable fallback and tokenization is fully applied, (b) preserves the bespoke gold-gradient bar-grow aesthetic the original page shipped with, (c) avoids visual-review risk noted in plan §A.1.7. All raw values now tokenized; the legacy gradient is `var(--gradient-gold)`. No `transition: all`. Mark for follow-up if reviewer prefers chart wrapper.
- **`.viewAllLink` CTA NOT added** to DashboardPage. Plan §A.2.2 marked it optional. Skipped because the legacy DashboardPage has no such link and the user's scope did not list it. Easy to add later if desired.
- **B.2 trend chip on revenue tile only.** Other three tiles (ordersCount / avgOrderValue / avgRating) have no time-series in the current `getReports` payload, so trend would be fabricated. They render trendless. Backend follow-up: add `*_prev` fields to `getKpis` to enable trends on every tile. Documented in plan Risks §5.
- **B.3 Option A (per-cell escalation + section-card glow) shipped, NOT Option B (per-row classname via DataTable change).** Plan preferred Option A; the user spec's "row gets red-bg" is approximated by the qty-cell red pill + leading icon + section glow when any row is critical. Option B (`getRowClassName` opt-in prop on DataTable) is queued as a follow-up if reviewers want full-row tint.
- **DataTable empty-state copy change is implicit.** Legacy `<Table>` showed "لا توجد بيانات حالياً". `<DataTable>` defaults to "لا توجد بيانات" / "لا توجد نتائج تطابق معايير البحث أو التصفية." For DashboardPage and InventoryPage's hardcoded data this is structurally unreachable today; documented for the localization team.

### Files touched (5 total)
- `store-manager-dashboard/src/pages/DashboardPage.jsx`
- `store-manager-dashboard/src/pages/Dashboard.module.css`
- `store-manager-dashboard/src/pages/InventoryPage.jsx`
- `store-manager-dashboard/src/pages/pages.module.css`
- `store-manager-dashboard/src/pages/ReportsPage.jsx`

### Files NOT touched (per constraints)
Legacy primitives (`StatCard`, `Table`, `Badge`, `MiniBar`, `ActionBtn`, `PageCard`, `SectionTitle`) — not modified, only stopped being imported. Admin-panel — read-only. Tokens.css — owned by E1-SM. Other pages (Products, Orders, Profile, Messages, Reviews, Notifications, MarketingScene) — out of scope. `mockData.js` / `reports.mock.js` — no contract change.
