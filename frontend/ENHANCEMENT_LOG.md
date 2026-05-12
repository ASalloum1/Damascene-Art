# ENHANCEMENT_LOG — Part B improvements shipped

Each Part B enhancement that landed, with brand rationale and admin-promotion verdict.

Promotion verdict format: **PROMOTE** (port to admin in a future wave) / **NO** (admin already has it / not applicable) / **WAIT** (consumer-side wiring needed first).

---

## Store-Manager-Dashboard (E2-SM / E3-SM / E4-SM / E5-SM)

### B.1 — Sidebar live nav badges (E2-SM)

- **Screen:** Sidebar (chrome, all pages).
- **What shipped:** `badgeCounts` prop on `Sidebar.jsx` (default `{}`); `App.jsx` derives counts via `useMemo` over `mockNotifications` (unread filter) and `mockOrders` (status==='جديد'); `messages: 0` placeholder pending mock-lift. Badge CSS: gold pill, `font-size: var(--font-size-tiny)`, `--color-text-on-gold` (navy), 99+ clamp, opacity-fade when collapsed. `aria-label` appends count.
- **Why it strengthens quiet-luxury:** Single gold dot = the smallest piece of jewelry the chrome can wear. Maps 1:1 to actionable backlog, not decoration.
- **Promote to admin?** **NO** — admin's sidebar already has `badgeCounts` prop; this was the wiring side. Already promoted.

### B.2 — KPI band trend chip on revenue tile (E3-SM)

- **Screen:** ReportsPage `KpiBand`.
- **What shipped:** `computeTrend(salesTrend, 'sales')` helper computes last-vs-prev-month delta from existing `data.salesTrend`. Revenue tile receives `trend`/`trendUp` props consumed by `/ui/StatCard`'s `.trendUp/.trendDown/.trendNeutral` slots. Other 3 tiles trendless (no prior-period data on KPI payload — flagged backend follow-up).
- **Why it strengthens quiet-luxury:** Restraint — gold-only on the up case, no rainbow data viz. Turns a museum label into an actionable signal.
- **Promote to admin?** **NO** — admin's `/ui/StatCard.module.css` already supplies the trend slots; this was Reports-page wiring only.

### B.3 — Inventory low-stock visual escalation (E3-SM)

- **Screen:** InventoryPage alerts table.
- **What shipped:** Per-cell escalation (Option A — no DataTable change). `.qtyCritical` (stock===0) and `.qtyLow` (stock<threshold) red pills + `--font-weight-bold` + `--color-red-bg`. Leading `AlertTriangle` icon (red, `aria-hidden`) prefixed in name cell when stock===0. Section card receives `.criticalSection { box-shadow: var(--shadow-card), var(--glow-error) }` when any row is critical. **No animation** — visual weight only.
- **Why it strengthens quiet-luxury:** Inventory is a silent loss machine. Restrained red (token alpha 22%) escalates passively listed rows into an action tray. Color + icon redundancy passes color-blind users.
- **Promote to admin?** **PROMOTE** — admin's ProductsManagement and any future stock-aware list could adopt the same row-level escalation pattern. Consider exposing as an opt-in `getRowClassName` prop on `/ui/DataTable` (the executor's deferred Option B) so admin lists adopt it without per-page boilerplate.

### B.5 — ProfilePage avatar gold flourish (E4-SM)

- **Screen:** ProfilePage header.
- **What shipped:** `box-shadow: var(--glow-gold)` on `.avatarCircle`; `background-image: var(--gradient-gold-subtle)` layered over `--color-gold-bg`; `:hover { transform: scale(1.05) }`. Name underline via `.profileName::after` — 32px wide at rest, expands to 90px on `.profileHeader:hover` (mirrors admin AdminProfile.module.css:77-90 mechanism).
- **Why it strengthens quiet-luxury:** Aligns the profile header with the chrome flourish that signals "title here." Was the only page lacking the gold-line motif.
- **Promote to admin?** **NO** — admin already ships this exact pattern at AP:77-90; this was bringing SM into parity.

### B.6 — Order details Timeline (E5-SM)

- **Screen:** OrdersPage modal (above Order Summary).
- **What shipped:** 4-step timeline (`جديد → قيد التجهيز → تم الشحن → مكتمل`) via `/ui/Timeline.jsx` (E1-SM). `STATUS_INDEX` maps order status → step index; past=done, current=active (existing `pulseGlow`), future=pending. Edge cases `ملغي`/`مرتجع` render all-pending + danger-tinted note (`.timelineCancelledNote`).
- **What is partial:** Lucide icons omitted per step — admin's `Timeline.jsx` doesn't expose an icon slot, and the executor refused to diverge from the verbatim E1-SM mirror.
- **Why it strengthens quiet-luxury:** Status-as-a-Badge is opaque; 4-dot timeline shows the whole funnel at a glance — editorial composition the brand earns.
- **Promote to admin?** **WAIT** — admin's `Timeline.jsx` should first gain an optional `icon` slot per step (Lucide component), then admin Order modals can adopt this pattern. Without the icon slot the timeline reads as text-heavy.

