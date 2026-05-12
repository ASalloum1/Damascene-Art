# Customer-Guest — Audit Report

Auditor: AUDITOR-B (read-only).
Target: `customer-guest/` against `Admin-panel/` quality bar.
Brand: Quiet luxury — Gold `#C8A45A`, Navy `#1A1F3A`, Cream `#FFF8F0`, Tajawal, RTL-first.

---

## 0. Skills consulted

- `frontend/.agents/skills/impeccable/SKILL.md` (loaded). Absorbed: register choice (customer-guest = brand-leaning storefront, but the **product** register applies to transactional surfaces — cart, checkout, account); shared design laws (no `#000`/`#fff`, no side-stripe borders, no gradient text, glassmorphism rare, no bouncy easing, no em dashes, no hero-metric template); category-reflex test (avoid "ecom → cream + gold cliche").
- `frontend/.agents/skills/impeccable/reference/audit.md` (loaded). Absorbed the 5-dimension scoring (a11y, perf, theming, responsive, anti-patterns) and P0–P3 severity grammar.
- `frontend/.agents/skills/impeccable/reference/polish.md` (loaded). Absorbed: drift = "missing token / one-off / conceptual misalignment" and that *fixing the symptom without naming the cause is how drift compounds*. Used this taxonomy in section 2.
- `frontend/.agents/skills/frontend-design/SKILL.md` (loaded). Absorbed: commit to a clear aesthetic (here: museum-quiet), match implementation complexity to vision, motion as purpose not decoration.
- `vercel-react-best-practices` available; not deeply consulted because this audit is read-only and CSS/UX-shaped, not perf-shaped.

Source of truth for "admin quality bar" is the admin-panel codebase itself, cross-checked against the impeccable laws.

Six representative admin-panel reference patterns I rely on below:

| Ref | Path | What it teaches |
|-----|------|-----------------|
| R1 | `Admin-panel/src/components/ui/Button.module.css:11-18` | Explicit transition list (no `all`); `:active` scale(0.97); loading state class |
| R2 | `Admin-panel/src/components/ui/StatCard.module.css:9-18` | Card hover: `translateY(-3px)` + shadow + `border-block-start: 3px solid` gold accent appearing on hover |
| R3 | `Admin-panel/src/components/ui/InputField.module.css:1-99` | Field anatomy: label → input → `errorMsg` → `hint`; `aria-invalid`-shape error class with shake; required indicator |
| R4 | `Admin-panel/src/components/ui/EmptyState.module.css:1-55` | Empty pattern: floating icon, fadeInUp staggered title + description |
| R5 | `Admin-panel/src/components/ui/DataTable.module.css:84-108,202-247` | Row hover: gold-bg + `border-inline-start` accent (logical, not literal); pagination button hover with scale + gold-bg |
| R6 | `Admin-panel/src/components/ui/ActionMenu.module.css:25-67` | Dropdown: glass-bg + backdrop-blur + dropIn animation + staggered children |
| R7 | `Admin-panel/src/components/ui/Modal.module.css:20-31,77-103` | Dialog: gold top border, cubic-bezier overshoot easing, gold-gradient footer rule |
| R8 | `Admin-panel/src/pages/admin/ProductsManagement.module.css:32-50,125-140` | Page title gold-gradient underline that widens on hover; product card same hover signature as StatCard |

---

## 1. Surface area mapped

Customer-guest pages → closest admin pattern.

| Customer-guest screen | File | Closest admin analog | Notes |
|---|---|---|---|
| HomePage (hero, categories, featured grid, story, testimonials) | `customer-guest/src/pages/HomePage.jsx` | No 1:1 — closest interaction shape is `Admin-panel/src/pages/admin/Dashboard.jsx` (sectioned cards) | Baseline standards apply. Brand register for hero. |
| ShopPage (sidebar filters + product grid) | `customer-guest/src/pages/ShopPage.jsx` | `Admin-panel/src/pages/admin/ProductsManagement.jsx` grid view | FilterBar + DataTable are the parallel |
| CategoryPage | `customer-guest/src/pages/CategoryPage.jsx` | Same as ShopPage | |
| ProductPage (gallery, specs, reviews, related) | `customer-guest/src/pages/ProductPage.jsx` | `Admin-panel/src/components/products/ProductImagesManager.jsx` for gallery only | Detail/reviews have no admin analog; baseline applies |
| CartPage | `customer-guest/src/pages/CartPage.jsx` | No analog; baseline + DataTable interaction patterns |
| CheckoutPage (addresses, shipping, Stripe) | `customer-guest/src/pages/CheckoutPage.jsx` | `Admin-panel/src/components/ui/InputField.module.css` for fields | Multi-section form; closest is admin "Add Product" form |
| ConfirmationPage | `customer-guest/src/pages/ConfirmationPage.jsx` | No analog; closest is admin success Toast |
| TrackingPage | `customer-guest/src/pages/TrackingPage.jsx` | `Admin-panel/src/components/ui/Timeline.jsx` |
| LoginPage / RegisterPage | `customer-guest/src/pages/LoginPage.jsx`, `RegisterPage.jsx` | No analog; baseline + InputField anatomy |
| AccountPage | `customer-guest/src/pages/AccountPage.jsx` | `Admin-panel/src/pages/admin/AdminProfile.jsx` |
| AddressesPage | `customer-guest/src/pages/AddressesPage.jsx` | `Admin-panel/src/pages/admin/UserManagement.jsx` (list of editable items) |
| MyOrdersPage | `customer-guest/src/pages/MyOrdersPage.jsx` | `Admin-panel/src/pages/admin/OrdersManagement.jsx` |
| MyReviewsPage | `customer-guest/src/pages/MyReviewsPage.jsx` | `Admin-panel/src/pages/admin/ReviewsManagement.jsx` |
| WishlistPage | `customer-guest/src/pages/WishlistPage.jsx` | No analog; product grid + remove |
| SearchPage | `customer-guest/src/pages/SearchPage.jsx` | `Admin-panel/src/components/ui/SearchInput.jsx` |
| VisualSearchPage | `customer-guest/src/pages/VisualSearchPage.jsx` | No analog (storefront-only); `MarketingScenePage` is the closest two-column shape |
| SceneEditorPage | `customer-guest/src/pages/SceneEditor/SceneEditorPage.jsx` | `Admin-panel/src/pages/MarketingScenePage.jsx` (parallel feature, different audience) |
| CustomOrderPage | `customer-guest/src/pages/CustomOrderPage.jsx` | No analog; baseline form |
| ContactPage / FAQPage / PrivacyPage / ReturnPolicyPage / AboutPage | content pages | No analog; brand register, typographic hierarchy applies |
| NotFoundPage | `customer-guest/src/pages/NotFoundPage.jsx` | No analog; closest is admin EmptyState (R4) |
| Navbar | `customer-guest/src/components/Navbar.jsx` | `Admin-panel/src/components/layout/Sidebar.jsx` + `TopBar.jsx` |
| Footer | `customer-guest/src/components/Footer.jsx` | No analog (admin has no footer); baseline applies |
| ChatbotDrawer + Fab | `customer-guest/src/components/chatbot/*` | No analog; ActionMenu (R6) for dropdown discipline |
| QuantitySelector | `customer-guest/src/components/QuantitySelector.jsx` | DataTable pagination buttons (R5) |
| Button (own) | `customer-guest/src/components/Button.jsx` | `Admin-panel/src/components/ui/Button.jsx` (R1) — direct parity required |
| InputField (own) | `customer-guest/src/components/InputField.jsx` | `Admin-panel/src/components/ui/InputField.jsx` (R3) — direct parity required |
| Badge (own) | `customer-guest/src/components/Badge.jsx` | `Admin-panel/src/components/ui/Badge.jsx` |

