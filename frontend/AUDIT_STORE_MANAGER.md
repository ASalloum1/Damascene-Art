# Store Manager Dashboard — Audit Report

Auditor: AUDITOR-A (read-only). Comparison floor: `Admin-panel/`. Target: `store-manager-dashboard/`. Quiet-luxury brand. Tokens already aligned across apps.

## 0. Skills consulted

- **impeccable** (`frontend/.agents/skills/impeccable/SKILL.md`): absorbed shared design laws — token-first colors, vary-spacing rhythm, no side-stripe borders, no gradient text, motion under ease-out exponential, ban on cards-as-default. Setup gates (PRODUCT.md / DESIGN.md / shape brief) are not loaded for this audit; this is a read-only audit so the mutation gate is closed by design.
- **frontend-design** (`frontend/.agents/skills/frontend-design/SKILL.md`): absorbed the bias toward distinctive typography hierarchy, restrained-vs-committed color strategy, motion as orchestrated micro-interactions on hover/focus, and the requirement that every element earn its place.
- **vercel-react-best-practices** (`frontend/.agents/skills/vercel-react-best-practices/SKILL.md`): noted but only marginally relevant (parity is mostly CSS).
- Project-level PRODUCT.md / DESIGN.md not located in this repo. Falling back to **Admin-panel/ as the source of truth** per the orchestrator's instruction; this is consistent with the "shape" gate being represented by the existing admin shipped surface area.

Key concrete rules absorbed and applied below:
- No raw px in spaces where `--space-*` tokens exist.
- No raw hex where `--color-*` tokens exist.
- No `border-left` / `border-right` / `padding-left` / `top: 0; right: 0;` pairs on absolutely-positioned RTL chrome — must use logical properties (`border-inline-start`, `padding-inline-start`, `inset-inline-end`).
- Side-stripe `border-left/right > 1px` as a colored accent is banned. Admin uses `border-block-start: 3px solid transparent` revealed on hover, which is the brand-correct alternative.
- Every interactive element needs a focus-visible ring (`box-shadow: var(--glow-gold)` or `outline` with offset).
- Hover micro-interaction standard: `transform: translateY(-3px)` (cards) or `-1px` (buttons), `box-shadow: var(--shadow-card-hover)` or `--glow-gold`, transitions 150–250ms ease.
- No animations > 250ms on interactive feedback. No new tokens, fonts, or colors.

## 1. Surface area mapped

### Page correspondence

| store-manager page | Admin-panel analog | Same shape? |
|---|---|---|
| `pages/DashboardPage.jsx` + `pages.module.css` + `Dashboard.module.css` | `pages/admin/Dashboard.jsx` + `Dashboard.module.css` | Same intent, store-manager uses legacy `/components/` (StatCard/Table/MiniBar/Badge), admin uses `/components/ui/` |
| `pages/ProductsPage.jsx` + `ProductsPage.module.css` | `pages/admin/ProductsManagement.jsx` + `ProductsManagement.module.css` | Yes — CSS effectively cloned |
| `pages/OrdersPage.jsx` + `OrdersPage.module.css` | `pages/admin/OrdersManagement.jsx` + `OrdersManagement.module.css` | Yes |
| `pages/InventoryPage.jsx` (no admin analog) | n/a (admin has no inventory) | New — uses legacy `/components/` |
| `pages/ReportsPage.jsx` + `ReportsPage.module.css` | `pages/admin/Analytics.jsx` + `Analytics.module.css` | Yes — CSS cleanly tokenized, parity good |
| `pages/MessagesPage.jsx` + `MessagesPage.module.css` | `pages/admin/Messages.jsx` + `Messages.module.css` | **Major shape regression** — admin is a 2-pane email client, store-manager is a single list inside a `PageCard` |
| `pages/NotificationsPage.jsx` + `NotificationsPage.module.css` | `pages/admin/Notifications.jsx` + `Notifications.module.css` | Yes — CSS partial port, hover quality reduced |
| `pages/ReviewsPage.jsx` + `ReviewsPage.module.css` | `pages/admin/ReviewsManagement.jsx` + `ReviewsManagement.module.css` | No — store-manager uses legacy `/components/` for the list cards |
| `pages/ProfilePage.jsx` + `ProfilePage.module.css` | `pages/admin/AdminProfile.jsx` + `AdminProfile.module.css` | **Total token regression** — ProfilePage is fully hardcoded hex/px, no tokens |
| `pages/MarketingScenePage.jsx` + `MarketingScenePage.module.css` | `pages/MarketingScenePage.jsx` (top-level, shared) | File is byte-identical with admin's; same off-floor styling. Out of scope for store-manager-only fixes |

### Component correspondence

