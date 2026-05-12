# GAP_REPORT — Part A coverage

Per-page parity gaps from the audits, mapped to executor-delivered fixes.
Severity legend: P1 = broken/missing/WCAG-AA. P2 = visible craft gap. P3 = polish nit.

---

## Store-Manager-Dashboard

Summary: P1s closed = 14, deferred = 1 (Header page-title duplication, orchestrator reversal), inherited = 1 (`/ui/Button` lacks `:focus-visible` — same gap as admin).

### E1-SM (Foundation)

| page / surface | before (audit gap) | after (executor delivered) | sev | status |
|---|---|---|---|---|
| `src/styles/tokens.css:78–86` | Missing `--font-weight-{normal,medium,bold,black}`, `--font-size-tiny`, `--space-10/12/16` (audit §2.1) | E1-SM added all three insertion blocks (tokens.css L78, L89-92, L102-104) | P1 | closed |
| `components/ui/StatCard.jsx` (missing) | CSS shipped, JSX wrapper missing — blocked Dashboard/Inventory/Reports migrations | Created (verbatim from admin, 72 lines) | P1 | closed |
| `components/ui/MiniBar.jsx` (missing) | Same — blocked Dashboard topProducts | Created (47 lines) | P1 | closed |
| `components/ui/TextArea.jsx` (missing) | Same — blocked Reviews/Messages reply UI | Created (79 lines) | P1 | closed |
| `components/ui/Timeline.jsx` (missing) | Same — blocked Orders modal timeline | Created (44 lines) | P1 | closed |
| Legacy primitives policy | Audit §2.13 — second Button/StatCard/Badge coexist with `/ui/` versions | `LEGACY_DEPRECATION.md` documents the migration map | P2 | closed |

### E2-SM (Chrome — Sidebar + Header)