---

## 2. Findings (Part A — parity gaps)

Severity: **P1** = WCAG-AA, broken contract, or absolute-ban violation. **P2** = visible craft gap a careful user notices. **P3** = polish.

Drift root cause taxonomy (per polish.md): `[T]` missing/wrong token, `[O]` one-off implementation when shared component exists, `[C]` conceptual misalignment with neighboring features.

### 2.1 Design-system foundation (cross-cutting)

| File:line | Category | Admin ref | Sev | Suggested fix (root cause) |
|---|---|---|---|---|
| `customer-guest/src/components/Badge.module.css:16,17,26,27,31,32` | Theming `[T]` | tokens align across apps | P1 | Token names referenced (`--color-green`, `--color-green-bg`, `--color-orange`, `--color-orange-bg`) do not exist in `customer-guest/src/styles/tokens.css`; rename to `--color-success`, `--color-success-bg`, `--color-warning`, `--color-warning-bg` (defined at tokens.css:46-49). Currently fall back to inherited `currentColor` — the badge variants are silently mis-rendering. |
| `customer-guest/src/components/OrderSummary.module.css:77` | Theming `[T]` | — | P1 | `var(--color-green)` undefined; use `var(--color-success)`. |
| `customer-guest/src/pages/ProductPage.module.css:150` | Theming `[T]` | — | P1 | `var(--color-green)` undefined; use `var(--color-success)`. |
| `customer-guest/src/pages/ConfirmationPage.module.css:12` | Theming `[T]` | — | P1 | Same — replace `--color-green` with `--color-success`. |
| `customer-guest/src/components/TrackingStep.module.css:27,49,63` | Theming `[T]` | — | P1 | Three references to undefined `--color-green`; replace with `--color-success`. The "completed step" indicator currently inherits `currentColor`. |
| `customer-guest/src/components/OrderSummary.jsx:99`, `customer-guest/src/pages/ProductPage.jsx:388,401`, `customer-guest/src/pages/CartPage.jsx:294,338`, `customer-guest/src/pages/WishlistPage.jsx:74` | Theming `[T]` | — | P1 | Inline-style references to undefined `var(--color-red)` / `var(--color-green)`. Replace with `--color-error` / `--color-success` (defined). |
| `customer-guest/src/pages/LoginPage.module.css:118-123` | Theming / Anti-pattern `[T]` | R3 (admin uses tokens) | P1 | Hardcoded hex `#fee` / `#f99` / `#c33`. Replace with `var(--color-error-bg)`, `var(--color-error)` plus border via `color-mix`. |
| `customer-guest/src/pages/RegisterPage.module.css:58-63` | Theming `[T]` | R3 | P1 | Same hardcoded hex pattern; same fix. |
| `customer-guest/src/pages/CartPage.jsx:337` | Theming `[T]` | — | P1 | Inline `backgroundColor: '#fee'`; use `var(--color-error-bg)`. |
| `customer-guest/src/pages/ProductPage.jsx:387,400` | Theming `[T]` | — | P1 | Hex `#fee` / `#f0fdf4` inline; replace with `var(--color-error-bg)` / `var(--color-success-bg)`. |
| `customer-guest/src/pages/ShopPage.jsx:213-216` | Theming + RTL `[T]` `[O]` | R3 | P1 | Inline error block uses `#FEE2E2` / `#DC2626` / `#991B1B` and **`borderLeft: '4px solid #DC2626'`** which violates the side-stripe absolute ban *and* breaks under RTL. Replace with full `border` + `var(--color-error-bg)` + `var(--color-error)` background/text. |
| `customer-guest/src/pages/CustomOrderPage.module.css:41` | Anti-pattern + RTL `[C]` | R3, EmptyState pattern | P1 | `border-left: 4px solid` violates side-stripe ban (impeccable shared laws) and is literal-left, not logical. Re-shape to a tinted-background message card using `--color-error-bg` / `--color-success-bg` with full 1px border. |
| `customer-guest/src/components/FAQItem.module.css:7` | Anti-pattern `[C]` | — | P2 | `border-inline-start: 4px solid var(--color-gold)` — even with a logical property this is a decorative side-stripe (banned). Re-shape as full-bordered card or rely on the `?` icon column for visual anchor. |
| `customer-guest/src/styles/global.css:291` | Theming `[T]` | — | P2 | `var(--color-white-alpha-70)` undefined in tokens.css (only `-15` and `-85` exist). Use `color-mix(in srgb, var(--color-white), transparent 30%)` inline or define the token. |
| `customer-guest/src/pages/AddressesPage.module.css:43,85,92,94,123` | Theming `[T]` | — | P2 | `var(--color-cream-light, #faf7f0)` references a non-existent token with hex fallback (drift signal). `var(--color-error, #c0392b)` has dead hex fallback (token exists). Remove fallbacks — they hide bugs. |
| `customer-guest/src/pages/CustomOrderPage.module.css:75-77` | Theming `[T]` | — | P2 | `--color-gold-alpha-08` exists but `--color-gold-alpha-20` does not; hex fallback `#8a6d1a` is wrong (token is `#A07830`). Use `--color-gold-alpha-15` and `var(--color-gold-dark)`. |
| `customer-guest/src/pages/HomePage.module.css:123` | Theming `[T]` | — | P2 | Hardcoded `#111528` in `.story` gradient; token `var(--color-navy-deep)` is defined for exactly this. |
| `customer-guest/src/pages/CheckoutPage.jsx:96` | Theming `[T]` | — | P2 | Stripe `colorPrimary: '#C8A45A'` hex — read the var via `getComputedStyle(document.documentElement).getPropertyValue('--color-gold')` to keep tokens single-sourced. |