| store-manager component | Admin-panel analog | Status |
|---|---|---|
| `components/ui/Button.module.css` | `components/ui/Button.module.css` | Byte-identical |
| `components/ui/Badge.module.css` | `components/ui/Badge.module.css` | Byte-identical |
| `components/ui/InputField.module.css` | `components/ui/InputField.module.css` | Byte-identical |
| `components/ui/DataTable.module.css` | `components/ui/DataTable.module.css` | Byte-identical |
| `components/ui/FilterBar.module.css` | `components/ui/FilterBar.module.css` | Byte-identical |
| `components/ui/EmptyState.module.css` | `components/ui/EmptyState.module.css` | Byte-identical |
| `components/ui/Modal.module.css` | `components/ui/Modal.module.css` | Byte-identical |
| `components/ui/SearchInput.module.css` | `components/ui/SearchInput.module.css` | Byte-identical |
| `components/ui/SelectField.module.css` | `components/ui/SelectField.module.css` | Byte-identical |
| `components/ui/Tabs.module.css` | `components/ui/Tabs.module.css` | Byte-identical |
| `components/ui/Toast.module.css` | `components/ui/Toast.module.css` | Byte-identical |
| `components/ui/ConfirmModal.module.css` | `components/ui/ConfirmModal.module.css` | Byte-identical |
| `components/ui/ActionMenu.module.css` | `components/ui/ActionMenu.module.css` | Byte-identical |
| `components/ui/DateRangePicker.module.css` | `components/ui/DateRangePicker.module.css` | Byte-identical |
| `components/ui/StatCard.module.css` | `components/ui/StatCard.module.css` | Byte-identical (CSS) — **but JSX wrapper missing** |
| `components/ui/MiniBar.module.css` | `components/ui/MiniBar.module.css` | Byte-identical (CSS) — **JSX wrapper missing** |
| `components/ui/TextArea.module.css` | `components/ui/TextArea.module.css` | Byte-identical (CSS) — **JSX wrapper missing** |
| `components/ui/Timeline.module.css` | `components/ui/Timeline.module.css` | Byte-identical (CSS) — **JSX wrapper missing** |
| `components/Sidebar.{jsx,module.css}` | `components/layout/Sidebar.{jsx,module.css}` | Same shape, store-manager uses `border-left` (RTL bug), no badge support |
| `components/Header.{jsx,module.css}` | `components/layout/TopBar.{jsx,module.css}` | Different shape; store-manager has page-title in header (admin's title is on the page) |
| `components/StatCard.{jsx,module.css}` | (legacy, no admin analog — admin uses `/ui/StatCard`) | Legacy. Heavy gold border-block-start always visible, Icon-by-name API |
| `components/Table.{jsx,module.css}` | (legacy, no admin analog — admin uses `/ui/DataTable`) | Legacy. Striped rows + `border-inline-start` hover accent — would benefit from being replaced by `/ui/DataTable` everywhere |
| `components/Badge.{jsx,module.css}` | (legacy) | Legacy variant. `currentColor` border, slightly different aesthetic. Coexists with `/ui/Badge` |
| `components/Button.{jsx,module.css}` | (legacy) | Legacy. Uses `--shadow-sm`, `padding-block: 7px` raw, no `:focus-visible` |
| `components/MiniBar.{jsx,module.css}` | (legacy) | Legacy. Hardcoded `100px` width, `7px` height |
| `components/PageCard.{jsx,module.css}` | (no analog — admin has no PageCard) | Legacy wrapper. Always-visible 2px gold top border (admin's pattern is transparent + reveal-on-hover) |
| `components/SectionTitle.{jsx,module.css}` | (no analog) | OK shape but inconsistent: gold underline 45px vs admin's 55px |
| `components/ActionBtn.{jsx,module.css}` | (legacy duplicate of `/ui/Button`) | Legacy. No focus-visible. Pads `7px 16px` raw |
| `components/SvgIcons.jsx` | (admin uses Lucide directly) | Custom icon set; mixes with Lucide elsewhere — visual inconsistency risk |

## 2. Findings (Part A — parity gaps)

Severity legend: P1 = broken / missing. P2 = inconsistent. P3 = polish nit.

### 2.1 Tokens / global

| file:line | category | admin ref | severity | suggested fix |
|---|---|---|---|---|
| `store-manager-dashboard/src/styles/tokens.css:78–86` | Token usage | `Admin-panel/src/styles/tokens.css:47–59` | **P1** | tokens.css is missing `--font-weight-normal/medium/bold/black`, `--font-size-tiny`, `--space-10/12/16`. 14 UI CSS modules already reference these (e.g. `components/ui/Button.module.css:8` uses `var(--font-weight-medium)`). Add the missing entries with the same values as the admin file. |
| `store-manager-dashboard/src/components/products/ProductImagesManager.module.css:8–11` | Token usage | `Admin-panel/src/components/products/ProductImagesManager.module.css:40,47,161,182` | P2 | Port-note explicitly inlines `font-weight: 700/500` and `40px` because tokens are missing. After the previous fix, replace literal `font-weight: 700` with `var(--font-weight-bold)` etc. |

### 2.2 Page: DashboardPage

| file:line | category | admin ref | severity | suggested fix |
|---|---|---|---|---|
| `store-manager-dashboard/src/pages/DashboardPage.jsx:63` | Token usage / hover | `Admin-panel/src/pages/admin/Dashboard.jsx:13` (uses `/ui/MiniBar`) | **P1** | Inline style `style={{color: '#c5a059', fontWeight: 'bold', minWidth: '20px'}}` uses a wrong gold (`#c5a059`, not `#C8A45A`) and bypasses tokens. Replace with `var(--color-gold)` and `var(--font-weight-bold)`; move to `.rank` class. |
| `store-manager-dashboard/src/pages/DashboardPage.jsx:64–68` | Token usage | n/a | P2 | Inline `style={{flex: 1}}`, `style={{fontSize: '14px', marginBottom: '4px'}}`, `style={{fontSize: '12px', fontWeight: 'bold', marginRight: '10px'}}` — RTL-broken (`marginRight`) and untokenized. Move to module-CSS `.productInfo`, `.productName`, `.soldCount` classes (already exist, lines 137–155 — they're just unused). |
| `store-manager-dashboard/src/pages/DashboardPage.jsx:23–84` | Component parity | `Admin-panel/src/pages/admin/Dashboard.jsx:10–13` | P1 | Imports legacy `StatCard`, `Table`, `Badge`, `MiniBar` from `../components/`, not `/components/ui/`. Admin uses the design-system versions. The `/ui/` CSS already exists in store-manager — only the JSX wrappers are missing. Either add the JSX wrappers from admin or rewrite this page to use `/ui/StatCard` (Lucide icon API) and `/ui/DataTable`. |
| `store-manager-dashboard/src/pages/pages.module.css:18` | Spacing rhythm | `Admin-panel/src/pages/admin/Dashboard.module.css:47` (`padding: var(--space-5)`) | P2 | `padding: 24px` raw → `padding: var(--space-6)`. |
| `store-manager-dashboard/src/pages/pages.module.css:21` | Transitions | `Admin-panel/src/pages/admin/Dashboard.module.css:51` | P2 | `transition: all 0.3s ease` — `all` is forbidden by the impeccable laws (explicit property list only) and 300ms exceeds the 150–250ms standard. Replace with `transition: box-shadow var(--transition-base), transform var(--transition-base), border-color var(--transition-base)`. |
| `store-manager-dashboard/src/pages/pages.module.css:26` | Token usage | `Admin-panel/src/pages/admin/Dashboard.module.css:61` | P2 | `border-block-start-color: #c5a059` raw → `var(--color-gold)`. |
| `store-manager-dashboard/src/pages/pages.module.css:30–34` | Token usage | `Admin-panel/src/pages/admin/Dashboard.module.css:75–80` | P2 | `font-size: 16px; font-weight: bold; color: #1e293b; margin-bottom: 24px; text-align: right` — replace with `var(--font-size-md)`, `var(--font-weight-bold)`, `var(--color-navy)`, `margin-block-end: var(--space-4)`, RTL-safe `text-align: start`. |
| `store-manager-dashboard/src/pages/pages.module.css:38–46` | Token usage / RTL | `Admin-panel/src/components/charts/BarChartWrapper.module.css` | P2 | `.barChart` raw `220px`, `10px`, `border-bottom: 2px solid #e2e8f0` → use `var(--space-3)`, `var(--color-cream-mid)`, `border-block-end`. |
| `store-manager-dashboard/src/pages/pages.module.css:57–69` | Token usage | n/a | P2 | `.bar` width `22px` raw, `linear-gradient(to top, #c5a059, #e2c275)` raw, `box-shadow: 0 0 15px rgba(197, 160, 89, 0.4)` raw. Use `var(--gradient-gold)`, `var(--color-gold-alpha-40)`. The whole bar widget should be replaced by `/components/charts/BarChartWrapper.jsx` (parity with admin). |
| `store-manager-dashboard/src/pages/pages.module.css:73–76` | Token usage | n/a | P3 | `font-size: 12px; color: #64748b; margin-top: 12px` raw → `var(--font-size-xs)`, `var(--color-text-secondary)`, `margin-block-start: var(--space-3)`. |
| `store-manager-dashboard/src/pages/pages.module.css:88–97` | Spacing rhythm | `Admin-panel/src/pages/admin/Dashboard.module.css:11,28` | P3 | `gap: 20px` raw twice → `gap: var(--space-5)`. |
| `store-manager-dashboard/src/pages/pages.module.css:101–110` | Spacing rhythm | n/a | P3 | `gap: 12px; gap: 12px; padding: 8px` raw → `var(--space-3)`, `var(--space-2)`. |
| `store-manager-dashboard/src/pages/Dashboard.module.css:67–100` | Token usage | `Admin-panel/src/pages/admin/Dashboard.module.css:37–62` | P2 | `.barChart` and `.bar` use raw `0.9rem`, `180px`, `0.75rem`, `linear-gradient(180deg, rgba(200,164,90,0.20), rgba(26,31,58,0.4))`, `box-shadow: inset 0 0 0 1px rgba(26,31,58,0.08)`. Replace rgba literals with `var(--color-gold-alpha-20)` and `var(--color-navy-alpha-12)`; switch to `/components/charts/BarChartWrapper`. |
| `store-manager-dashboard/src/pages/Dashboard.module.css:108–135` | Token usage | n/a | P2 | `.productRow` uses raw `rgba(255,248,240,0.72)`, `rgba(232,207,166,0.35)`, `0 14px 30px rgba(200,164,90,0.08)`, `border-radius: 999px`, `width: 36px`. Use `var(--color-cream)`, `var(--color-gold-alpha-30)`, `var(--shadow-card-hover)`, `var(--radius-full)`. |
| `store-manager-dashboard/src/pages/Dashboard.module.css` (whole file) | Focus-visible | `Admin-panel/src/pages/admin/Dashboard.module.css:190` (`.viewAllLink:focus-visible`) | P1 | No `:focus-visible` rule anywhere. Card hover triggers `transform`, but if a user tabs to one of the product rows or the "view all" link they get nothing. Mirror admin's `.viewAllLink:focus-visible { box-shadow: var(--glow-gold); ... }` pattern. |

### 2.3 Page: ProductsPage

| file:line | category | admin ref | severity | suggested fix |
|---|---|---|---|---|
| `store-manager-dashboard/src/pages/ProductsPage.module.css:152–156` | RTL | `Admin-panel/src/pages/admin/ProductsManagement.module.css:152–156` | P2 | `.cardBadge { top: var(--space-3); right: var(--space-3); }` — `right` should be `inset-inline-end` so the badge swaps to the left edge in LTR (and stays right in RTL by default). Admin has the same bug; store-manager should fix it independently since admin is read-only-floor. |
| `store-manager-dashboard/src/pages/ProductsPage.module.css:73–82` | Hover / focus-visible | `Admin-panel/src/components/ui/Button.module.css:60–65` | P2 | `.viewToggle button` has no `:focus-visible` and no hover state. Add `.viewToggle button:hover { color: var(--color-text-primary); background: var(--color-white); }` and `.viewToggle button:focus-visible { box-shadow: var(--glow-gold); }`. |
| `store-manager-dashboard/src/pages/ProductsPage.module.css:85–99` | Hover / focus-visible | `Admin-panel/src/components/ui/Button.module.css:60–70` | P2 | `.addBtn` has no `:focus-visible` (only `:hover`), and uses `transition: all var(--transition-base)` (banned). Replace with explicit `transition: background var(--transition-fast), transform var(--transition-fast), box-shadow var(--transition-fast)` and add `:focus-visible { box-shadow: var(--glow-gold); outline: none; }`. Better: replace the `<button className={styles.addBtn}>` with `<Button variant="primary" icon={Plus}>` (line `ProductsPage.jsx:428`). |
| `store-manager-dashboard/src/pages/ProductsPage.module.css:259` | Transition | `Admin-panel/src/components/layout/TopBar.module.css:53` | P3 | `.backButton { transition: all var(--transition-base); }` → enumerate properties (`background`, `color`). |
| `store-manager-dashboard/src/pages/ProductsPage.module.css:262–265` | Hover quality | `Admin-panel/src/components/layout/Sidebar.module.css:249–252` | P3 | `.backButton:hover { background: var(--color-gold-light); color: var(--color-gold); }` — gold-on-gold low contrast. Use `background: var(--color-gold-bg); color: var(--color-gold-dark);`. |
| `store-manager-dashboard/src/pages/ProductsPage.jsx:412–434` | Component parity | `Admin-panel/src/pages/admin/ProductsManagement.jsx` (similar — but raw button there too) | P3 | Three native `<button>` elements (`.viewToggle button`, `.addBtn`, `.backButton`) bypass the design-system Button. Convert to `<Button variant="ghost" size="sm" icon={Package} />` etc. Keeps focus, disabled, loading, RTL all consistent. |

### 2.4 Page: OrdersPage

| file:line | category | admin ref | severity | suggested fix |
|---|---|---|---|---|
| `store-manager-dashboard/src/pages/OrdersPage.module.css:5–7` | Layout | `Admin-panel/src/pages/admin/OrdersManagement.module.css` | P2 | `background-color: var(--color-cream); min-height: 100vh` on `.page` is wrong — page background is owned by the layout, not the page. Remove both lines. |
| `store-manager-dashboard/src/pages/OrdersPage.module.css:107,108,152,159,165,187,188` | RTL | `Admin-panel/src/pages/admin/Messages.module.css:78,267,310` (uses `border-block-end`, `border-inline-end`) | P2 | Multiple `border-bottom`, `border-top`, `padding-bottom` instead of `border-block-end`, `border-block-start`, `padding-block-end`. Order details sectionTitle, itemsTable header, totalRow, etc. Convert all to logical properties for RTL safety. |
| `store-manager-dashboard/src/pages/OrdersPage.module.css:220` | RTL | n/a | P2 | `.tableCard { margin: 0 -1rem; }` raw rem with literal sign — replace with `margin-inline: calc(var(--space-4) * -1)` or remove the bleed entirely. |
| `store-manager-dashboard/src/pages/OrdersPage.module.css` (whole file) | Focus-visible | `Admin-panel/src/components/ui/DataTable.module.css` | P3 | None on customer-cell / orderInfoSection. Lower priority because the table itself ships focus rings via `/ui/DataTable`. |
| `store-manager-dashboard/src/pages/OrdersPage.jsx:243` | Empty state | `Admin-panel/src/pages/admin/OrdersManagement.jsx` | P3 | `EMPTY_SELECTION = []` constant declared at module scope is fine; but `selectable` prop with `onSelectChange={NOOP}` is essentially fake. Either drop `selectable` or wire selection. |

### 2.5 Page: InventoryPage (no admin analog)

| file:line | category | admin ref | severity | suggested fix |
|---|---|---|---|---|
| `store-manager-dashboard/src/pages/InventoryPage.jsx:1–8` | Component parity | `Admin-panel/src/pages/admin/Dashboard.jsx:10–13` | **P1** | Whole page imports legacy `SectionTitle`, `StatCard`, `PageCard`, `Table`, `Badge`, `ActionBtn`, custom `Icon` — none from `/ui/`. Result: cards have always-visible 2px gold border (heavy), no focus-visible, no proper hover, status icons via custom SVG instead of Lucide. Rebuild using `/ui/StatCard`, `/ui/DataTable`, `/ui/Badge`, `/ui/Button` to match Dashboard / Products pages. |
| `store-manager-dashboard/src/components/PageCard.module.css:8` | Visual hierarchy | `Admin-panel/src/components/ui/StatCard.module.css:11–18` | P2 | `border-block-start: 2px solid var(--color-wood-mid)` is **always visible** — admin's standard is `3px solid transparent` with `border-block-start-color: var(--color-gold)` revealed on hover. Always-visible heavy gold makes every card feel monotonously decorated, breaking the "quiet luxury" rhythm. Either change the rule or stop using `PageCard` (replace with the same wrapper admin uses, which is a div + CSS in each page). |
| `store-manager-dashboard/src/components/Table.module.css:64–80` | Hover | `Admin-panel/src/components/ui/DataTable.module.css` (no left-accent-border on hover) | P2 | Legacy `.tr:hover { border-inline-start-color: var(--color-wood-mid); }` — admin's DataTable does not paint a side stripe on hover (consistent with the impeccable side-stripe ban for non-cosmetic accents). The 3px transparent stripe revealed on hover *as a row indicator* is borderline acceptable; safer to drop and use only background change. |

### 2.6 Page: ReportsPage

| file:line | category | admin ref | severity | suggested fix |
|---|---|---|---|---|
| `store-manager-dashboard/src/pages/ReportsPage.jsx:23` | Component parity | `Admin-panel/src/pages/admin/Analytics.jsx` (uses `/ui/StatCard`) | P1 | `import StatCard from '../components/StatCard.jsx'` — legacy. KPI band gets the heavier always-on gold border, mismatched icon API, and missing focus state. Switch to `/ui/StatCard` (CSS already there) and pass Lucide components instead of strings (`icon={DollarSign}`). |
| `store-manager-dashboard/src/pages/ReportsPage.module.css:1–375` | (good) | `Admin-panel/src/pages/admin/Analytics.module.css` | — | Effectively token-clean and parity-good. No findings. |

### 2.7 Page: MessagesPage

| file:line | category | admin ref | severity | suggested fix |
|---|---|---|---|---|
| `store-manager-dashboard/src/pages/MessagesPage.jsx:1–84` | Information architecture | `Admin-panel/src/pages/admin/Messages.jsx` + `.module.css:55–342` | **P1** | Admin Messages is a 2-pane email client (sidebar list + detail with reply, search, tabs, gold shimmer on active). Store-manager Messages is just a flat list of message rows in a single `PageCard` with no detail view, no search, no tabs, no reply UI. This is a category gap, not a polish gap. Rebuild to match the admin shape. |
| `store-manager-dashboard/src/pages/MessagesPage.module.css:147–152` | Motion | `Admin-panel/src/pages/admin/Messages.module.css:323–328` | P3 | `.replyArea` uses `transition: min-height var(--transition-slow) cubic-bezier(0.22, 1, 0.36, 1)` which is fine, but `min-height` is a layout property; the impeccable rule says don't animate layout properties. Use `transition: max-height` with a fixed-height container, or skip the height animation. |
| `store-manager-dashboard/src/pages/MessagesPage.jsx:6–35` | Component parity | n/a | P2 | Uses legacy `SectionTitle`, `PageCard`. Replace with the layout admin uses. |

### 2.8 Page: NotificationsPage

| file:line | category | admin ref | severity | suggested fix |
|---|---|---|---|---|
| `store-manager-dashboard/src/pages/NotificationsPage.module.css:142–144` | Hover quality | `Admin-panel/src/pages/admin/Notifications.module.css:134–142` | P2 | Hover only changes background. Admin adds `box-shadow: var(--glow-gold); transform: translateX(-4px)` (with LTR mirror via `[dir='ltr']`). Apply the same to `.notifItem:hover`. |
| `store-manager-dashboard/src/pages/NotificationsPage.module.css:152–160` | Hover micro-interaction | `Admin-panel/src/pages/admin/Notifications.module.css:154–168` | P2 | `.notifIconCircle` has no transition or scale-on-hover. Admin: `transition: transform var(--transition-fast)` + `.notifItem:hover .notifIconCircle { transform: scale(1.1); }`. |
| `store-manager-dashboard/src/pages/NotificationsPage.jsx:188` | Token usage | n/a | P3 | `style={{ '--item-index': index }}` — but the CSS doesn't use `--item-index` (uses fixed `:nth-child` delays at lines 129–136). Either remove the inline style or switch the CSS to `animation-delay: calc(var(--item-index) * 0.05s)` like admin's `Notifications.module.css:124`. |
| `store-manager-dashboard/src/pages/NotificationsPage.jsx:191–198` | Inline styles | `Admin-panel/src/pages/admin/Notifications.jsx` | P3 | Inline `backgroundColor`/`color` on `.notifIconCircle` driven by JS map. Acceptable since values are CSS variables, but cleaner: define `.iconBg-order`, `.iconBg-alert`, etc. classes and switch via `className`. |
| `store-manager-dashboard/src/pages/NotificationsPage.module.css` (entire) | Focus-visible | `Admin-panel/src/pages/admin/Notifications.module.css:303–305` | **P1** | `.notifItem` is a clickable `<div role="listitem"]>` (not button, not focusable by default). It needs `tabIndex={0}` on the JSX and `:focus-visible` outline in CSS. Currently keyboard users cannot navigate or activate notifications. |
| `store-manager-dashboard/src/pages/NotificationsPage.jsx:178–187` | Accessibility | n/a | P1 | The `<div role="listitem" onClick={...}>` is not keyboard-activatable. Convert to `<button>` element or add `onKeyDown={handler that fires on Enter/Space}` + `tabIndex={0}`. |

### 2.9 Page: ReviewsPage

| file:line | category | admin ref | severity | suggested fix |
|---|---|---|---|---|
| `store-manager-dashboard/src/pages/ReviewsPage.jsx:6–11` | Component parity | `Admin-panel/src/pages/admin/ReviewsManagement.jsx` | **P1** | Imports legacy `SectionTitle`, `StatCard`, `PageCard`, `Badge`, `ActionBtn`, custom `Icon` for stars — admin uses `/ui/StatCard`, Lucide `Star`, `/ui/Badge`, `/ui/Button`. Star color/fill driven by inline style instead of class. Convert to `/ui/` primitives. |
| `store-manager-dashboard/src/pages/ReviewsPage.module.css:144–149` | Side-stripe ban | n/a | P2 | `.replyInfoBlock { border-inline-start: 3px solid var(--color-gold); }` — explicit colored side-stripe on a content block. impeccable bans `border-left/right > 1px as a colored accent on cards, list items, callouts, or alerts`. Replace with full `1px solid var(--color-gold-bg)` + `background: var(--color-cream)` (already present), or with a leading icon. |
| `store-manager-dashboard/src/pages/ReviewsPage.module.css:32–44` | Side-stripe (acceptable) | n/a | P3 | `.reviewCard:hover { border-inline-start-color: var(--color-wood-mid); }` revealed-on-hover stripe is borderline. Keep — the rule allows `transparent → reveal` indicators if not used as a permanent decoration. |
| `store-manager-dashboard/src/pages/ReviewsPage.module.css:60` | Decoration | n/a | P3 | `.stars { text-shadow: 0 1px 4px var(--color-gold-alpha-35); }` and on-hover `0 0 10px var(--color-gold-alpha-70)` — too maximalist for quiet-luxury. Reduce alpha to `var(--color-gold-alpha-15)` or drop the text-shadow. |
| `store-manager-dashboard/src/pages/ReviewsPage.jsx:144–154` | Token usage | n/a | P3 | Inline `style={{ color: si < r.rating ? 'var(--color-gold)' : 'var(--color-ivory-dark)', fill: si < r.rating ? 'var(--color-gold)' : 'none' }}` — replace with two CSS classes `.starFilled`/`.starEmpty` (already exist in `ProductsPage.module.css:227–234`; promote to a shared utility). |

### 2.10 Page: ProfilePage

| file:line | category | admin ref | severity | suggested fix |
|---|---|---|---|---|
| `store-manager-dashboard/src/pages/ProfilePage.module.css:1–267` | Token usage | `Admin-panel/src/pages/admin/AdminProfile.module.css:1–268` | **P1** | Effectively zero tokens — `padding: 24px`, `border-radius: 12px`, `box-shadow: 0 2px 8px rgba(0,0,0,0.1)`, `#d4af37` (wrong gold; brand gold is `#C8A45A`), `#1a1a1a`, `#666`, `#999`, `#fafafa`, `#e0e0e0`, `#f5e6d3`, `#8b7355`. Wholesale rewrite using admin `AdminProfile.module.css` as the template; substitute every literal with the matching token. |
| `store-manager-dashboard/src/pages/ProfilePage.module.css:16,103,123,188,232–249` | RTL | `Admin-panel/src/pages/admin/AdminProfile.module.css` | P1 | `border-top`, `padding-top`, `border-bottom`, `margin-top` everywhere. Replace all with `border-block-start`, `padding-block-start`, `border-block-end`, `margin-block-start`. |
| `store-manager-dashboard/src/pages/ProfilePage.jsx:23,34,40` | Token usage | `Admin-panel/src/pages/admin/AdminProfile.jsx` | P1 | `colors = ['', '#ff6b6b', '#ffa500', '#4a90e2', '#4caf50']` driving password-strength bar — none of these are brand. Map to `var(--color-red)`, `var(--color-orange)`, `var(--color-blue)`, `var(--color-green)` via classes (`.strengthWeak/.medium/.good/.strong`), not inline style. Also `'#e0e0e0'` fallback → `var(--color-cream-dark)`. |
| `store-manager-dashboard/src/pages/ProfilePage.module.css:20–23` | Hover quality | `Admin-panel/src/pages/admin/AdminProfile.module.css:24–28` | P1 | `.profileHeader:hover { box-shadow: 0 4px 12px rgba(0,0,0,0.15); border-top-color: #d4af37; }` — wrong gold, raw shadow, wrong logical property. Admin: `box-shadow: var(--shadow-card-hover); border-block-start-color: var(--color-gold);`. |
| `store-manager-dashboard/src/pages/ProfilePage.module.css:140–145` | Hover quality | `Admin-panel/src/pages/admin/AdminProfile.module.css` | P2 | `.uploadAvatar:hover { border-color: #d4af37; }` raw transition `border-color 0.3s ease`. Use `var(--color-gold)` and `var(--transition-base)`. |
| `store-manager-dashboard/src/pages/ProfilePage.module.css` (entire) | Focus-visible | `Admin-panel/src/pages/admin/Notifications.module.css:303` (`.toggle:focus-visible`) | P1 | No focus rings on `.eyeBtn`, `.uploadAvatar`, password reveal toggles. Add `:focus-visible { box-shadow: var(--glow-gold); outline: none; }`. |

### 2.11 Component: Sidebar

| file:line | category | admin ref | severity | suggested fix |
|---|---|---|---|---|
| `store-manager-dashboard/src/components/Sidebar.module.css:194,202,211,243,247` | RTL | `Admin-panel/src/components/layout/Sidebar.module.css:169,176,178,187,258,262` | P2 | `border-left: 3px solid transparent`, `padding-left: var(--space-5)` — admin uses `border-inline-end` and (still buggy) `padding-left`. The store-manager bug is in the opposite direction (uses `border-left` while the layout is RTL, so the accent appears on the visual *right* in RTL — inconsistent with admin's right-edge accent which uses `border-inline-end`). Replace `border-left` → `border-inline-end`, `padding-left` → `padding-inline-start`. |
| `store-manager-dashboard/src/components/Sidebar.module.css:57,113` | Logical-property | n/a | P3 | `.logo::after { bottom: -1px }`, `.toggleBtn { font-size: 14px }` raw — `inset-block-end: -1px`, `var(--font-size-base)`. |
| `store-manager-dashboard/src/components/Sidebar.jsx` (entire) | Affordance | `Admin-panel/src/components/layout/Sidebar.jsx:38–51` | **P1** | No `badgeCounts` prop. Admin sidebar shows live counts on Notifications/Messages/Orders. Store-manager users get no nav-level signal. Add `badgeCounts` prop and render a `.badge` (CSS already at admin parity-ready). |
| `store-manager-dashboard/src/components/Sidebar.module.css` (entire) | Focus-visible | n/a | P1 | `.navItem` and `.toggleBtn` have no `:focus-visible`. Add `.navItem:focus-visible { box-shadow: inset 0 0 0 2px var(--color-gold); outline: none; }` and similar on `.toggleBtn`. |

### 2.12 Component: Header (admin: TopBar)

| file:line | category | admin ref | severity | suggested fix |
|---|---|---|---|---|
| `store-manager-dashboard/src/components/Header.module.css:5–19` | Token usage / RTL | `Admin-panel/src/components/layout/TopBar.module.css:1–26` | P2 | `padding: 14px var(--space-6)` (raw `14px`), `border-bottom: 1px solid var(--color-gold)` (literal property + gold-as-strong-line, contradicts admin's pseudo-`::after` gold-gradient at 0.5 opacity). Replace with `padding-block: var(--space-3); padding-inline: var(--space-6)` and the admin pseudo-element pattern. |
| `store-manager-dashboard/src/components/Header.module.css:96–112` | Token usage | `Admin-panel/src/components/layout/TopBar.module.css:61–78` | P3 | Bell `.badge { width: 16px; height: 16px; font-size: 9px; top: 0; }` — raw px and `top` instead of `inset-block-start`. Admin badge is `min-width: 16px; height: 16px` with `padding-inline: 2px` and `inset-inline-end: 4px`. Mirror admin. |
| `store-manager-dashboard/src/components/Header.module.css` (entire) | Focus-visible | n/a | P1 | `.mobileMenuBtn`, `.iconBtn`, `.userChip` have no `:focus-visible`. Add `box-shadow: var(--glow-gold); outline: none;`. |
| `store-manager-dashboard/src/components/Header.jsx:24–29` | Information architecture | `Admin-panel/src/components/layout/TopBar.jsx` (admin shows page title on the page, not in TopBar) | P3 | Header renders the active page title. Each store-manager page also defines its own `.pageTitle`. Result: title is duplicated. Pick one — either remove the page-title from Header, or remove `.pageTitle` from individual pages. Admin's pattern: page owns the title. |

### 2.13 Component: legacy primitives

| file:line | category | admin ref | severity | suggested fix |
|---|---|---|---|---|
| `store-manager-dashboard/src/components/Button.module.css:1–96` | Component parity | `Admin-panel/src/components/ui/Button.module.css:1–148` | P2 | A second Button coexists with `/ui/Button`. They differ: legacy has no `:focus-visible`, no `.size-sm/md/lg`, raw `padding-block: 7px; padding-inline: 16px`. Either delete the legacy Button or alias it to `/ui/Button`. |
| `store-manager-dashboard/src/components/StatCard.module.css:8–18` | Visual hierarchy | `Admin-panel/src/components/ui/StatCard.module.css:11–18` | P2 | Always-visible `border-block-start: 2px solid var(--color-gold)` accent — admin's standard is transparent + reveal-on-hover. Either remove the rule, or set initial to `transparent` and reveal on `:hover`. |
| `store-manager-dashboard/src/components/StatCard.jsx:8–22` | Component parity | `Admin-panel/src/pages/admin/Dashboard.jsx:13` (uses `/ui/StatCard`) | P2 | Custom `Icon name="..."` API forced because of the `SvgIcons` component. Replace with `/ui/StatCard` accepting Lucide component (matches admin's calling convention everywhere). |
| `store-manager-dashboard/src/components/ActionBtn.module.css:1–36` | Focus-visible / parity | `Admin-panel/src/components/ui/Button.module.css` | P2 | No `:focus-visible`. Raw `padding-block: 7px`. Should be deleted in favor of `<Button variant="...">`. |
| `store-manager-dashboard/src/components/MiniBar.module.css:1–6` | Token usage | `Admin-panel/src/components/ui/MiniBar.module.css` | P3 | Raw `100px`, `7px` — replace with parity values from admin. |
| `store-manager-dashboard/src/components/PageCard.module.css:1–17` | Visual hierarchy | n/a (admin doesn't use a PageCard wrapper) | P2 | The 2px always-on gold border + the `var(--space-8)` padding makes every PageCard feel monolithic. Either drop PageCard and use the per-page wrapper pattern admin uses, or change `border-block-start: 2px solid var(--color-wood-mid)` to `3px solid transparent` and reveal on hover. |
| `store-manager-dashboard/src/components/Badge.module.css:1–52` | Component parity | `Admin-panel/src/components/ui/Badge.module.css` | P3 | Two badge implementations coexist. Legacy version uses `border: 1px solid currentColor` (heavier). Pick one. |
| `store-manager-dashboard/src/components/SectionTitle.module.css:23–34` | Polish | `Admin-panel` page-title pattern (`Notifications.module.css:36–52`, gold underline 55px) | P3 | Underline is 45px in legacy SectionTitle, 55px in admin pageTitle. Align widths or replace SectionTitle with admin-style `.pageTitle`. |

## 3. Part B enhancement candidates (high-impact only)

Each candidate uses only existing tokens, no new fonts/colors/component types, no animation > 250ms.

### 1. Sidebar live nav badges

- **Screen**: All pages (chrome).
- **What changes**: Surface `Notifications.unread`, `Messages.unread`, `Orders.new` counts in the Sidebar nav items as small gold pills (`min-width: 20px; height: 20px; border-radius: var(--radius-full); background: var(--color-gold); color: var(--color-navy)`). The admin sidebar already supports this via the `badgeCounts` prop and admin sidebar CSS has `.badge` ready. Store-manager Sidebar would just adopt the same prop + render.
- **Why it strengthens the brand**: Quiet-luxury depends on signal density. Today managers must visit each page to discover new work. A single gold dot on Orders ("جديد") guarantees they never miss a sale, which is the single highest-stakes loop in the product. The dot is the smallest piece of jewelry the chrome can wear.
- **Criteria satisfied**: affordance, hierarchy, clarity.
- **Why it isn't decoration**: Each badge maps 1:1 to an actionable backlog (unread / un-fulfilled). Removing it loses information.

### 2. KPI band on DashboardPage uses `/ui/StatCard` with trend deltas

- **Screen**: Dashboard.
- **What changes**: Replace legacy `StatCard` with `/ui/StatCard` (CSS already there). Admin's `/ui/StatCard.module.css` exposes `.trend` / `.trendUp` / `.trendDown` / `.trendNeutral` slots — feed each tile a "+12%" weekly delta as a token-styled chip in the corner.
- **Why it strengthens the brand**: A KPI without a trend is a museum label, not a tool. The trend chip is the one piece of insight that makes opening the dashboard pay back the click. Quiet-luxury here = the chip is small, gold-only on the up case, no rainbow data viz.
- **Criteria satisfied**: clarity, hierarchy, affordance.
- **Why it isn't decoration**: Each delta drives a decision (price holds vs. price changes). Without it the KPI is read-only.

### 3. Inventory low-stock alert hierarchy

- **Screen**: InventoryPage.
- **What changes**: When a row's stock < the minimum-threshold, render the row with `background: var(--color-red-bg)`, the quantity in `var(--color-red)` `var(--font-weight-bold)`, and a `Badge variant="danger"` adjacent. When `stock === 0`, escalate further: place a leading dot icon (Lucide `AlertTriangle`) in `var(--color-red)` 18px and elevate the row card via `box-shadow: var(--glow-error)`. No animation — visual weight only.
- **Why it strengthens the brand**: Inventory is a silent loss machine. Today the page lists "low/out" via a gentle Badge. Escalating low/out into a row-level visual treatment turns a passive list into an action tray. The red is restrained (token-defined alpha 22%), not panic-red.
- **Criteria satisfied**: hierarchy, clarity, affordance.
- **Why it isn't decoration**: Each escalated row maps to a specific replenishment task that must happen this week.

### 4. Reports tabs micro-summary chip

- **Screen**: ReportsPage.
- **What changes**: Beside each underline tab (`Products` / `Customers` / `Orders`), render a 1-line numeric summary chip — e.g., "أعلى منتج: طاولة موزاييك، ٤٨٠ ل.س". Use existing `--color-cream` chip background and `--font-size-xs`. Driven from the same `data.kpis` payload that already loads.
- **Why it strengthens the brand**: A manager scanning the tabs reads the summary before clicking. They learn three facts in two seconds. This is the editorial-magazine approach the impeccable laws favor over generic SaaS tabs.
- **Criteria satisfied**: clarity, hierarchy.
- **Why it isn't decoration**: Each chip is a derived insight from the loaded payload — not faked content.

### 5. ProfilePage avatar with quiet-luxury frame

- **Screen**: ProfilePage.
- **What changes**: After tokenizing the page (Part A), wrap the avatar in admin's `box-shadow: var(--glow-gold)` ring + radial-gradient background (already in `--gradient-gold-subtle`). Add a thin gold underline (`32px`, `2.5px`, `var(--gradient-gold)`) under the user name that expands to `90px` on `:hover` of the header card — the same flourish used on every page-title in admin.
- **Why it strengthens the brand**: Aligns the profile header with the chrome flourish that signals "title here." Today the profile is the only page that doesn't carry the gold-line motif. One more piece of consistency without adding new vocabulary.
- **Criteria satisfied**: rhythm, hierarchy.
- **Why it isn't decoration**: It is the SAME motif used on every other page; absence here is the regression.

### 6. Order details modal — mini timeline

- **Screen**: OrdersPage (order details Modal).
- **What changes**: Above the items table, render a 4-step timeline (`جديد → قيد التجهيز → تم الشحن → مكتمل`) using `/ui/Timeline.module.css` (already shipped, JSX wrapper missing). Past steps in `var(--color-gold)`, current pulsing in `var(--color-gold)` (`pulseGlow` keyframe already defined in NotificationsPage), future in `var(--color-cream-dark)`.
- **Why it strengthens the brand**: Status as a single Badge is opaque — managers can't see what's next. A 4-dot timeline shows the whole funnel at a glance, which is exactly the kind of editorial composition the brand earns.
- **Criteria satisfied**: clarity, affordance, hierarchy.
- **Why it isn't decoration**: Replaces the existing Badge with a richer signal that maps to actionable state transitions ("جاهز للشحن" is the next button).

### 7. ProductsPage grid card image hover reveal

- **Screen**: ProductsPage (grid view).
- **What changes**: On `.productCard:hover`, scale the `.cardImage` interior by `1.04` (`transform-origin: center`) under `overflow: hidden` on the wrapper. Pair with a 200ms `var(--transition-base)`. No tilt, no shine sweep — just a slight zoom that hints "this is a tappable artwork."
- **Why it strengthens the brand**: Damascene art is image-first. The current grid card is static. A subtle zoom reads as "the piece breathes." Ban-compliant: no glassmorphism, no parallax, no >250ms.
- **Criteria satisfied**: affordance, delight.
- **Why it isn't decoration**: The zoom communicates clickability on a card whose only signal otherwise is the cursor — affordance is the function.

### 8. Reviews page — sentiment-weighted ordering

- **Screen**: ReviewsPage.
- **What changes**: Surface unanswered + low-rating reviews first by default (rating ≤ 3 with `status === 'بانتظار'`), and decorate the section header with a `<Badge variant="danger">` count chip ("٢ بحاجة إلى رد"). The card hover shimmer (already there) gets a one-time entrance shimmer for the top item.
- **Why it strengthens the brand**: Today the manager scans chronologically. A craftsperson's brand reputation is salvaged in 24h on the bad reviews — surfacing them is the single highest-leverage piece of info this page can carry.
- **Criteria satisfied**: clarity, hierarchy, affordance.
- **Why it isn't decoration**: Every visual change maps to a sorting decision. Removing the prioritization sends the manager back to chronology.

## 4. Backend follow-ups (not to fix)

- `ProductsPage.jsx:43–47` — store hardcoded to `'المتجر الرئيسي'` ("when auth lands, read it from there"). The auth context already exists (`useAuth()` at `ReportsPage.jsx:31` and `ProfilePage.jsx:6`) — the disconnect should be wired.
- `ProductsPage.jsx:155–157` — synthesizing `productId = Date.now()` because no products POST endpoint exists. Real backend create needed.
- `ProductsPage.jsx:218–220` — no `productsApi.get()` exists; the edit page renders empty image grid because no GET. Real product fetch needed.
- `ReviewsPage.jsx:96–107` — POSTs to `/api/store-manager/reviews/{id}/reply` but no graceful 401/403 path; toast is generic "فشل إرسال الرد". The error path doesn't distinguish auth vs. network vs. validation.
- `MessagesPage.jsx` — entire surface is mock data; no API call. Needs `/api/store-manager/messages` GET + send-reply POST contracts.
- `NotificationsPage.jsx` — uses `mockNotifications` only. No subscribe / mark-read endpoints invoked.
- `ProfilePage.jsx:79–80` — local file picker is wired but the upload destination URL/contract is `apiBaseUrl` only — confirm POST endpoint exists.
- `ReportsPage.jsx:282` — `storeId, token` are passed to `getReports`, but per the comment at the top of the file the backend "derives the store id from the bearer token". Either the prop is dead, or the backend isn't yet honoring its own contract.
- `data/mockData.js` — entire mock module wires every page. When any of the above lands, mock-mode toggle in `reportsApi.js:isMockMode` will need to extend to all pages.

## 5. Recommended engineer split

Based on (a) shared CSS module groups, (b) component dependencies, (c) file co-location of fixes:

### Engineer 1 — Foundation (blocks everyone else)
- `src/styles/tokens.css` — add the missing `--font-weight-*`, `--space-10/12/16`, `--font-size-tiny`.
- Add the four missing JSX wrappers: `components/ui/StatCard.jsx`, `components/ui/MiniBar.jsx`, `components/ui/TextArea.jsx`, `components/ui/Timeline.jsx` (CSS modules already shipped — copy admin's JSX 1:1).
- Decide and document the legacy-vs-ui Button/Badge/StatCard policy (recommend: deprecate legacy, alias imports during migration).

### Engineer 2 — Chrome (Sidebar + Header)
- `components/Sidebar.{jsx,module.css}` — RTL fix (`border-inline-end` / `padding-inline-start`), focus-visible, badge prop wiring.
- `components/Header.{jsx,module.css}` — token sweep, focus-visible, decide page-title-here-or-on-page.
- Owns Part B candidate **#1** (sidebar nav badges).

### Engineer 3 — Dashboard + Inventory + Reports KPI band
- `pages/DashboardPage.jsx` + `pages.module.css` + `Dashboard.module.css` — full token sweep, drop legacy components, replace inline styles.
- `pages/InventoryPage.jsx` — rebuild using `/ui/` primitives.
- `pages/ReportsPage.jsx:23` — switch to `/ui/StatCard`.
- Owns Part B candidates **#2** (trend deltas) and **#3** (low-stock hierarchy).

### Engineer 4 — Forms + Profile
- `pages/ProfilePage.{jsx,module.css}` — full rewrite using admin AdminProfile as template.
- `pages/ProductsPage.module.css` — RTL `inset-inline-end`, focus-visible on `.viewToggle`/`.addBtn`/`.backButton`, replace native buttons with `<Button>`.
- Owns Part B candidate **#5** (profile flourish) and **#7** (product card image hover).

### Engineer 5 — Comms (Orders + Messages + Notifications + Reviews)
- `pages/OrdersPage.{jsx,module.css}` — RTL logical-property sweep, drop fake `selectable`, page-bg cleanup. Owns Part B **#6** (timeline).
- `pages/NotificationsPage.{jsx,module.css}` — keyboard-activatable items (P1), hover quality lift, `--item-index` cleanup.
- `pages/MessagesPage.{jsx,module.css}` — IA rebuild to admin's 2-pane shape (largest single piece of work in the audit).
- `pages/ReviewsPage.{jsx,module.css}` — drop legacy components, fix side-stripe, replace inline star colors. Owns Part B **#8** (sentiment ordering).
- Part B **#4** (Reports tabs chip) sits here too if Engineer 3's plate is full.

Critical-path: Engineer 1 completes first (unblocks Engineer 3, 4, 5). Engineers 2, 3, 4, 5 then run in parallel. Estimated: foundation 0.5 day, the four parallel tracks 2–3 days each (Engineer 5 is the longest because Messages is a near-rewrite).