### B.7 — ProductsPage card image hover zoom (E4-SM)

- **Screen:** ProductsPage grid view.
- **What shipped:** `.productCard:hover .cardImage { transform: scale(1.04) }` over 200ms; wrapped in `@media (prefers-reduced-motion: no-preference)`; `.productCard` already has `overflow: hidden` (line 130).
- **Why it strengthens quiet-luxury:** Damascene art is image-first. Subtle zoom = "the piece breathes." Ban-compliant: no tilt, no shine, no parallax, ≤250ms.
- **Promote to admin?** **PROMOTE** — admin's `ProductsManagement.module.css` product cards (`.productCard`) are static and would benefit from the same reveal. Same one-line `transform: scale(1.04)` rule, identical token vocabulary.

### B.8 — Reviews sentiment ordering (E5-SM)

- **Screen:** ReviewsPage.
- **What shipped:** `needsAttention` predicate (`rating <= 3 && status === 'بانتظار'`); `sortedReviews` `useMemo` (stable sort, source array untouched); `attentionCount` Badge ("بحاجة إلى رد") in header when count > 0. Hidden on current mock (no review meets criterion) — surface ready for real data.
- **Why it strengthens quiet-luxury:** Today the manager scans chronologically; bad reviews bury. Surfacing them is the single highest-leverage piece of info this page can carry.
- **Promote to admin?** **PROMOTE** — admin's `ReviewsManagement` page sorts by date by default. Same sentiment-priority pattern (`rating <= 3 && status === 'pending'`) and danger-Badge count chip would slot in cleanly.

---

## Customer-Guest (E1-CG / E2-CG / E3-CG / E4-CG)

### B.1 — ProductCard quick-actions reveal (E2-CG)

- **Screen:** ProductCard (consumed on Shop, Category, Search, Wishlist, ProductPage related, HomePage featured).
- **What shipped:** Two 36×36 ghost icon buttons (`Heart` for wishlist, `Eye` for quick-view) absolutely positioned over `.imageArea`. Glass tile background via `var(--color-white-alpha-85)` + `var(--backdrop-blur)`, color `var(--color-gold)`, radius `var(--radius-full)`. 200ms `opacity` + `translateY(4px → 0)` on `.card:hover, .card:focus-within`; `prefers-reduced-motion` opt-out (instant). `:focus-visible { box-shadow: var(--glow-gold) }`. `stopPropagation` so card click doesn't fire.
- **Why it strengthens quiet-luxury:** Affordance on demand. In resting state the gallery breathes; tools appear when the visitor leans in. Mirrors admin DataTable "row reveals on hover" (R5).
- **Promote to admin?** **PROMOTE** — admin's `ProductsManagement` grid view product cards are static. Same overlay-on-hover pattern (with admin-context icons: `Edit`, `Eye`, `Trash2`) would let admins act without entering detail. Consider as a Part B candidate for the next admin polish wave.

### B.2 — ProductPage gallery hover zoom + thumbnail keyboard nav (E2-CG)

- **Screen:** ProductPage main gallery.
- **What shipped:** `.mainImage img:hover { transform: scale(1.04) }` over 250ms cubic-bezier(0.22, 1, 0.36, 1); `.mainImage` has `overflow: hidden`. Thumbnail strip: `role="tablist"`, roving `tabIndex`, RTL-aware ArrowLeft/Right + Home/End; focus follows selection; `aria-selected`. `prefers-reduced-motion` disables the scale.
- **Why it strengthens quiet-luxury:** Damascene art is *about* surface texture — letting users get closer is mission-critical. Single calm scale, no zoom-pan.
- **Promote to admin?** **NO** — admin doesn't ship a customer-facing product detail page; the ProductImagesManager is editorial, different shape.

### B.3 — SectionHeader gold-gradient underline (E4-CG)

- **Screen:** Every page using `<SectionHeader />`.
- **What shipped:** `.title { position: relative; padding-block-end: var(--space-3) }` + `.title::after` 55px wide, 4px tall gold-gradient pill (`linear-gradient(90deg, --color-gold-dark, --color-gold, --color-gold-light)`) with `border-radius: var(--radius-full)`. `.center .title::after` mirrors via `inset-inline-start: 50%; transform: translateX(-50%)`. Static 55px (widen-on-CTA-hover variant deferred per orchestrator).
- **Why it strengthens quiet-luxury:** Cross-app coherence with admin titles. "Hand-applied gilt edge" reads as craft, not flair.
- **Promote to admin?** **NO** — this *is* admin's pattern (R8: `Admin/pages/admin/ProductsManagement.module.css:32-50`). Customer-guest now mirrors it.