| page / surface | before (audit gap) | after (executor delivered) | sev | status |
|---|---|---|---|---|
| `components/Sidebar.module.css:194,202,211,243,247` | `border-left` / `padding-left` (RTL bug, audit §2.11) | Replaced with `border-inline-end` / `padding-inline-start` | P2 | closed |
| `components/Sidebar.module.css` (entire) | No `:focus-visible` on `.navItem` / `.toggleBtn` (audit §2.11 P1) | Added inset gold-ring `:focus-visible` rules; `.navItem.active:focus-visible` composes with active-state shadow | P1 | closed |
| `components/Sidebar.jsx` | No `badgeCounts` prop — managers can't see live counts (audit §2.11 P1) | Added `badgeCounts={}` default-prop, badge render, `99+` clamp, aria-label live count | P1 | closed |
| `components/Sidebar.module.css:57,113` | `bottom: -1px`, raw `font-size: 14px` (P3) | `inset-block-end: -1px`, `var(--font-size-base)` | P3 | closed |
| `components/Header.module.css:5–19` | Raw `padding: 14px`; `border-bottom: 1px solid var(--color-gold)` (audit §2.12 P2) | `padding-block: var(--space-3); padding-inline: var(--space-6)`; gold-line via `::after` pseudo at 0.5 opacity (admin parity) | P2 | closed |
| `components/Header.module.css` (entire) | No `:focus-visible` on `.mobileMenuBtn`, `.iconBtn`, `.userChip` (audit §2.12 P1) | Three `:focus-visible { box-shadow: var(--glow-gold) }` rules added | P1 | closed |
| `components/Header.module.css:96–112` | Bell badge `top: 0; width: 16px; font-size: 9px` raw (audit §2.12 P3) | `inset-block-start: var(--space-1); inset-inline-end: var(--space-1); min-width: 16px; font-size: var(--font-size-tiny); padding-inline: 2px` | P3 | closed |
| `components/Header.jsx:24–29` (page title) | Title duplicated with each page's `.pageTitle` (audit §2.12 P3) | **Deferred** per orchestrator reversal — Header still renders `<h1>`, pages keep theirs | P3 | deferred |
| `App.jsx` Sidebar wiring (B.1) | Live nav badges (Part B #1) | `useMemo` over `mockNotifications`/`mockOrders`; `messages: 0` flagged scope-out (page-local mock) | enhance | closed |

### E3-SM (Dashboard / Inventory / Reports KPI)

| page / surface | before (audit gap) | after (executor delivered) | sev | status |
|---|---|---|---|---|
| `pages/DashboardPage.jsx:1–5` | Imports legacy `StatCard`, `Table`, `Badge`, `MiniBar` (audit §2.2 P1) | Swapped to `/ui/StatCard`, `/ui/DataTable`, `/ui/Badge`, `/ui/MiniBar` + Lucide icons | P1 | closed |
| `pages/DashboardPage.jsx:63–68` | Inline styles with `#c5a059` wrong-gold + `marginRight: 10px` RTL bug (audit §2.2 P1/P2) | Inline styles deleted; pre-existing classes (`.rank`, `.productInfo`, `.productName`, `.soldCount`) wired in `Dashboard.module.css` | P1 | closed |
| `pages/Dashboard.module.css:67–135` | Raw rgba/hex on `.bar`, `.productRow`, `.rank` (audit §2.2 P2) | Tokenized: `var(--gradient-gold)`, `var(--color-gold-alpha-30)`, `var(--shadow-card-hover)`, `var(--radius-full)`, `var(--font-weight-bold)` | P2 | closed |
| `pages/InventoryPage.jsx:1–8` | All legacy imports (audit §2.5 P1) | Rebuilt on `/ui/StatCard`, `/ui/DataTable`, `/ui/Badge`, `/ui/Button`, Lucide icons + `toArabicNum`; `<SectionTitle>`/`<PageCard>` replaced with admin-pattern `.pageTitle` + `.sectionCard` | P1 | closed |
| `pages/ReportsPage.jsx:23` | `import StatCard from '../components/StatCard.jsx'` (legacy, audit §2.6 P1) | Swapped to `/ui/StatCard`; string icons → Lucide; `accentVariant` → `color`; B.2 trend chip on revenue tile | P1 | closed |
| `pages/pages.module.css` | Dead chart classes still referenced by Dashboard; `transition: all 0.3s` (audit §2.2 P2) | Dashboard moved off this sheet; orphan rules deleted; `transition: all` purged; B.3 escalation classes added | P2 | closed |
| InventoryPage low-stock (B.3) | Audit Part B #3 — visual escalation for stock < threshold | `.qtyCritical`/`.qtyLow` red pills + leading `AlertTriangle` icon when stock===0 + `.criticalSection` glow when any row critical (Option A — no DataTable change) | enhance | closed |
| ReportsPage trend chip (B.2) | Audit Part B #2 — KPI trend deltas | `computeTrend(salesTrend, 'sales')` → revenue tile gets `trend`/`trendUp`. Other 3 tiles trendless (no time-series data); flagged as backend follow-up | enhance | partial |

### E4-SM (Profile + Products)

| page / surface | before (audit gap) | after (executor delivered) | sev | status |
|---|---|---|---|---|
| `pages/ProfilePage.module.css` (entire) | Zero tokens — `#d4af37` (wrong gold), `#1a1a1a`, `#666`, `#999`, raw padding/radius (audit §2.10 P1) | Full rewrite on admin AdminProfile template; every literal → token; zero `#d4af37` (verified) | P1 | closed |
| `pages/ProfilePage.module.css:16,103,123,188,232–249` | `border-top` / `padding-top` / `margin-top` everywhere (audit §2.10 P1) | All flipped to `border-block-start/end`, `padding-block-start`, `margin-block-start` | P1 | closed |
| `pages/ProfilePage.jsx:23,34,40` | Inline `colors = ['#ff6b6b', ...]` array driving strength bar (audit §2.10 P1) | `strengthClass` lookup → `.strengthWeak/Medium/Good/Strong` CSS classes; no inline color | P1 | closed |
| `pages/ProfilePage.module.css:20-23` | `.profileHeader:hover` raw shadow + wrong gold (audit §2.10 P1) | `var(--shadow-card-hover)` + `border-block-start-color: var(--color-gold)` | P1 | closed |
| `pages/ProfilePage.module.css` (entire) | No focus rings on `.eyeBtn`, `.uploadAvatar` (audit §2.10 P1) | `.eyeBtn:focus-visible` (gold 2px outline); `.uploadAvatar:focus-within` (gold border + alpha-15 ring) | P1 | closed |
| `pages/ProductsPage.module.css:152–156` | `.cardBadge { right: var(--space-3) }` (RTL bug, audit §2.3 P2) | `inset-inline-end: var(--space-3)` | P2 | closed |
| `pages/ProductsPage.jsx:412–434` (3 native buttons, +1 found) | `.viewToggle button` ×2, `.addBtn`, `.backButton` bypass design system (audit §2.3 P2/P3) | All 4 swapped to `<Button variant ... icon={Lucide} />`; dead CSS rules deleted | P2 | closed |
| `pages/ProductsPage.module.css:262–265` | `.backButton:hover` gold-on-gold low-contrast (audit §2.3 P3) | Dead after swap to `<Button>` ghost variant | P3 | closed |
| ProfilePage flourish (B.5) | Audit Part B #5 — gold ring + name underline grow | `box-shadow: var(--glow-gold)` + `background-image: var(--gradient-gold-subtle)` on avatar; `.profileName::after` 32→90px on header hover | enhance | closed |
| ProductCard image hover (B.7) | Audit Part B #7 — `scale(1.04)` zoom on hover | `.productCard:hover .cardImage { transform: scale(1.04) }` 200ms with `prefers-reduced-motion` opt-out | enhance | closed |

### E5-SM (Comms — Orders / Notifications / Messages / Reviews)

| page / surface | before (audit gap) | after (executor delivered) | sev | status |
|---|---|---|---|---|
| `pages/OrdersPage.module.css:5–7` | Page bg owned by page (audit §2.4 P2) | Removed `background-color` + `min-height: 100vh` from `.page` | P2 | closed |
| `pages/OrdersPage.module.css:107,108,152,159,165,187,188,220` | `border-bottom`/`border-top`/`padding-bottom` + `margin: 0 -1rem` (audit §2.4 P2) | All flipped to logical properties; `margin-inline: calc(var(--space-4) * -1)` | P2 | closed |
| `pages/OrdersPage.jsx:243` | Fake `selectable` + `EMPTY_SELECTION` + `NOOP` (audit §2.4 P3) | All three deleted; `<DataTable>` no longer ships unwired checkbox column | P3 | closed |
| `pages/NotificationsPage.jsx:178–187` | `<div role="listitem" onClick>` not keyboard-activatable (audit §2.8 P1) | Converted to `<button type="button" role="listitem" aria-label>` | P1 | closed |
| `pages/NotificationsPage.module.css` | No `:focus-visible` on `.notifItem` (audit §2.8 P1) | `.notifItem:focus-visible { outline: none; box-shadow: var(--glow-gold), 0 0 0 2px var(--color-gold) }` | P1 | closed |
| `pages/NotificationsPage.module.css:142–144,152–160` | Hover only changes bg; icon circle has no transition (audit §2.8 P2) | `.notifItem:hover` adds `box-shadow: var(--glow-gold); transform: translateX(-4px)` + LTR mirror; `.notifItem:hover .notifIconCircle { transform: scale(1.1) }` | P2 | closed |
| `pages/NotificationsPage.module.css:129–136` | Dead `:nth-child` stagger (audit §2.8 P3) | Replaced with `animation-delay: calc(var(--item-index, 0) * 0.05s)`; eight `:nth-child` rules deleted | P3 | closed |
| `pages/MessagesPage.jsx` (entire) | Single-list shape vs admin's 2-pane email-client (audit §2.7 P1) | Full rewrite mirroring `Admin Messages.jsx` 1:1 — sidebar list + detail pane + reply via `/ui/TextArea`; SearchInput + Tabs + EmptyState wired | P1 | closed |
| `pages/MessagesPage.module.css:147–152` | `min-height` animation on `.replyArea` (banned layout-property animation, audit §2.7 P3) | `min-height` animation removed; static dimensions only | P3 | closed |
| `pages/ReviewsPage.jsx:6–11` | Legacy `SectionTitle`, `StatCard`, `PageCard`, `Badge`, `ActionBtn`, custom Icon (audit §2.9 P1) | All swapped to `/ui/StatCard`, `/ui/Badge`, `/ui/Button`, `/ui/Modal`, `/ui/InputField`, `/ui/TextArea` + Lucide `Star/Check/X/Reply/Send` | P1 | closed |
| `pages/ReviewsPage.module.css:144–149` | `.replyInfoBlock { border-inline-start: 3px solid var(--color-gold) }` (side-stripe ban, audit §2.9 P2) | Replaced with `border: 1px solid var(--color-gold-bg)` + cream bg | P2 | closed |
| `pages/ReviewsPage.module.css:60,64–66` | Maximalist text-shadow on stars (audit §2.9 P3) | Reduced base to `var(--color-gold-alpha-15)`; hover-amplification rule dropped | P3 | closed |
| `pages/ReviewsPage.jsx:144–154` | Inline star color/fill style (audit §2.9 P3) | `<Star className={si < r.rating ? styles.starFilled : styles.starEmpty} />` | P3 | closed |
| Order details Timeline (B.6) | Audit Part B #6 — 4-step timeline in modal | `<Timeline>` block above `.orderSummarySection`; `STATUS_INDEX` derives done/active/pending; `ملغي`/`مرتجع` show all-pending + danger note. **Icons omitted** (admin Timeline.jsx has no icon slot) | enhance | partial |
| Reviews sentiment ordering (B.8) | Audit Part B #8 — surface low-rating unanswered first | `needsAttention` predicate + stable sort + `attentionCount` Badge in header (hidden on current mock — surface ready for real data) | enhance | closed |

---

## Customer-Guest

Summary: P1s closed = 24, deferred = 5 (orchestrator-approved: cart confirm/undo, address confirm-modal, ProductCard `<a>`, Toast atom, font-weight tokens), inherited = 1 (`/ui/Button` admin gap; CG ships its own focus-visible).

### E1-CG (Atoms & Tokens)

| page / surface | before (audit gap) | after (executor delivered) | sev | status |
|---|---|---|---|---|
| `Badge.module.css:16,17,26,27,31,32` | Undefined token names `--color-green/-bg`, `--color-orange/-bg` silently mis-rendered (audit §2.1 P1) | Renamed to `--color-success/-bg`, `--color-warning/-bg` | P1 | closed |
| `OrderSummary.module.css:77` + `OrderSummary.jsx:99` | Same `--color-green` undefined (audit §2.1 P1) | Renamed to `--color-success` | P1 | closed |
| `ProductPage.module.css:150` + `ProductPage.jsx:275,388,401` | Undefined `--color-red`/`--color-green` (audit §2.1 P1) | Renamed; line 275 included as deviation | P1 | closed |
| `CartPage.jsx:294,338` + `WishlistPage.jsx:74` | Undefined `--color-red` inline (audit §2.1 P1) | Renamed to `--color-error` | P1 | closed |
| `ConfirmationPage.module.css:12` + `TrackingStep.module.css:27,49,63` | Undefined `--color-green` (audit §2.1 P1) | Renamed | P1 | closed |
| `LoginPage.module.css:118-123` + `RegisterPage.module.css:58-63` | Hardcoded `#fee/#f99/#c33` (audit §2.1 P1) | Tokenized to `--color-error-bg`/`--color-error` + 6-stop admin-parity shake at 0.3s | P1 | closed |
| `CartPage.jsx:337` + `ProductPage.jsx:387,400` | Inline `#fee`/`#f0fdf4` (audit §2.1 P1) | Tokenized to `--color-error-bg`/`--color-success-bg` | P1 | closed |
| `ShopPage.jsx:213-216` | Inline error block: `#FEE2E2` + `borderLeft: '4px solid #DC2626'` (side-stripe ban + RTL break, audit §2.1 P1) | Replaced with full `1px solid var(--color-error)` token-driven block | P1 | closed |
| `CustomOrderPage.module.css:41` | `border-left: 4px solid` (side-stripe ban, audit §2.1 P1) | `border: 1px solid` token-driven message card | P1 | closed |
| `global.css:291` (`--color-white-alpha-70`) | Token referenced but undefined; top-progress shimmer broken (audit §2.1 P2) | One approved new token added: `--color-white-alpha-70: color-mix(... 30%)` | P2 | closed |
| `AddressesPage.module.css:43,85,92,94,123` | `--color-cream-light` undefined; dead `,#c0392b` fallbacks (audit §2.1 P2) | Switched to `--color-cream-dark`; fallbacks dropped | P2 | closed |
| `CustomOrderPage.module.css:75-77` | Wrong-hex fallback `#8a6d1a`; `--color-gold-alpha-20` undefined (audit §2.1 P2) | Switched to `--color-gold-alpha-25`; fallbacks dropped | P2 | closed |
| `Button.module.css:11` | `transition: all` (audit §2.2 P2) | Discrete property list (R1 parity); `:active scale(0.97)` for primary/danger; `loading` modifier with `Loader2` spinner | P2 | closed |
| `InputField.{jsx,module.css}` | No `error` / `hint` / `required` / `aria-invalid` / `aria-describedby` / shake (audit §2.2 P1) | Full admin-parity API: required asterisk, error msg with `role="alert"`, hint suppressed-on-error, shake keyframe with reduced-motion guard, suffix slot | P1 | closed |
| Skeleton primitive (B.1) | Audit §2.14 — 7+ inline `جاري التحميل…` text blocks | `<Skeleton variant="row|card|image" count />` shipped (38 LOC CSS, reduced-motion guard) | P1 | closed |
| EmptyState primitive (B.2) | Audit Part B #5 — bespoke empty states everywhere | Component shipped mirroring admin R4 (floating icon + fadeInUp title/desc + optional CTA) | P1 | closed |

### E2-CG (Product Surfaces)

| page / surface | before (audit gap) | after (executor delivered) | sev | status |
|---|---|---|---|---|
| `ProductCard.module.css:23` | `.imageArea { height: 220px }` fixed (audit §2.4 P1) | `aspect-ratio: 4/3; width: 100%` | P1 | closed |
| `ProductCard.module.css:1-15` | Missing admin-signature top accent (audit §2.4 P2) | `border-block-start: 3px solid transparent → var(--color-gold)` on hover | P2 | closed |
| `ProductCard.jsx:14-67` | No skeleton placeholder; no `loading="lazy"` (audit §2.4 P2) | `<Skeleton variant="image" />` while loading; `loading="lazy"` + `decoding="async"` | P2 | closed |
| `ProductCard.jsx:36` | `console.error` ships to prod (audit §2.4 P2) | Removed (1 of 34 console statements removed in this slice) | P2 | closed |
| `ProductCard.jsx:20-27` | Enter-only keyboard handler (audit §2.4 P2) | Enter + Space; `<a>` semantic conversion **deferred** (TODO marker) | P2 | partial |
| ProductCard quick-actions (B.1) | Audit Part B #1 | Heart + Eye 36×36 ghost buttons over `.imageArea`, glass tile, 200ms fade with reduced-motion opt-out, focus-visible glow-gold | enhance | closed |
| `ShopPage.module.css:46-59` | `.checkboxRow` no focus cue (audit §2.5 P2) | `.checkboxRow:focus-within { background: var(--color-gold-alpha-08) }` | P2 | closed |
| `ShopPage.module.css:191-220` | Pagination flat hover (audit §2.5 P2) | Admin DataTable parity: `scale(1.05)` + `--color-gold-light` border + gold-bg | P2 | closed |
| `ShopPage.jsx:222-231` | No skeleton tiles while loading (audit §2.5 P2) | 8 `<Skeleton variant="card" />` in `.productGrid` | P2 | closed |
| `ShopPage.jsx:248-256` | No empty state (audit §2.5 P2) | `<EmptyState icon={ShoppingBag} title description />` | P2 | closed |
| `ShopPage.jsx` (8 console statements) | Audit §2.5 P2 | All removed | P2 | closed |
| `SearchPage.module.css:35-51` | `.searchInput` only border-color on focus (audit §2.5 P3) | `:focus-visible { box-shadow: var(--glow-gold) }` | P3 | closed |
| `SearchPage.jsx:40-49` | No "no results" empty state (audit §2.5 P2) | `<EmptyState icon={SearchX} />` | P2 | closed |
| `ProductPage.module.css:23-32,39-54` | `.mainImage { height: 400px }`, `.thumb { height: 70px }` (audit §2.6 P1) | `aspect-ratio: 1/1` for both | P1 | closed |
| `ProductPage.jsx:382-406` | Inline error/success blocks with hex (audit §2.6 P1) | Reuse existing `.statusSuccess`/`.statusError` module classes | P1 | closed |
| `ProductPage.jsx:265-271,273-279` | Plain text loading + error blocks (audit §2.6 P1) | `<Skeleton>` image+rows; `<EmptyState>` retry calling memoized `fetchProductDetails` | P1 | closed |
| `ProductPage.jsx` (8 console statements) | Audit §2.6 P2 | All removed | P2 | closed |
| `ProductPage.module.css:267-289` | `.starBtn` no `:active` press (audit §2.6 P3) | `:active { transform: scale(0.94) }` | P3 | closed |
| `ProductPage.module.css:161-191` | Review cards no hover (audit §2.6 P3) | `.reviewCard:hover { background: var(--color-gold-alpha-04) }` | P3 | closed |
| ProductPage hover-zoom + thumbnail keyboard nav (B.2) | Audit Part B #2 | `.mainImage:hover scale(1.04)` 250ms cubic-bezier; thumbs roving tabindex with RTL-aware Arrow keys + Home/End | enhance | closed |
| `CartPage.module.css:33-43` | `.itemImage` dual-fixed 80×80 (audit §2.7 P1) | `width: 80px; aspect-ratio: 1/1` | P1 | closed |
| `CartPage.module.css:70-84` | `.deleteBtn` opacity-only hover (audit §2.7 P2) | `:hover { background: var(--color-error-bg); color: var(--color-error) }` + `:focus-visible { box-shadow: var(--glow-error) }` | P2 | closed |
| `CartPage.jsx:284-289,292-298` | Plain text loading + error (audit §2.7 P1) | 3-row `<Skeleton>` matching `.cartItem`; `<EmptyState>` retry | P1 | closed |
| `CartPage.jsx:213-258` | Immediate destructive delete (audit §2.7 P1) | **Deferred per orchestrator** — no confirm-modal, no undo-toast (Toast atom not shipped) | P1 | deferred |
| `CartPage.jsx` (17 console statements) | Audit §2.7 P2 | All removed | P2 | closed |
| `CartPage.jsx:333-345` | Inline `quantityError` block with `#fee` (audit §2.7 P1) | `.inlineMessage[data-variant="success|error"]` token-driven | P1 | closed |
| `CartPage.jsx:395` | Baked `←` arrow in `actionLabel` (audit §2.7 P3) | Lucide `ArrowRight` via new `actionIcon` prop on `OrderSummary` | P3 | closed |

### E3-CG (Account / Transactional)

| page / surface | before (audit gap) | after (executor delivered) | sev | status |
|---|---|---|---|---|
| `CheckoutPage.module.css:54-72` | `.radioCard` no hover/focus-within/checked state (audit §2.8 P2) | `:has(input:checked)` + `.radioCardChecked` JSX fallback; `border-inline-start: 3px solid var(--color-gold)` + gold-bg + Lucide `Check` glyph in top-end corner | P2 | closed |
| `CheckoutPage.module.css:73-79` | `.inlineForm` dashed border (utilitarian, audit §2.8 P3) | `border: 1px solid var(--color-cream-mid)` + `var(--color-cream-dark)` bg | P3 | closed |
| `CheckoutPage.jsx:96` | Stripe `colorPrimary: '#C8A45A'` hex (audit §2.8 P2) | `useEffect` reads `getComputedStyle(:root).getPropertyValue('--color-gold')`; `'#C8A45A'` SSR fallback synced to `tokens.css:8` | P2 | closed (mitigated, race noted) |
| `CheckoutPage.jsx:156-163` | Single page-level form error (audit §2.1 + R3) | Per-field `fieldErrors` state; `street/city/zip_code/country` carry `required` + `error` props | P2 | closed |
| `CheckoutPage.jsx:259-260` | Plain text address loading | `<Skeleton variant="row" count={3} />` | P2 | closed |
| `LoginPage.module.css:50-57,72-84,96-103` | `.forgotLink`/`.registerBtn`/`.socialBtn` no `:focus-visible` (audit §2.9 P1) | All gain `:focus-visible { box-shadow: var(--glow-gold) }` with negative-margin layout-preserving padding | P1 | closed |
| `LoginPage.module.css:37-48` | `.rememberLabel` < 44px touch (audit §2.9 P2) | `min-height: 44px` (WCAG 2.5.5) | P2 | closed |
| `LoginPage.module.css` + `RegisterPage.module.css` shake | E1 added 6-stop keyframe; reduced-motion guard requested | E3 added `@media (prefers-reduced-motion: reduce) { .errorMessage { animation: none } }` | P2 | closed |
| `AccountPage.module.css:28-40` | `.statCard` only box-shadow on hover (audit §2.10 P2) | Admin StatCard signature: `translateY(-3px)` + `border-block-start: 3px solid` gold reveal + reduced-motion guard | P2 | closed |
| `AccountPage.module.css:79-119` | `.orderRow`/`.trackBtn` no hover/focus (audit §2.10 P3) | `.orderRow:hover { background: var(--color-gold-bg); border-inline-start-color: var(--color-gold) }` (admin DataTable R5); `.trackBtn:focus-visible { box-shadow: var(--glow-gold) }` | P3 | closed |
| AccountPage profile form | Static placeholder; no integration (audit §2.10 + plan note) | Visual polish only; **deferred** (no submit logic) — flagged as backend follow-up | P2 | deferred |
| `AddressesPage.module.css:76-100` | `.deleteBtn` immediate destructive + no `:focus-visible` (audit §2.10 P1) | `:focus-visible { box-shadow: var(--glow-error) }` added; **ConfirmModal deferred** per orchestrator (atom not ported) | P1 | partial / deferred |
| `AddressesPage.jsx:124-129` | Plain text loading + bespoke "no addresses" (audit §2.10 P1) | `<Skeleton variant="row" count={3} />`; `<EmptyState icon={MapPin} />` | P1 | closed |
| `AddressesPage` field validation | Single page-level error | Per-field `fieldErrors` state; required + error on country/city/street/zip_code | P2 | closed |
| `MyOrdersPage.module.css:35-44` | `.item` rows static (audit §2.10 P3) | Hover: gold-bg + `border-inline-start: 3px solid var(--color-gold)` + `:focus-within` parity | P3 | closed |
| `MyOrdersPage.jsx:100-101,139` | Plain text loading; console.log (audit §2.10 + 2.5 polish) | `<Skeleton variant="row" count={4} />`; console replaced with TODO comment | P3 | closed |
| `MyReviewsPage.jsx:101-102,133,142` | Plain text loading; two console.log (audit §2.10) | `<Skeleton variant="card" count={3} />`; consoles replaced with TODO comments | P2 | closed |
| `MyReviewsPage.module.css:107-127` | `.actionBtn`/`.actionBtnDanger` no `:focus-visible` | Added with `--glow-gold` and `--glow-error` rings | P2 | closed |
| `WishlistPage.jsx:64-78` | Plain text loading + error with undefined `--color-red` (audit §2.10 P1) | 6-card `<Skeleton>` grid; `<EmptyState>` with retry CTA | P1 | closed |
| WishlistPage heart-toggle | No "remove from wishlist" action on cards (audit §2.10 P2) | Heart-filled `<Button>` under each card; **optimistic UI-only** (no `wishlistApi.delete` endpoint exists — backend follow-up flagged) | P2 | partial |
| `CustomOrderPage.module.css:41` | Side-stripe `border-left: 4px` (E1 owned) | Verified post-E1; full 1px border with token bg | P1 | closed |
| `CustomOrderPage.jsx:238-293` | Single page-level validation error (audit §2.1 + R3) | Per-field `fieldErrors`; `category/budget/description` carry `required` + `error` | P2 | closed |
| CustomOrderPage `.uploadZone` | `role="button" tabIndex={0}` but no `onKeyDown`, no `:focus-visible` (E3 plan A.8.e) | Enter/Space handler + `:focus-visible { box-shadow: var(--glow-gold) }` | P2 | closed |
| EmptyState adoption (B.5) | Audit Part B #5 — bespoke empty states everywhere | MyOrdersPage / MyReviewsPage / WishlistPage / AddressesPage all use shared `<EmptyState>`; dead `.emptyState`/`.emptyTitle`/`.emptyDesc` CSS deleted | enhance | closed |

### E4-CG (Shell + Content)

| page / surface | before (audit gap) | after (executor delivered) | sev | status |
|---|---|---|---|---|
| `Navbar.module.css:88-313` | No `:focus-visible` on `.navBtn`, `.iconBtn`, `.accountBtn`, `.drawerClose`, `.drawerNavBtn` (audit §2.3 P1) | Explicit `:focus-visible { box-shadow: var(--glow-gold) }` on each; `.navBtn:focus-visible::after { transform: scaleX(1) }` activates underline | P1 | closed |
| `Navbar.module.css:163-178` | `.cartBadge` literal sizing breaks "99+" (audit §2.3 P3) | `min-width: 16px; padding-inline: 2px; font-size: var(--font-size-xs)`; `99+` clamp in JSX | P3 | closed |
| `Navbar.module.css:241-245` | `blur(4px)` literal (audit §2.3 P3) | `var(--backdrop-blur)` (12px project default) | P3 | closed |
| `Navbar.jsx:118-141` | Drawer no ESC, no focus-trap, no `inert` (audit §2.3 P2) | `useEffect` stashes `activeElement`; `inert` on body siblings; first-focus + Tab cycle + ESC close + restore | P2 | closed |
| `Footer.module.css:9-17,32-40,19-30,131-142` | Duplicate `.grid` and `.bottom` declarations (audit §2.13 P3) | Both duplicates deleted | P3 | closed |
| `Footer.module.css:96-113` | `.colLink` opacity-only hover, no `:focus-visible` (audit §2.13 P2) | `:hover { color: var(--color-gold) }`; `:focus-visible { outline: 2px solid var(--color-gold-light) }` | P2 | closed |
| `SectionHeader.module.css:13-19` | No gold-gradient underline (audit §2.13 P2 + Part B #3) | `.title::after` 55px gold-gradient pill (R8 admin pattern); `.center` mirror | P2 | closed |
| `PageHero.module.css:2` | `linear-gradient(135deg, navy, gold)` category-reflex trope (audit §2.13 P2 + Part B #10) | Solid `var(--color-navy)` + `.iconWrapper::after` 64px gold-gradient hairline | P2 | closed |
| `Breadcrumb.module.css:17-30` | `.link` no `:focus-visible` (audit §2.13 P2) | `:focus-visible { outline: 2px solid var(--color-gold) }` | P2 | closed |
| `QuantitySelector.module.css:10-11` | Buttons 32×32, < 44px touch (audit §2.13 P2) | 40×40 universal (WCAG 2.5.8) + `:focus-visible { box-shadow: inset 0 0 0 2px var(--color-gold) }` (inset because of `overflow: hidden`) | P2 | closed |
| `FAQItem.module.css:7` | `border-inline-start: 4px solid var(--color-gold)` (side-stripe ban, audit §2.1 P2) | Removed; replaced with `border: 1px solid var(--color-cream-mid)` | P2 | closed |
| `HomePage.module.css:23,32,123` | `gap: 8px` literal; `#111528` literal (audit §2.13 P3) | `var(--space-2)`; `var(--color-navy-deep)`; `letter-spacing: 3px` left with comment | P3 | closed |
| `NotFoundPage.module.css:17` | `font-size: 72px` literal (audit §2.13 P3) | `clamp(56px, 8vw, 96px)`; `<EmptyState>` adopted with bespoke dual-action sibling | P3 | closed |
| `ContactPage.module.css` | `.errorMessage`/`.successMessage` referenced but undefined (latent bug, plan A.10) | Defined locally; per-field `<InputField error>` wired via `fieldErrors` state | P2 | closed |
| `SceneEditor.module.css` (multi) | Literal `4px/8px/12px/24px/999px` + `transition: all` ×2 (audit §2.11 P3) | Tokenized to `--space-1/-2/-3/-6` and `--radius-full`; `transition: all` purged | P3 | closed |
| `HistoryStrip.jsx` | No keyboard arrow-key nav (audit §2.11 P3) | Roving tabindex; ArrowLeft/Right RTL-aware; Home/End; `aria-keyshortcuts` advertised | P3 | closed |
| Cart-count micro (B.8) | Audit Part B #8 | `useEffect([cartCount])` → 240ms `cartBump` cubic-bezier overshoot; `cartPing` 100ms reduced-motion fallback | enhance | closed |
| `/` keyboard chord (B.9) | Audit Part B #9 | Document `keydown` listener; editable-element guard; `aria-keyshortcuts="/"` on search button | enhance | closed |
| HomePage hero ornament (B.10) | Audit Part B #10 | `.heroOrnament::after` 96px gold-gradient hairline at `inset-block-start: 100%` | enhance | closed |