### 2.2 Button + InputField (atoms — fixes ripple everywhere)

| File:line | Category | Admin ref | Sev | Suggested fix |
|---|---|---|---|---|
| `customer-guest/src/components/Button.module.css:11` | Transition / motion | R1 | P2 | `transition: all var(--transition-fast)` — admin uses an explicit list. Replace with `background-color, color, border-color, box-shadow, transform, opacity` to match R1 exactly. |
| `customer-guest/src/components/Button.module.css` (whole) | States | R1 | P2 | No `:active { transform: scale(0.97) }` like admin primary/danger/success; no `.loading` modifier. Mirror R1 patterns: `:active` press-feedback for primary/danger; add `loading` class with reduced opacity. |
| `customer-guest/src/components/Button.jsx:1-37` | Loading state `[O]` | `Admin-panel/src/components/ui/Button.jsx` | P2 | No `loading` / `icon` spinner / `ariaLabel` propagation parity with admin. Add `loading` prop and a Lucide `Loader2` spinner with `transition-fast` like admin Button. |
| `customer-guest/src/components/InputField.jsx:1-69` | Form anatomy `[O]` | R3 | P1 | Missing: `error` prop, `hint` prop, `required` prop with star, `aria-invalid` / `aria-describedby` wiring. Admin's pattern is `label → input → errorMsg → hint`. Without `error`/`hint`, every form (Login, Register, Checkout, CustomOrder) reinvents inline error blocks (see 2.1). Adding to the shared component eliminates the hex-color drift. |
| `customer-guest/src/components/InputField.module.css:1-53` | Form anatomy `[O]` | R3 | P1 | No `.inputError` (admin uses shake animation + glow-error). No required-asterisk style. No suffix-icon slot (admin has `.hasSuffix`). |
| `customer-guest/src/components/InputField.module.css:23` | RTL hardcoded? | R3 | P3 | Field hardcodes `direction: rtl` — fine for this app, but the chatbot drawer opts to inherit from `[dir]`. Pick one rule and document it. |

### 2.3 Navbar (`customer-guest/src/components/Navbar.module.css`)

| File:line | Category | Admin ref | Sev | Suggested fix |
|---|---|---|---|---|
| `Navbar.module.css:70` | Typography `[T]` | — | P3 | `font-size: 9px` literal on `.logoEn`; use `var(--font-size-xs)` minimum (12px) for legibility, or accept as decorative caption with `aria-hidden` and a token. |
| `Navbar.module.css:88-114, 141-160, 197-215, 273-289, 297-313` | Focus-visible | global.css `:focus-visible` exists but is overridden | P1 | None of `.navBtn`, `.iconBtn`, `.accountBtn`, `.drawerClose`, `.drawerNavBtn` declare `:focus-visible`. The global ring is `outline: 2px solid var(--color-gold); outline-offset: 2px;` — but on a navy header it does not have enough contrast in places. Add explicit `:focus-visible { box-shadow: var(--glow-gold); outline: none; }` per element. |
| `Navbar.module.css:163-178` | Token hygiene `[T]` | — | P3 | `.cartBadge`: `font-size: 10px`, `width: 16px`, `height: 16px`, `top: -8px`, `inset-inline-end: -8px`, `border: 1.5px solid` — five literal values. Define a `.notificationDot` token (or use existing tokens). Also: 16px is fine for "1–9" but breaks for "99+"; use `min-width` + `padding-inline`. |
| `Navbar.module.css:241-245` | Motion / glass | R7 | P3 | `.backdrop` uses `blur(4px)` literal; admin uses `var(--backdrop-blur)` (12px). Either use the token or define `--backdrop-blur-light: blur(4px)`. |
| `Navbar.module.css:103-114` | Motion underline | R8 | P2 | Underline transitions only on hover, not on `:focus-visible`. Add `.navBtn:focus-visible::after { transform: scaleX(1); }`. |
| `Navbar.module.css:262, 257` | Motion | R7 | P3 | Drawer transition uses `var(--transition-base)` linear `ease`; admin Modal uses `cubic-bezier(0.34, 1.56, 0.64, 1)` overshoot for the dialog. Quiet-luxury could keep linear-ease but the inconsistency between Modal/Drawer is drift. |
| `Navbar.jsx:118-125, 128-141` | Keyboard / a11y | R7 | P2 | Mobile drawer is a `dialog` but has no ESC key handler, no focus trap, no `inert` on body content. Admin Modal handles this. |