### B.4 — Quiet skeleton primitive (E1-CG)

- **Screen:** 7+ async pages (CartPage, WishlistPage, MyOrdersPage, MyReviewsPage, AddressesPage, ProductPage, ShopPage).
- **What shipped:** `<Skeleton variant="row|card|image" width? height? count? />` (~21 LOC JSX, 38 LOC CSS). Uses existing `skeletonShimmer` keyframe; reduced-motion guard sets `animation: none; opacity: 0.7`. `aria-hidden="true"` on each skeleton bar.
- **Why it strengthens quiet-luxury:** "جاري التحميل…" reads as developer placeholder. Skeletons keep page rhythm during fetch — calmer, more confident, mitigates CLS.
- **Promote to admin?** **PROMOTE** — admin uses `DataTable`'s built-in `skeletonCell` for tables only. The standalone `Skeleton` primitive is more flexible (cards, images, arbitrary rows). Admin's StatCard load states, ProductImagesManager loading states, and any future async grid view would benefit.

### B.5 — EmptyState primitive (E1-CG, adopted in E3-CG)

- **Screen:** Wishlist, Cart (existing), Search, MyOrders, MyReviews, Addresses, NotFound, ProductPage error, ShopPage no-results.
- **What shipped:** `<EmptyState icon title description actionLabel onAction />` — port of admin R4 with token-name swaps (`--color-stone` for `--color-text-secondary`, literal `font-weight: 700` because CG lacks `--font-weight-bold` token). Floating-icon (`emptyFloat` 3s loop), staggered fadeInUp on title + description, reduced-motion guard. E3-CG migrated 4 bespoke empty states (MyOrdersPage, MyReviewsPage, WishlistPage, AddressesPage).
- **Why it strengthens quiet-luxury:** Every empty state today is slightly different. Consolidating to one tone reduces drift; single place to copy-edit Arabic strings.
- **Promote to admin?** **NO — already in admin** (`Admin-panel/src/components/ui/EmptyState.{jsx,module.css}` is the source). Customer-guest now mirrors it.

### B.7 — Checkout selected-radio "lit" state (E3-CG)

- **Screen:** CheckoutPage shipping/payment radio cards.
- **What shipped:** `.radioCard:has(input:checked)` (modern) + `.radioCardChecked` JSX-applied fallback class (older browsers). When selected: `border-inline-start: 3px solid var(--color-gold)` + `var(--color-gold-bg)` + `--color-navy` text + Lucide `Check` glyph in top-end corner. Hover: `var(--color-gold-alpha-08)` bg. Focus-within: `box-shadow: var(--glow-gold)`. Reduced-motion guard.
- **Why it strengthens quiet-luxury:** Single quiet signifier replaces the radio-dot — fewer visual elements, higher confidence in the selection.
- **Promote to admin?** **PROMOTE** — admin's settings/role/status forms use plain native radios. Same `:has(input:checked)` lit-state would lift them to admin's own DataTable selected-row sensibility (R5).

### B.8 — Navbar cart-count micro-interaction (E4-CG)

- **Screen:** Navbar cart badge.
- **What shipped:** `useEffect([cartCount])` mount-skip via `prevCartCountRef`; 240ms `cartBump` keyframe (scale 1 → 1.18 → 1) cubic-bezier(0.34, 1.56, 0.64, 1) on increment. `cartPing` 100ms opacity-only fallback for `prefers-reduced-motion: reduce` (JS-side check + CSS-side `@media` belt-and-braces). `99+` clamp on the badge text.
- **Why it strengthens quiet-luxury:** Add-to-cart is silent today — users routinely double-click. Single 240ms cue confirms without an interrupting toast.
- **Promote to admin?** **NO** — admin has no cart context. Pattern itself (the increment-detect `useEffect` + cubic-bezier scale) could be reused if admin ever ships a notification-count micro, but no current consumer.

### B.9 — Navbar keyboard chords (E4-CG)

- **Screen:** Navbar (drawer + global search shortcut).
- **What shipped:** `Esc` closes drawer (paired with focus-trap from A.1). `/` opens search globally — document `keydown` listener with editable-element guard (input/textarea/select/contenteditable/role=textbox), modifier-key guard (no Meta/Ctrl/Alt), `mobileMenuOpen` guard. `aria-keyshortcuts="/"` on the search button advertises the chord.
- **Why it strengthens quiet-luxury:** High-end e-commerce respects keyboard users (Algolia/GitHub pattern). Site was mouse-only.
- **Promote to admin?** **NO** — admin already ships keyboard a11y on its TopBar/Sidebar; the `/` chord pattern is storefront-specific.

### B.10 — HomePage quiet hero ornament (E4-CG)

- **Screen:** HomePage `.hero` + PageHero shared component.
- **What shipped:** PageHero swapped from `linear-gradient(135deg, navy, gold)` (category-reflex finance/jewelry trope) to solid `var(--color-navy)` + `.iconWrapper::after` 64px gold-gradient hairline. HomePage's parallel `.hero` rules retained (already navy-on-navy) and gained `.heroOrnament::after` 96px hairline at `inset-block-start: 100%` (absolutely positioned to avoid disturbing the existing 3-Diamond ornament row).
- **Why it strengthens quiet-luxury:** Category-reflex check from impeccable's shared laws calls out "navy + gold gradient" as a reflex trope. Quietness > glamour for this brand.
- **Promote to admin?** **NO** — admin has no public-hero surface.

---

## Cross-app pattern-promotion summary (for future admin waves)

The following patterns originated or matured in the polish pass and should be considered for promotion to the Admin-panel codebase. Source-of-truth files cited.

| Pattern | Origin | Admin gap | Promote? | Rationale |
|---|---|---|---|---|
| Customer-guest Button `:focus-visible { box-shadow: var(--glow-gold) }` | `customer-guest/src/components/Button.module.css:22-25` | Admin `/ui/Button.module.css` lacks `:focus-visible` (verified by SHARED_COMPONENTS_REPORT). Store-manager mirrors admin and inherits the gap. | **PROMOTE** | Single CSS rule. Closes the gap for admin + SM at once. |
| ProductCard quick-actions reveal (Heart + Eye on hover) | `customer-guest/src/components/ProductCard.{jsx,module.css}` (E2-CG B.1) | Admin's `ProductsManagement` grid cards are static. | **PROMOTE** | Same overlay primitive, swap icons to admin context (`Edit/Eye/Trash2`). |
| Sidebar live nav badges | `store-manager-dashboard/src/components/Sidebar.jsx` (E2-SM B.1) | Admin already supports `badgeCounts` prop; just needs wiring at admin's `App.jsx`. | **PROMOTE / WIRE** | Pure wiring task. |
| Inventory low-stock visual escalation (row-level red pill + leading icon + section glow) | `store-manager-dashboard/src/pages/InventoryPage.jsx` + `pages.module.css` (E3-SM B.3) | Admin lists have no row-level escalation pattern. | **PROMOTE** | Consider exposing `getRowClassName` opt-in prop on `/ui/DataTable` so admin lists adopt without boilerplate. |
| Quiet skeleton primitive (`<Skeleton variant="row|card|image" />`) | `customer-guest/src/components/Skeleton.{jsx,module.css}` (E1-CG B.1) | Admin uses `DataTable.skeletonCell` only — table-bound. Standalone primitive is more flexible. | **PROMOTE** | ~60 LOC. Drops into StatCard load-states, ProductImagesManager, future async grids. |
| EmptyState component | `Admin-panel/src/components/ui/EmptyState.{jsx,module.css}` (origin) | Admin already has it; customer-guest now mirrors. | **NO** | Already in admin — note for the record that CG drift is closed. |
| Reviews sentiment ordering + danger-Badge count chip | `store-manager-dashboard/src/pages/ReviewsPage.jsx` (E5-SM B.8) | Admin's ReviewsManagement sorts by date only. | **PROMOTE** | Same predicate (rating ≤ 3 && status pending) + `useMemo` sort + Badge in header. |
| ProductsPage card image hover zoom (`scale 1.04` 200ms) | `store-manager-dashboard/src/pages/ProductsPage.module.css` (E4-SM B.7) | Admin product cards are static. | **PROMOTE** | One-line CSS rule, identical token vocabulary. |
| Checkout selected-radio "lit" state (`:has(input:checked)` + JSX fallback) | `customer-guest/src/pages/CheckoutPage.module.css` (E3-CG B.7) | Admin settings/role forms use plain native radios. | **PROMOTE** | Mirrors admin's own DataTable selected-row pattern (R5) — currency mismatch with the rest of admin. |
| Order details Timeline | `store-manager-dashboard/src/pages/OrdersPage.jsx` (E5-SM B.6) | Admin's Order modal could adopt the same 4-step pattern. | **WAIT** | Blocked on adding optional `icon` slot to `Timeline.jsx` first. |