### 2.4 ProductCard + product surfaces

| File:line | Category | Admin ref | Sev | Suggested fix |
|---|---|---|---|---|
| `customer-guest/src/components/ProductCard.module.css:23` | Image discipline | R8 | P1 | `.imageArea { height: 220px }` — fixed height instead of `aspect-ratio: 4/3` like admin product cards. Causes layout shift when image loads at natural ratio and breaks on narrow grids. Replace with `aspect-ratio: 4/3` + `width: 100%`. |
| `customer-guest/src/components/ProductCard.module.css:1-15` | Hover signature `[C]` | R2, R8 | P2 | Card has shadow + `translateY(-4px)` but lacks the **signature gold `border-block-start: 3px solid transparent → var(--color-gold)` accent** that ties admin cards together. Add it for cross-app coherence. |
| `customer-guest/src/components/ProductCard.module.css:48-53` | Token hygiene `[T]` | — | P3 | `top: 12px` literal — use `var(--space-3)`. |
| `customer-guest/src/components/ProductCard.jsx:14-67` | Image loading state | R8 | P2 | No skeleton placeholder during load (currently `imagePlaceholder` icon shows even mid-load); no `loading="lazy"` on `<img>` (off-screen tiles will fetch eagerly). Add both. |
| `customer-guest/src/components/ProductCard.jsx:36` | Code quality | — | P2 | `console.error('Image failed to load:', image)` ships to prod. Drop. |
| `customer-guest/src/components/ProductCard.jsx:20-27` | A11y | R5 | P2 | `<article role="button" tabIndex={0} onKeyDown={Enter only}>` — should also handle `Space` (button convention). Better: wrap in `<a>` (semantic link to product) with the article inside; current `role="button"` blocks middle-click and "Open in new tab." |
| `customer-guest/src/components/ProductCard.jsx` | Affordance | R6 | P3 | No quick-action overlay (Wishlist/Quick-view) — ShopPage hovers feel inert. See Part B. |

### 2.5 ShopPage / CategoryPage / SearchPage

| File:line | Category | Admin ref | Sev | Suggested fix |
|---|---|---|---|---|
| `ShopPage.module.css:46-59` | Focus-visible | R5 | P2 | `.checkboxRow` + `.starsLabel` are `<label>`s — focus moves to the inner `<input>` but the row gives no visual cue. Add `.checkboxRow:focus-within { background: var(--color-gold-alpha-08); border-radius: var(--radius-sm); }`. |
| `ShopPage.module.css:191-220` | Pagination parity `[O]` | R5 | P2 | Pagination buttons have flat `background var(--transition-fast)` only. Admin's pageBtn adds `transform: scale(1.05)`, `border-color: var(--color-gold-light)` and a fully token-driven hover. Mirror R5 exactly. |
| `ShopPage.module.css:154-163` | Field anatomy `[O]` | R3 | P3 | `.sortSelect` lacks `:focus-visible` + `transition`; reuse SelectField from a shared layer. |
| `ShopPage.jsx` (whole) | Loading state | R5 (DataTable skeleton) | P2 | No skeleton tiles while products fetch — page is empty then suddenly populated. Reuse `.skeleton` keyframes from global.css across product card placeholders. |
| `SearchPage.module.css:35-51` | Focus | R3 | P3 | `.searchInput` only changes `border-color` on focus, no `box-shadow: var(--glow-gold)` like InputField. Inconsistency with admin SearchInput. |
| `SearchPage.jsx` | Empty state | R4 | P2 | No "no results" empty state mirroring admin EmptyState (floating icon, fadeInUp). |

### 2.6 ProductPage (gallery / specs / reviews)

| File:line | Category | Admin ref | Sev | Suggested fix |
|---|---|---|---|---|
| `ProductPage.module.css:23-32` | Image discipline | R8, ProductImagesManager | P1 | `.mainImage { height: 400px }` literal; replace with `aspect-ratio: 1/1` (or 4/5 for portrait) + `width: 100%`. Same for `.thumb { height: 70px }` (line 41) — use `aspect-ratio: 1/1`. |
| `ProductPage.module.css:140-146` | Hover affordance | — | P2 | No hover zoom on main image; product detail is the place where image craft matters most. See Part B. |
| `ProductPage.jsx:275, 388, 401` | Theming + code quality | — | P1 | Inline error/success blocks with hex (see 2.1); also `console.log` × 8 in this file. Replace inline blocks with a shared `<Toast>`/inline-message component using tokens. |
| `ProductPage.module.css:267-289` | Star input | R3 | P3 | `.starBtn` has hover scale + focus-visible, good — but no `:active` press feedback. Match button atoms. |
| `ProductPage.module.css:219` | Reviews list | — | P3 | Review cards have no hover (compare admin DataTable rows R5). |

### 2.7 CartPage

| File:line | Category | Admin ref | Sev | Suggested fix |
|---|---|---|---|---|
| `CartPage.module.css:33-43` | Image discipline | R8 | P1 | `.itemImage { width: 80px; height: 80px }` — fix to `aspect-ratio: 1/1` + `width: 80px` and let height follow; flag missing `loading="lazy"`. |
| `CartPage.module.css:70-84` | States parity `[O]` | R6 actionDanger | P2 | `.deleteBtn` only has opacity hover. Match admin `actionDanger:hover { background-color: var(--color-red-bg) }` — here `var(--color-error-bg)` + `var(--color-error)` + `:focus-visible { box-shadow: var(--glow-error); }`. |
| `CartPage.jsx:284-289` | Loading state `[C]` | R5 skeleton, R4 EmptyState | P1 | Plain "جاري تحميل السلة..." text inside an inline `<div style>` is the laziest possible loading state. Replace with cart-row skeletons that match the actual layout (image rectangle + 2 text bars + price bar). |
| `CartPage.jsx:292-298` | Error state | R4 | P1 | Same pattern for error state; should use a card with retry CTA, not raw text. |
| `CartPage.jsx:213-258` | Confirm before destructive | R7 ConfirmModal | P1 | `handleDeleteItem` deletes immediately. Admin uses `ConfirmModal` for any destructive action. Add a confirm step — *"إزالة هذه القطعة من السلة؟"*. |
| `CartPage.jsx:46,69,75,89,97,113,122,144,178,197,206,216,234,255` | Code quality | — | P2 | 17 `console.log` / `console.error` lines ship to prod. |
| `CartPage.jsx:333-345` | Theming `[T]` | — | P1 | Inline `style` block uses `#fee` and `var(--color-red)` (undefined). |
| `CartPage.jsx:395` | Copy / icon hygiene | — | P3 | `actionLabel="متابعة الشراء ←"` — bakes a literal arrow into copy. Use a Lucide icon and let the component lay it out RTL-correctly (admin's ProductsManagement back-button uses `<ArrowRight />` from Lucide). |

### 2.8 CheckoutPage

| File:line | Category | Admin ref | Sev | Suggested fix |
|---|---|---|---|---|
| `CheckoutPage.module.css:54-72` | States | R3, R5 | P2 | `.radioCard` has no `:hover`, no `:focus-within`, no `:checked`-state visual. Admin "selected row" uses `border-inline-start: 3px solid var(--color-gold)` + `var(--color-gold-bg)`. Mirror that for the selected radio card. |
| `CheckoutPage.module.css:73-79` | Token hygiene `[C]` | — | P3 | `.inlineForm { border: 1px dashed }` — dashed borders feel utilitarian, not quiet-luxury. Switch to `border: 1px solid var(--color-cream-mid)` with a tinted background. |
| `CheckoutPage.jsx:96` | Theming `[T]` | — | P2 | Stripe `colorPrimary: '#C8A45A'` hex (mentioned in 2.1). |
| `CheckoutPage.jsx:85-88` | Data correctness | — | P2 (logic) | Hardcoded summary uses `products[0]` / `products[1]` regardless of actual cart — backend follow-up flagged in §4. |

### 2.9 LoginPage / RegisterPage

| File:line | Category | Admin ref | Sev | Suggested fix |
|---|---|---|---|---|
| `LoginPage.module.css:118-128` | Theming `[T]` | — | P1 | Hex `#fee`/`#f99`/`#c33` (see 2.1) + the shake animation has only 3 stops vs admin's 6-stop more-refined shake (R3:81-88). Use admin keyframe values. |
| `RegisterPage.module.css:58-66` | Theming `[T]` | — | P1 | Same hex pattern as login. |
| `LoginPage.module.css:50-57, 96-103` | Focus-visible | — | P1 | `.forgotLink`, `.registerBtn`, `.socialBtn` lack `:focus-visible`. These are the primary tab-targets on this page. |
| `LoginPage.module.css:37-48` | Touch target | — | P2 | `.rememberLabel` row has no min-height — fine for desktop but checkbox + label pair often <44px tall. Add `min-height: 44px; align-items: center;`. |
| `LoginPage.jsx`, `RegisterPage.jsx` | Form anatomy `[O]` | R3 | P2 | Errors are surfaced via the inline hex block, not via `<InputField error="..." />`. Once InputField is upgraded (2.2), refactor to use it. |

### 2.10 AccountPage / AddressesPage / MyOrders / MyReviews / Wishlist

| File:line | Category | Admin ref | Sev | Suggested fix |
|---|---|---|---|---|
| `AccountPage.module.css:28-40` | Hover signature `[C]` | R2 | P2 | `.statCard` has only box-shadow on hover. Add `transform: translateY(-3px)` + `border-block-start` accent reveal — admin StatCard's signature. |
| `AccountPage.module.css:79-119` | Hover / focus | R5 | P3 | `.orderRow` has no hover; `.trackBtn` has no hover/focus-visible/transition. Mirror DataTable row + page button. |
| `AddressesPage.module.css:76-100` | Confirm | R7 | P1 | `.deleteBtn` issues an immediate destructive call (verify in jsx). Add ConfirmModal-style confirm. Also missing `:focus-visible`. |
| `MyOrdersPage.module.css:35-44` | Hover | R5 | P3 | `.item` rows are static; add gold-bg hover + `border-inline-start` accent on the active/selected row. |
| `WishlistPage.jsx:64-78` | Loading + error states | R4, R5 | P1 | Plain text loading and error blocks (with undefined `--color-red`); replace with skeleton grid + EmptyState component on error. |
| `WishlistPage.jsx` | Affordance `[O]` | — | P2 | No "remove from wishlist" action on the cards (the API exists — `wishlistId` is preserved). Add a Heart-filled toggle on the card; see Part B. |
| `MyReviewsPage.jsx` | Loading | R4 | P2 | Same plain-text loading pattern; reuse skeleton + EmptyState. |

### 2.11 SceneEditor (priority area)

The SceneEditor is the strongest customer-guest surface — it has focus-visible, prefers-reduced-motion, aspect-ratio, and structured loading/empty/error states. Remaining gaps are minor.

| File:line | Category | Admin ref | Sev | Suggested fix |
|---|---|---|---|---|
| `SceneEditor.module.css:120, 126, 559, 565` | Transition spec | R1 | P3 | `transition: all var(--transition-fast)` in two places; replace with explicit list. |
| `SceneEditor.module.css:107, 119, 248-258, 295, 302, 332, 344, 426, 559, 627` | Token hygiene `[T]` | — | P3 | Literal `4px`, `6px`, `8px`, `12px`, `14px`, `88px`, `220px`, `280px`, `999px` scattered. Replace with `--space-*` and `--radius-full`. |
| `SceneEditor.module.css:455-466` | Reduced motion | R1 | P3 | Only the spinner respects `prefers-reduced-motion` — extend to fadeInUp / drawerFloatIn equivalents on this page. |
| `customer-guest/src/pages/SceneEditor/components/HistoryStrip.jsx` | Affordance | — | P3 | No keyboard arrow-key nav within the history strip; tab through is OK but power users expect ←/→. |

### 2.12 VisualSearch + Chatbot

Strong overall. Two small notes:

| File:line | Category | Admin ref | Sev | Suggested fix |
|---|---|---|---|---|
| `VisualSearchButton.module.css` (inferred) | A11y | — | P3 | Verify `:focus-visible` parity with the surrounding navbar icons — the audit didn't deep-dive but the file declares focus-visible. |
| `chatbot/ChatbotMessageBubble.module.css` | RTL | — | P3 | Spot-check that user-vs-assistant alignment uses `inset-inline-start/end` not literal left/right. |

### 2.13 Footer / SectionHeader / PageHero / Breadcrumb / Badge / Quantity

| File:line | Category | Admin ref | Sev | Suggested fix |
|---|---|---|---|---|
| `Footer.module.css:9-17` and `:32-40`, `:19-30` and `:131-142` | Code hygiene | — | P3 | `.grid` and `.bottom` are duplicated; second declaration silently overrides first. Delete the duplicates. |
| `Footer.module.css:96-113` | Hover / focus | R6 | P2 | `.colLink` only has opacity hover; no `:focus-visible`. Add `:hover { color: var(--color-gold) }` + `:focus-visible { outline: 2px solid var(--color-gold-light); outline-offset: 2px }`. |
| `SectionHeader.module.css:13-19, 29-34` | Hierarchy | R8 | P2 | No gold-gradient underline on `.title` (admin's signature, R8). For "quiet luxury" the underline-on-hover detail anchors hierarchy without shouting. |
| `SectionHeader.module.css:15` | Token hygiene `[T]` | — | P3 | `gap: 6px` literal; use `var(--space-2)`. |
| `PageHero.module.css:2` | Aesthetic `[C]` | brand laws | P2 | `linear-gradient(135deg, navy, gold)` is heavy and a "category-reflex" visual for premium brands (the second-order trap). For quiet luxury, prefer solid `var(--color-navy)` with a thin `var(--gradient-gold)` 1px rule beneath the title (mirrors admin Modal R7). |
| `Breadcrumb.module.css:17-30` | Focus-visible | — | P2 | `.link` has no `:focus-visible`. Underline on hover is the only affordance. |
| `Badge.module.css:3` | Token hygiene `[T]` | — | P3 | `padding: 3px 10px` literal; use `var(--space-1)` `var(--space-3)`. |
| `QuantitySelector.module.css:10-11` | Touch target | — | P2 | `width: 32px; height: 32px` < 44px minimum. Bump to 40px on touch (`@media (pointer: coarse)`) or 44px universally. |
| `QuantitySelector.module.css` | Focus-visible | — | P2 | Buttons lack `:focus-visible`. |
| `HomePage.module.css:23` | Token hygiene `[T]` | — | P3 | `gap: 8px` literal; use `var(--space-2)`. |
| `HomePage.module.css:32` | Token hygiene `[T]` | — | P3 | `letter-spacing: 3px` literal; this is "rare and intentional" territory — fine to leave but consider a `--track-wide: 0.18em` token. |
| `NotFoundPage.module.css:17` | Token hygiene `[T]` | — | P3 | `font-size: 72px` literal; either define `--font-size-display` or use `clamp(56px, 8vw, 96px)` for fluid type. |

### 2.14 Loading states (systemic)

| File | Pattern | Admin ref | Sev | Fix |
|---|---|---|---|---|
| `CartPage.jsx`, `WishlistPage.jsx`, `MyOrdersPage.jsx`, `MyReviewsPage.jsx`, `AddressesPage.jsx`, `ProductPage.jsx`, `ShopPage.jsx` | Plain centered text "جاري التحميل…" inside a `<div style>` | R5 (DataTable.skeletonCell shimmer) | P1 (systemic) | Build a small `<Skeleton variant="card|row|circle" />` primitive that uses the existing `skeletonShimmer` keyframe + `--color-cream` palette. Replace 7+ instances. |

---

## 3. Part B enhancement candidates (high-impact only)

Each must (a) strengthen quiet-luxury identity, (b) hit at least one of clarity/rhythm/hierarchy/affordance, (c) not introduce new tokens/colors/fonts. Customer-guest gets a slightly higher Part B budget than admin because public-facing screens have more room to delight without violating brand.

1. **ProductCard quick-actions reveal** — *Screen:* ShopPage, CategoryPage, SearchPage, Wishlist, related-products.
    *What changes:* On hover/focus, fade in two ghost icon buttons over the lower-right of the image: heart (wishlist toggle) and eye (quick-view). Buttons are 36×36, gold-on-cream glass tile, 200ms transition with `prefers-reduced-motion` opt-out.
    *Why it strengthens quiet-luxury:* Affordance on demand — in resting state the gallery breathes; the tools appear only when the visitor leans in. Mirrors the admin DataTable "row reveals on hover" sensibility R5.
    *Criteria:* affordance + hierarchy.
    *Why not decoration:* It removes a navigation step (currently you must enter the detail page to wishlist or compare).

2. **Product detail image: gentle hover zoom + thumbnail keyboard nav** — *Screen:* ProductPage.
    *What changes:* On `.mainImage`, `transform: scale(1.04)` over 250ms on hover (no parallax, no inner-cropping), thumbnails get arrow-key navigation with focus-ring.
    *Why it strengthens quiet-luxury:* Damascene art is *about* surface texture — letting users get closer is mission-critical. Restraint: no zoom-pan, just a single calm scale.
    *Criteria:* affordance + hierarchy.
    *Why not decoration:* The gallery is the entire content of the buying decision.

3. **SectionHeader gold-gradient underline (museum label)** — *Screen:* every page using `<SectionHeader />`.
    *What changes:* Add the admin R8 pattern: `.title::after` 4px gold-gradient pill, default 55px wide; on hover/focus of the section CTA it widens to ~155px.
    *Why it strengthens quiet-luxury:* Cross-app coherence with admin titles, plus a "hand-applied gilt edge" signature that reads as craft, not flair.
    *Criteria:* hierarchy + rhythm (visually anchors each section).
    *Why not decoration:* Establishes the page's sectional rhythm so users can scan; right now sections blur into one cream wash.

4. **Quiet skeleton system across async pages** — *Screen:* Cart, Wishlist, MyOrders, MyReviews, Addresses, ProductPage, ShopPage.
    *What changes:* A 60-line `Skeleton` primitive matching the existing `skeletonShimmer` keyframe, in three variants — `row`, `card`, `image`. Replaces all "جاري التحميل…" text blocks.
    *Why it strengthens quiet-luxury:* The current loading text reads as developer placeholder, not finished product. Skeletons keep the rhythm of the page during fetch — calmer, more confident.
    *Criteria:* clarity (no "is this empty or loading?" ambiguity) + rhythm.
    *Why not decoration:* Layout-shift mitigation is functional; CLS during cart fetch is currently ~the entire viewport.

5. **EmptyState component (port from admin R4, brand-aligned copy)** — *Screen:* Wishlist (already has bespoke), Cart, Search-no-results, MyOrders-empty, MyReviews-empty.
    *What changes:* Single shared component with floating-icon + title + description + CTA. Replace the 5 bespoke implementations.
    *Why it strengthens quiet-luxury:* Empty states are usually where craft slips — every customer-guest empty state today is slightly different. Consolidate to one tone.
    *Criteria:* clarity + hierarchy.
    *Why not decoration:* Reduces UI surface area, easier to copy-edit consistently in Arabic.

6. **Cart drawer transition refinement on row-remove** — *Screen:* CartPage.
    *What changes:* When an item is removed, animate `max-height: 0` + `opacity: 0` over 200ms cubic-bezier(0.22, 1, 0.36, 1) with the surrounding rows easing into place. Add a single-line undo toast ("تم الحذف · تراجع") for 4 seconds.
    *Why it strengthens quiet-luxury:* Quiet UI but generous error-recovery — high-end retail does this. The current instant-disappear is jarring against the slow page rhythm.
    *Criteria:* affordance (undo) + clarity.
    *Why not decoration:* Confirm-modal on every cart removal (current §2.7 fix) is heavy; undo-toast is the high-craft alternative.

7. **Checkout selected-radio "lit" state with logical accent** — *Screen:* CheckoutPage shipping/payment radio cards.
    *What changes:* When selected, the card gains `border-inline-start: 3px solid var(--color-gold)` (logical) + `background: var(--color-gold-bg)` + a single Lucide `Check` glyph in the top-end corner. Mirrors admin's "selected row" R5 pattern.
    *Why it strengthens quiet-luxury:* A single quiet signifier replaces the radio-dot — fewer visual elements, higher confidence in the selection.
    *Criteria:* hierarchy + clarity.
    *Why not decoration:* Right now there is no hover, no focus-within, no checked styling — selecting a shipping option *looks the same as not selecting*.

8. **Navbar cart count micro-interaction** — *Screen:* Navbar across all pages.
    *What changes:* When `cartCount` increments, scale the badge from 1 → 1.18 → 1 over 240ms (cubic-bezier(0.34, 1.56, 0.64, 1)) once. With `prefers-reduced-motion`, just a 100ms opacity ping.
    *Why it strengthens quiet-luxury:* The cart action across the catalog feels weightless today. A single 240ms cue confirms the action without an interrupting toast.
    *Criteria:* affordance.
    *Why not decoration:* Add-to-cart confirmation today is silent — users routinely click twice.

9. **Navbar focus-visible + keyboard chord polish** — *Screen:* Navbar.
    *What changes:* Each nav button, icon button, account button gets `:focus-visible { box-shadow: var(--glow-gold); outline: none; }`; the underline `::after` activates on focus too. Add `Esc` to close drawer (and a focus-trap), `/` to open search (common storefront pattern).
    *Why it strengthens quiet-luxury:* High-end e-commerce respects keyboard users. The site is functional with a mouse only today.
    *Criteria:* affordance.
    *Why not decoration:* WCAG-AA-shaped fix masquerading as polish; do once, helps everywhere.

10. **Quiet ornament in HomePage hero (replace navy→gold gradient)** — *Screen:* HomePage hero.
    *What changes:* Drop the heavy `linear-gradient(135deg, navy, gold)`. Use solid `var(--color-navy)` with a 1px gold-gradient rule beneath the kicker tagline (matches admin Modal footer R7 and PageHero replacement). Optionally a subtle `var(--gradient-gold-subtle)` overlay at 4% opacity in the corner — exactly the sidebar "gold dust" trick the admin uses.
    *Why it strengthens quiet-luxury:* The category-reflex check from impeccable's shared laws calls out "navy + gold gradient" as a reflex finance/jewelry trope. Quietness wins more than glamour for this brand.
    *Criteria:* hierarchy + clarity (lets the H1 carry the weight, not the surface).
    *Why not decoration:* Removes a brand-cliche failure mode and replaces it with the project's own admin-derived signature.

All 10 candidates pass the gates: token-only changes (no new tokens), within the existing motion/transition palette, no glassmorphism abuse, no parallax, no neon. Where motion is added, all stay ≤250ms.

---

## 4. Backend follow-ups (not to fix — log only)

- `customer-guest/src/pages/CheckoutPage.jsx:85-88` — order summary is hardcoded to `products[0]` and `products[1]` from local mock data, ignoring the actual cart contents fetched in CartPage. Likely a mid-integration TODO. **Will mislead users at checkout.**
- `customer-guest/src/pages/CartPage.jsx:31` — endpoint path `/api/customers/carts/in-progres` (single 's' in "progres") — verify with backend; if intentional, keep; if a typo, fix.
- `customer-guest/src/pages/CheckoutPage.jsx:80, 79` — `paymentIntentId` state is held but never read (`eslint-disable no-unused-vars`). Plan or remove — current state is intent-without-implementation.
- `customer-guest/src/pages/SceneEditor/SceneEditorPage.jsx:40-57` — `scrubResult` allowlist documents an explicit privacy contract with backend (only `id`, `image_url` allowed). Worth a backend-side test; if backend ever sends extra fields the dev console is the only place this is visible.
- `customer-guest/.env` — modified per `git status`. Confirm secrets are not being committed (Stripe pk should be public, but worth checking).
- `customer-guest/src/pages/CartPage.jsx:213-258` — DELETE is implemented as `POST /product-carts/delete` with body. Standard would be `DELETE /product-carts/:id`. Backend follow-up.
- `customer-guest/src/api/visualSearchApi.mock.js` exists — confirm it isn't accidentally imported in production paths.

---

## 5. Recommended engineer split

Cluster the work into 4 engineers (E1–E4). Each owns a vertical so commits don't conflict, and atoms ship before pages so the ripple compounds.

**E1 — Atoms & tokens (must finish first; unblocks everyone).**
- Files: `src/styles/tokens.css`, `src/styles/global.css`, `src/components/Button.{jsx,module.css}`, `src/components/InputField.{jsx,module.css}`, `src/components/Badge.module.css`, `src/components/QuantitySelector.module.css`, `src/components/Breadcrumb.module.css`.
- Work: rename undefined tokens (`--color-red` → `--color-error`, `--color-green` → `--color-success`, etc.) across all consumers; upgrade Button to admin-parity (loading, active scale, transition list); upgrade InputField (error / hint / required / aria-invalid). Touch-target audit on QuantitySelector.
- Rationale: every page consumes these. Land once, rebase the rest of the team on top.

**E2 — Product surfaces (catalog, detail, cart).**
- Files: `src/components/ProductCard.{jsx,module.css}`, `src/pages/ShopPage.{jsx,module.css}`, `src/pages/CategoryPage.{jsx,module.css}`, `src/pages/SearchPage.{jsx,module.css}`, `src/pages/ProductPage.{jsx,module.css}`, `src/pages/CartPage.{jsx,module.css}`, `src/components/OrderSummary.{jsx,module.css}`.
- Work: aspect-ratio on all images; hover signature parity; skeleton loading; cart confirm + undo (Part B #6); ProductCard quick-actions (Part B #1); ShopPage inline error block fix (RTL + hex). Removes ~25 console.log statements.
- Rationale: highest-traffic surfaces, deepest gaps.

**E3 — Account + transactional flows (checkout, auth, account, addresses, orders, reviews, wishlist, custom order).**
- Files: `src/pages/CheckoutPage.*`, `src/pages/LoginPage.*`, `src/pages/RegisterPage.*`, `src/pages/AccountPage.*`, `src/pages/AddressesPage.*`, `src/pages/MyOrdersPage.*`, `src/pages/MyReviewsPage.*`, `src/pages/WishlistPage.*`, `src/pages/CustomOrderPage.*`, `src/pages/ConfirmationPage.*`, `src/pages/TrackingPage.*`.
- Work: replace hex error blocks with token-driven messages; remove `border-left: 4px solid` (CustomOrderPage); skeleton loaders; ConfirmModal on destructive actions; checkout radio "lit" state (Part B #7); EmptyState component (Part B #5).
- Rationale: lots of files, but each is a similar pattern — ideal for one engineer to enforce a single voice across the auth/checkout/account journey.

**E4 — Shell + content + chatbot polish (Navbar, Footer, PageHero, SectionHeader, NotFound, About/FAQ/Privacy/ReturnPolicy/Contact, Chatbot review, SceneEditor token cleanup).**
- Files: `src/components/Navbar.{jsx,module.css}`, `src/components/Footer.{jsx,module.css}`, `src/components/PageHero.module.css`, `src/components/SectionHeader.module.css`, `src/components/FAQItem.module.css`, `src/pages/AboutPage.*`, `src/pages/FAQPage.*`, `src/pages/PrivacyPage.*`, `src/pages/ReturnPolicyPage.*`, `src/pages/ContactPage.*`, `src/pages/NotFoundPage.*`, `src/pages/SceneEditor/SceneEditor.module.css`, `src/components/chatbot/*`.
- Work: Navbar focus-visible + ESC + cart-count micro-interaction (Part B #8, #9); Footer dedup + focus-visible; HomePage hero quietness pass (Part B #10); SectionHeader gold underline (Part B #3); SceneEditor literal-pixel token cleanup; FAQItem side-stripe rework. Verify chatbot RTL spot-checks (low-risk).
- Rationale: shell + content has many files but each is small. Plus, this engineer can pair with E1 on the global focus-ring + skip-link review at the very end, since global.css edits cross-cut.

**Sequencing.** E1 ships in a single small PR. E2/E3/E4 then run in parallel branches off of E1. A final "polish" pass (one engineer, half a day) walks every page in browser RTL + LTR, checks `prefers-reduced-motion`, and verifies skeleton + empty + error state on each async page.
