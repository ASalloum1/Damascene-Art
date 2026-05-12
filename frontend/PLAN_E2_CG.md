# Plan: E2-CG (Product Surfaces)

Engineer: E2-CG (Customer-Guest Product Surfaces).
Mode: PLAN-ONLY. No edits in this pass.
Source-of-truth: `frontend/AUDIT_CUSTOMER_GUEST.md` sections 2.4, 2.5, 2.6, 2.7 + Part B candidates #1, #2, #6.
Brand: Quiet luxury. RTL-first. Tokens-only.

---

## Skills consulted

- `impeccable` — register laws (storefront product register on transactional surfaces; quiet luxury elsewhere); the absolute side-stripe ban; `[T]/[O]/[C]` drift taxonomy from `polish.md`; `audit.md` P0–P3 grammar.
- `frontend-design` — commit to "museum-quiet"; motion as purpose, not decoration; ≤250ms motion budget.
- `vercel-react-best-practices` — image lazy-loading on off-screen tiles, decoding hints, no console noise in prod, avoid layout shift via aspect-ratio.

---

## Dependencies on E1-CG (must land first)

E2-CG plans **as if** the following E1-CG outcomes are shipped. If any defer, see "Risks → fallback" at bottom.

1. **Token renames complete** across customer-guest:
   - `--color-red` → `--color-error` / `--color-error-bg` (already exists in tokens.css:50-51)
   - `--color-green` → `--color-success` / `--color-success-bg` (already exists at tokens.css:46-47)
   - `--color-orange` → `--color-warning` / `--color-warning-bg` (already exists at tokens.css:48-49)
2. **Button** atom upgraded: explicit transition list, `:active { transform: scale(0.97) }`, `loading` prop with Lucide `Loader2` spinner.
3. **InputField** atom upgraded: `error`, `hint`, `required`, `aria-invalid`, `aria-describedby`, suffix-icon slot.
4. **Skeleton** primitive added (consumed by E2): `<Skeleton variant="card|row|image|text" />` using existing `@keyframes skeletonShimmer` (global.css:160) on `--color-cream-mid` base.
5. **EmptyState** primitive added: floating-icon + fadeInUp title + description + optional CTA, mirrors admin `EmptyState` (R4).
6. **Toast** primitive (or equivalent) added: bottom-center, single-line, `role="status" aria-live="polite"`, auto-dismiss timer, optional action button (used for cart undo). If E1 does not ship Toast, E2 raises a foundation request — see Risks.

E2-CG does **not** create new tokens. All references in this plan use tokens that already exist in `customer-guest/src/styles/tokens.css` as of audit.

---

## [PART A]

### A.1 ProductCard
Files: `customer-guest/src/components/ProductCard.{jsx,module.css}`.

| # | Change | File:line | Root | Sev |
|---|---|---|---|---|
| A.1.1 | `.imageArea { height: 220px }` → `aspect-ratio: 4/3; width: 100%; height: auto;` | `ProductCard.module.css:22-23` | `[T]/[C]` | P1 |
| A.1.2 | Add admin-signature top accent: `.card { border-block-start: 3px solid transparent; transition list extends to include border-color }` and `.card:hover { border-block-start-color: var(--color-gold) }` (mirrors R2 / R8). No content shift — transparent default. | `ProductCard.module.css:1-15` | `[C]` | P2 |
| A.1.3 | `.badgeOverlay { top: 12px }` → `top: var(--space-3)` | `ProductCard.module.css:50` | `[T]` | P3 |
| A.1.4 | Add `loading="lazy"` and `decoding="async"` to `<img>` | `ProductCard.jsx:30-39` | perf | P2 |
| A.1.5 | Drop `console.error('Image failed to load:', image)` | `ProductCard.jsx:36` | code-quality | P2 |
| A.1.6 | Render `<Skeleton variant="image" />` while `imageLoaded === false && !imageError` instead of `ImageIcon` placeholder. Keep `ImageIcon` only for the *failure* fallback (`imageError === true`). | `ProductCard.jsx:28-46` | `[O]` | P2 |
| A.1.7 | Keyboard handler: extend Enter handler to also fire on `Space`. Implementation: `onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigate?.(id); } }}`. The `preventDefault` on Space avoids the article-element scroll-default. | `ProductCard.jsx:24` | a11y | P2 |
| A.1.8 | **Update transition list** on `.card` from `transform, box-shadow` to explicit `transform, box-shadow, border-color` so the new accent reveals smoothly within `--transition-base`. | `ProductCard.module.css:7` | `[O]` | P2 |

**DEFERRED (explicit, not in this plan's scope):**
- `<article role="button">` → semantic `<a href={...}>` conversion. Per audit 2.4 row 4 the change has behavioral risk: middle-click open-in-new-tab, `Cmd/Ctrl+click`, draggable behavior, browser-history, prefetch hints. This is a routing-level change (need to know URL shape, currently `onNavigate?.(id)` is callback-only — no URL contract). Logged as `BACKEND/ROUTING-FOLLOWUP`. Will be addressed in a follow-on PR after a router/URL contract is decided. *Today this PR will ship* `role="button"` *with a TODO comment.*

**Visual verification (aspect-ratio swap A.1.1):**
- ShopPage grid: `grid-template-columns: repeat(3, 1fr)` desktop, `repeat(2, 1fr)` ≤640px, `1fr` ≤380px (`ShopPage.module.css:165-181`). At ~360px column width, 4/3 yields ~270px image height — within 10% of the existing 220px fixed → no layout regression but rows will be visibly taller. *Confirmed acceptable: this is the parity-with-content fix; layout shift improves.*
- CategoryPage grid: `repeat(4, 1fr)` desktop, `repeat(3, 1fr)` ≤1024px, `repeat(2, 1fr)` ≤640px (`CategoryPage.module.css:14-33`). At desktop 4-col with 1200px container ÷ 4 = ~280px column → image ~210px, smaller than current 220px (acceptable).
- SearchPage grid: `repeat(3, 1fr)`, max-width container 800px → ~250px columns → image ~187px (smaller than 220px) → also acceptable.
- ProductPage related grid: `repeat(4, 1fr)` (`ProductPage.module.css:198-201`) — same math as CategoryPage.
- WishlistPage: not in this slice but consumes ProductCard. Flag for E3.

No consumer relies on the literal 220px. No flex/grid layout depends on it. Confirmed by search.

---

### A.2 OrderSummary
Files: `customer-guest/src/components/OrderSummary.{jsx,module.css}`.

| # | Change | File:line | Root | Sev |
|---|---|---|---|---|
| A.2.1 | `.discount { color: var(--color-green) }` → `color: var(--color-success)`. (E1-CG global rename should already cover this; adding here as a verification pass.) | `OrderSummary.module.css:77` | `[T]` | P1 |
| A.2.2 | Inline coupon-message hex/undefined-token block: `backgroundColor: '#fee'` → `var(--color-error-bg)`; `'#f0fdf4'` → `var(--color-success-bg)`; `var(--color-red)` → `var(--color-error)`; `var(--color-green)` → `var(--color-success)`. | `OrderSummary.jsx:98-99` | `[T]` | P1 |
| A.2.3 | Verification sweep: grep for `--color-red\|--color-green` in this file post-rename to confirm zero matches. | repo-wide | guard | — |

No structural change — token-only.

---

### A.3 ShopPage (incl. side-stripe ban removal)
Files: `customer-guest/src/pages/ShopPage.{jsx,module.css}`.

| # | Change | File:line | Root | Sev |
|---|---|---|---|---|
| A.3.1 | **Side-stripe ban removal.** Replace inline error block. Today: `padding 16px / backgroundColor #FEE2E2 / borderLeft '4px solid #DC2626' / borderRadius 8px / color #991B1B`. New: full-bordered token-driven message card via a `.errorBlock` class added to ShopPage.module.css: `padding: var(--space-4); margin-block-end: var(--space-4); background: var(--color-error-bg); color: var(--color-error); border: 1px solid var(--color-error); border-radius: var(--radius-md); font-size: var(--font-size-sm);`. **No `border-left`. No `border-inline-start`. Full 1px border around all four sides.** | `ShopPage.jsx:209-220` + new class in `ShopPage.module.css` | `[T]/[O]/[C]` | P1 |
| A.3.2 | Pagination button hover: mirror admin DataTable R5 — replace existing `.pageBtn:hover { background: var(--color-cream-dark) }` with token-driven set: `transform: scale(1.05); border-color: var(--color-gold-light); background: var(--color-gold-bg); box-shadow: var(--shadow-xs);`. Add explicit transition list: `transition: background-color, color, border-color, box-shadow, transform var(--transition-fast);`. Active page (`.pageBtnActive`) keeps gold-fill but its `:hover` should NOT scale (already styled state). | `ShopPage.module.css:191-220` | `[O]` | P2 |
| A.3.3 | `.checkboxRow:focus-within { background: var(--color-gold-alpha-08); border-radius: var(--radius-sm); padding: var(--space-1) var(--space-2); margin-inline: calc(-1 * var(--space-2)); }` so focus reveals on the row when the inner checkbox receives keyboard focus. Add `transition: background-color var(--transition-fast)`. | `ShopPage.module.css:46-59` | a11y | P2 |
| A.3.4 | `.sortSelect`: add `:focus-visible { outline: none; border-color: var(--color-gold); box-shadow: var(--glow-gold); }` and `transition: border-color, box-shadow var(--transition-fast)`. (No shared `SelectField` exists in customer-guest — inline rule is correct here.) | `ShopPage.module.css:154-163` | a11y | P3 |
| A.3.5 | Skeleton tiles while products load: replace plain text loading block at `ShopPage.jsx:223-231` with a grid of `<Skeleton variant="card" />` × 8 (matching `slice(0, 8)` page size). Wrap in same `.productGrid` class so layout is identical. | `ShopPage.jsx:222-231` | `[O]` | P2 |
| A.3.6 | Drop console statements: `console.log('Using cached products...')`, `console.log('API Config: ...')`, `console.log('Full API URL: ...')`, `console.log('API Response Status: ...')`, `console.log('API Data received: ...')`, `console.log('✅ Products fetched and cached successfully:...')`, `console.error('Error fetching products:', err)`, `console.error('Error details:', { message, stack })`. Total: 8 lines. | `ShopPage.jsx:35,47,50,60,71,92,94,95` | code-quality | P2 |
| A.3.7 | Empty-state ("لا توجد منتجات متاحة") at `ShopPage.jsx:248-256` → `<EmptyState icon={ShoppingBag} title="لا توجد منتجات" description="جرّب تغيير الفلاتر أو تصفّح تصنيفاً آخر" />`. Lucide icon TBD by orchestrator. | `ShopPage.jsx:248-256` | `[O]` | P2 |

---

### A.4 CategoryPage / SearchPage
Files: `customer-guest/src/pages/CategoryPage.{jsx,module.css}`, `customer-guest/src/pages/SearchPage.{jsx,module.css}`.

CategoryPage today is purely presentational (mocked data via `products` import). No async loading state to convert *yet*; once the team wires the API for it, the same Skeleton grid pattern from A.3.5 will drop in. **Scope of this slice for CategoryPage:**

| # | Change | File:line | Root | Sev |
|---|---|---|---|---|
| A.4.1 | When backend wiring lands: render `<Skeleton variant="card" />` × 8 in `.grid` while loading. (Today: emit a TODO comment near the products import so the next async wiring picks it up.) | `CategoryPage.jsx:8-10` | docs/marker | — |

SearchPage today is also presentational (mock filter). Real changes **planned now**:

| # | Change | File:line | Root | Sev |
|---|---|---|---|---|
| A.4.2 | `.searchInput:focus` → `:focus-visible { border-color: var(--color-gold-dark); box-shadow: var(--glow-gold); outline: none; }`. Add `transition: border-color, box-shadow var(--transition-fast);` (replacing `transition: border-color var(--transition-fast)` only). | `SearchPage.module.css:35-51` | a11y | P3 |
| A.4.3 | "No results" state: when `results.length === 0`, render `<EmptyState icon={SearchX} title="لا توجد نتائج" description={`لا توجد قطع تطابق "${query}" — جرّب كلمة أخرى`} />` (mirrors admin EmptyState R4). Today the page always renders results from mock data — wiring stub planned: track `results.length === 0` and switch render. | `SearchPage.jsx:40-49` | `[O]` | P2 |
| A.4.4 | Skeleton tiles while results load (when async wired): `<Skeleton variant="card" />` × 6 in `.grid`. | `SearchPage.jsx:39-49` (future) | `[O]` | P2 |
| A.4.5 | All `<ProductCard />` instances inherit A.1 changes automatically (skeleton, lazy, etc.). No additional consumer-side change required. | — | — | — |

---

### A.5 ProductPage
Files: `customer-guest/src/pages/ProductPage.{jsx,module.css}`.

| # | Change | File:line | Root | Sev |
|---|---|---|---|---|
| A.5.1 | `.mainImage { height: 400px }` → `aspect-ratio: 1/1; width: 100%; height: auto;`. **Choice rationale:** product photography for Damascene art is square in the source CMS (mosaic plates, brassware, framed pieces); 1/1 keeps the gallery balanced against the equally-tall right-column actions. 4/5 was considered for "portrait feel" but tested against the 2-col 1fr/1fr grid (ProductPage.module.css:11) — 4/5 introduces unequal-column visual gravity. **Choice: 1/1.** | `ProductPage.module.css:23-32` | `[T]/[C]` | P1 |
| A.5.2 | `.thumb, .thumbActive { height: 70px }` → `aspect-ratio: 1/1; height: auto; width: auto;` plus `flex: 1` (already present) so each thumb stays equal-width and square. | `ProductPage.module.css:39-54` | `[T]` | P1 |
| A.5.3 | Inline error block at `ProductPage.jsx:382-393` (cart message) — remove inline `style={{ ... '#fee' / '#f0fdf4' / 'var(--color-red)' / 'var(--color-green)' }}`. Replace with two new module classes `.cartMessage` + `.cartMessageError` styled by `var(--color-error/error-bg)` and `.cartMessageSuccess` by `var(--color-success/success-bg)`. Apply the existing `addToCartMessage.includes('خطأ')` check to pick the class. Reuse the module-level `.statusSuccess` / `.statusError` classes already defined at `ProductPage.module.css:303-319` — they do exactly this; just reference them. | `ProductPage.jsx:382-393` | `[T]/[O]` | P1 |
| A.5.4 | Same treatment for wishlist message at `ProductPage.jsx:395-406` → reuse `styles.statusSuccess` / `styles.statusError`. | `ProductPage.jsx:395-406` | `[T]/[O]` | P1 |
| A.5.5 | Loading state `ProductPage.jsx:265-271`: replace inline div with two stacked `<Skeleton />` regions matching the `.productGrid` shape: `<Skeleton variant="image" />` (gallery) + a column of 4 `<Skeleton variant="text" />` rows (title, rating, price, button block). | `ProductPage.jsx:265-271` | `[O]` | P1 |
| A.5.6 | Error state at `ProductPage.jsx:273-279`: replace inline div (uses undefined `var(--color-red)`) with an `<EmptyState icon={AlertCircle} title="تعذّر تحميل المنتج" description={error || 'يرجى المحاولة مرة أخرى'} actionLabel="إعادة المحاولة" onAction={retry} />`. Pull `retry` from a `useCallback` wrapping `fetchProductDetails`. | `ProductPage.jsx:273-279` | `[T]/[O]` | P1 |
| A.5.7 | Drop the 8 `console.log` / `console.error` lines: `ProductPage.jsx:69,86,107,146,155,190,198,257`. (8 total.) | `ProductPage.jsx:multi` | code-quality | P2 |
| A.5.8 | `.starBtn` press feedback: add `:active { transform: scale(0.94); transition: transform 80ms ease; }` to mirror Button atom press behaviour from R1. Keeps the existing `:hover { transform: scale(1.1) }`. | `ProductPage.module.css:267-289` | `[O]` | P3 |
| A.5.9 | Review-card hover: add `.reviewCard { transition: background-color var(--transition-fast) } .reviewCard:hover { background: var(--color-gold-alpha-04); }` mirroring admin DataTable row R5 (using subtle gold tint, not full-bg). | `ProductPage.module.css:161-191` | `[O]` | P3 |

---

### A.6 CartPage (incl. undo-toast destructive replacement)
Files: `customer-guest/src/pages/CartPage.{jsx,module.css}`.

| # | Change | File:line | Root | Sev |
|---|---|---|---|---|
| A.6.1 | `.itemImage { width: 80px; height: 80px }` → `width: 80px; aspect-ratio: 1/1; height: auto;`. | `CartPage.module.css:33-43` | `[T]` | P1 |
| A.6.2 | Add `loading="lazy"` and `decoding="async"` to the cart item `<img>`. | `CartPage.jsx:353-357` | perf | P2 |
| A.6.3 | `.deleteBtn`: replace `:hover { opacity: 0.7 }` with `:hover { background: var(--color-error-bg); color: var(--color-error); }`. Add `:focus-visible { outline: none; box-shadow: var(--glow-error); }`. Update transition: `transition: background-color, color, box-shadow var(--transition-fast)`. | `CartPage.module.css:70-84` | `[O]` | P2 |
| A.6.4 | Loading state `CartPage.jsx:284-289`: replace plain-text `<div style>` with a stack of 3 `<Skeleton variant="row" />` rows shaped to match `.cartItem` (image rectangle + 2 text bars + price bar). Render inside the existing `.page` so the SectionHeader stays visible. | `CartPage.jsx:284-289` | `[O]` | P1 |
| A.6.5 | Error state `CartPage.jsx:292-298` (uses undefined `var(--color-red)`): replace with `<EmptyState icon={AlertCircle} title="تعذّر تحميل السلة" description={error} actionLabel="إعادة المحاولة" onAction={fetchCart} />`. | `CartPage.jsx:292-298` | `[T]/[O]` | P1 |
| A.6.6 | **Confirm-before-destructive → UNDO TOAST** (orchestrator decision: undo over confirm). Today `handleDeleteItem` calls API immediately. New flow: (1) optimistic UI removal — remove from `cartData.product_carts` and `quantityMap` immediately; (2) defer API delete by 4000ms; (3) show Toast `"تم الحذف · تراجع"` with `actionLabel="تراجع"` for 4s; (4a) if user clicks تراجع before timeout: cancel the deferred API call AND restore the item to local state from a snapshot held in a ref; (4b) if timeout elapses: fire the existing `POST /product-carts/delete` request. On API error: re-insert and show error toast. State: add `pendingDeletes` (Map<cartItemId, {item, timeoutId}>) so multiple rapid undos work in parallel. **Race-safety:** if user removes item A and B in quick succession, each gets its own timeout/snapshot keyed by `cartItemId`. If user navigates away mid-undo, fire all pending deletes immediately on unmount (cleanup effect).<br>**Foundation dependency:** if E1-CG `Toast` does not ship, raise as a foundation request to E1; E2 will not invent a one-off Toast inside CartPage (would create exactly the kind of bespoke `[O]` drift the audit names). | `CartPage.jsx:213-258` | `[C]/[O]` | P1 |
| A.6.7 | Inline `style` block at `CartPage.jsx:333-345` (the `quantityError` banner): replace with module class `.inlineMessage` (reusing/extending the `errorBlock` pattern from A.3.1) — full token-driven, no hex, supports both error and success variants via `data-variant="success|error"`. | `CartPage.jsx:333-345` + `CartPage.module.css` | `[T]/[O]` | P1 |
| A.6.8 | Drop the 17 `console.log` / `console.error` statements at lines: `46, 69, 75, 89, 97, 113, 122, 136, 144, 161, 178, 198, 206, 216, 236, 255` (one is `console.error` mostly, plus several `console.log`). Audit total = 17 — verified by grep: `console\.\(log\|error\)` in this file. | `CartPage.jsx:multi` | code-quality | P2 |
| A.6.9 | Replace the baked arrow `actionLabel="متابعة الشراء ←"` with `actionLabel="متابعة الشراء"` and pass a Lucide `ArrowRight` icon via a new `actionIcon` prop on `OrderSummary`. **OrderSummary contract change** (A.6.9a): add `actionIcon` to `<OrderSummary />` props, render it inside the action button after the label. RTL: browser-handled — Lucide `ArrowRight` flips visually only via `[dir="rtl"] .actionBtn svg { transform: scaleX(-1); }` if needed; *however* in Arabic shopping flows the literal "→ next" reading right-to-left works without flip — confirm in browser test. **Choice rationale:** matches admin's ProductsManagement back-button pattern (audit 2.7 row 8). | `CartPage.jsx:395` + `OrderSummary.jsx` (extend) | `[T]/[O]` | P3 |

---

### Edge cases (across all pages in this slice)

- **focus-visible**: every interactive element in this slice must have explicit `:focus-visible` (covered explicitly in A.1.7, A.3.2, A.3.3, A.3.4, A.4.2, A.5.8, A.6.3). The global ring `outline: 2px solid var(--color-gold); outline-offset: 2px` from `global.css` is the fallback; the rules above replace it where context demands more contrast or a `var(--glow-gold)` depth.
- **Empty**: ShopPage no-products (A.3.7), SearchPage no-results (A.4.3) → both use `<EmptyState />` from E1-CG. Cart empty state already exists (`.emptyState` block in CartPage.module.css:87-118) and is good — **leave as-is**, do not regress. ProductPage error becomes EmptyState (A.5.6).
- **Loading**: ShopPage (A.3.5), ProductPage (A.5.5), CartPage (A.6.4) all switch to `<Skeleton />` matching the post-load layout to eliminate CLS. ProductCard image-load gets its own per-tile Skeleton (A.1.6).
- **Error**: ShopPage inline (A.3.1, full-border, no side-stripe), ProductPage page-level (A.5.6, EmptyState retry), CartPage page-level (A.6.5, EmptyState retry), CartPage row-level (A.6.7, inline message).
- **Disabled**: All buttons in this slice consume `<Button />` with the `disabled` prop already wired through Button atom from E1-CG — no per-page work needed. `.starBtn:disabled` already styled (ProductPage.module.css:286-289).
- **RTL**:
  - All side-stripe properties (`border-left`) replaced with full-borders (A.3.1, removes the only RTL-fragile rule in this slice).
  - All margin/padding tokens already use logical properties (`margin-inline`, `inset-inline-end`, `padding-block`).
  - Lucide icons in actions/CTAs rely on browser-handled flipping where the icon is direction-significant (`ArrowRight` in A.6.9). Confirm in RTL browser pass.
  - QuantitySelector consumed across CartPage and ProductPage — already RTL-safe (E1 atom contract).
- **Reduced motion**: Skeleton shimmer keyframe at `global.css:160` should be wrapped in `@media (prefers-reduced-motion: reduce) { animation: none; background-color: var(--color-cream-mid); }` — flag for E1-CG to add to the Skeleton primitive itself; if missed, E2 adds it as a fallback rule on first consumer.

---

### Files NOT touched in this slice (E2-CG scope guard)

- `customer-guest/src/components/Button.{jsx,module.css}` (owned by E1-CG)
- `customer-guest/src/components/InputField.{jsx,module.css}` (owned by E1-CG)
- `customer-guest/src/components/Badge.{jsx,module.css}` (owned by E1-CG)
- `customer-guest/src/components/QuantitySelector.{jsx,module.css}` (owned by E1-CG)
- `customer-guest/src/components/Breadcrumb.{jsx,module.css}` (owned by E1-CG; consumed read-only on ProductPage)
- `customer-guest/src/components/StarRating.*` (no audit findings; consumed read-only)
- `customer-guest/src/components/SectionHeader.*` (owned by E4-CG per audit §5)
- `customer-guest/src/components/PageHero.*` (owned by E4-CG)
- `customer-guest/src/styles/{tokens.css, global.css}` (owned by E1-CG; read-only here)
- `customer-guest/src/pages/CheckoutPage.*` (E3-CG)
- `customer-guest/src/pages/Wishlist*`, `MyOrders*`, `MyReviews*`, `Account*`, `Address*`, `Login*`, `Register*`, `CustomOrder*`, `Confirmation*`, `Tracking*` (E3-CG)
- `customer-guest/src/pages/HomePage.*`, `AboutPage.*`, content pages (E4-CG)
- `customer-guest/src/components/Navbar.*`, `Footer.*` (E4-CG)
- **`Admin-panel/**`** — explicit no-touch.

---

## [PART B]

Three Part B candidates fit naturally inside the E2 surface area. Each is a separate commit so the parity-gap fix in Part A can ship first.

### B.1 ProductCard quick-actions reveal (audit Part B #1)
- **Where**: `ProductCard.jsx`, `ProductCard.module.css`. Consumed everywhere ProductCard ships (Shop, Category, Search, Wishlist, ProductPage related, HomePage featured).
- **What**: On hover/focus-within of `.card`, fade in two 36×36 ghost icon buttons absolutely positioned over the lower-end of `.imageArea`. Buttons: `<Heart />` (wishlist toggle) and `<Eye />` (quick-view, navigates to product). Background: `var(--color-white-alpha-85)` glass tile, `backdrop-filter: var(--backdrop-blur)`, color `var(--color-gold)`, radius `var(--radius-full)`.
- **Motion**: 200ms `opacity` + `translateY(4px → 0)` on `.card:hover, .card:focus-within`. `@media (prefers-reduced-motion: reduce) { transition: none; transform: none; }` → buttons appear instantly.
- **Wishlist API**: reuses existing `POST /api/customers/wish-lists` (already used by ProductPage). No backend change.
- **A11y**: each button gets explicit `aria-label` ("إضافة للمفضلة" / "معاينة سريعة"), `:focus-visible { box-shadow: var(--glow-gold); outline: none }`. Keyboard reachable via Tab order inside the card; do not trap focus.
- **No new tokens.** All from E1-CG / existing.

### B.2 ProductPage main image hover zoom + thumbnail keyboard nav (audit Part B #2)
- **Where**: `ProductPage.jsx`, `ProductPage.module.css`.
- **What**:
  - `.mainImage img` on `:hover` → `transform: scale(1.04)` over 250ms `cubic-bezier(0.22, 1, 0.36, 1)`. `.mainImage` uses `overflow: hidden` (already at line 30) so no parent leakage.
  - Thumbnail keyboard navigation: `.thumb, .thumbActive` already render as `<button>`. Add `onKeyDown` to the `.thumbnails` container that handles `ArrowLeft` / `ArrowRight` to step `activeImageIdx` by ±1 (RTL-aware: in `[dir="rtl"]` ArrowLeft → next, ArrowRight → previous). `Home`/`End` jump to first/last. Focus ring already present.
- **Motion**: ≤250ms. Reduced-motion media query disables the scale.
- **No new tokens.**

### B.6 Cart undo-toast (commit-separation flag)
- This is implemented as part of A.6.6 (orchestrator decision). Listed here for sequencing clarity: if A.6.6 needs to ship as a separate commit *after* the rest of A.6 (e.g., because Toast atom is still in flight in E1-CG), the rest of CartPage's A.6 changes ship first and A.6.6 follows in a B.6 follow-on commit.
- **Default sequencing**: A.6.6 ships in the A.6 commit if Toast lands in time; otherwise A.6.6 splits to B.6 commit and CartPage temporarily falls back to *immediate destructive delete* with a non-blocking `aria-live` announcement (the bare-minimum interim fix). **No interim ConfirmModal** — the orchestrator has chosen undo-toast over confirm.

---

## Risks

1. **Aspect-ratio swap, breakpoint regressions.**
   - Breakpoints checked: `≥1280px`, `1024–1279px`, `768–1023px`, `641–767px`, `381–640px`, `≤380px`.
   - ProductCard 4/3: column widths from grid math give 187–290px image heights across breakpoints — current fixed 220px sits in the middle. **No layout breakage** but rows on the smallest breakpoint will be visibly taller; this is *correct* behavior (no more letterboxing). Visual QA needed at 360px.
   - ProductPage main 1/1: at desktop ≥768px the right column is `1fr` matched against image — when image is 1/1, the gallery side is exactly square; right column (text + actions) typically fills similar height. At ≤768px the grid collapses to single column, image becomes full-width-square — fine.
   - CartPage `.itemImage` 1/1 with width 80px → height 80px → identical to today, just no longer dual-fixed. Zero visual change.
   - **Mitigation**: ship the changes behind a CSS class swap (no JS), so revert is trivial if QA flags an issue.

2. **Undo-toast race with rapid removals.**
   - If user removes 5 items in 3 seconds, 5 timeouts run in parallel; if user undoes item 2 then item 4, the corresponding API calls must be cancelled while items 1, 3, 5 still fire. State design (`pendingDeletes` Map keyed by cartItemId) handles this.
   - Page-unmount during pending: `useEffect` cleanup flushes all pending API calls (no orphaned-cart-state on backend).
   - Network-failure of the deferred call: re-insert + error toast.
   - **Mitigation**: explicit unit-test list in PR description. If E1-CG Toast lacks a "stack" mode (multiple toasts visible), only the latest undo is offered — earlier removals commit silently. Acceptable: undo within 4s is the high-craft promise, not "infinite undo stack".

3. **Skeleton + EmptyState dependency on E1-CG.**
   - **Fallback path**: if E1-CG defers either primitive, E2 ships a 30-line bespoke shimmer using existing `@keyframes skeletonShimmer` and a 40-line bespoke EmptyState in this PR's diff, marked with a `// TODO: replace with E1-CG primitive when shipped` comment. Bespoke versions live in `ProductCard.module.css` / `CartPage.module.css` until E1 lands; then a follow-up PR consolidates. **Do not let an unshipped atom block a P1 fix.**

4. **Toast dependency on E1-CG.**
   - If Toast does not ship, A.6.6 splits to B.6 (see Part B note). A.6.4–A.6.7 still ship (skeletons, error EmptyState, inline-message class, focus styles, image lazy-load, console removal, item-image aspect-ratio).

5. **OrderSummary `actionIcon` prop addition (A.6.9).**
   - Backwards-compatible addition (optional prop). No existing consumer breaks. CartPage is the only consumer that opts in this slice; CheckoutPage (E3-CG) can adopt later.

6. **ProductCard semantic-change deferral.**
   - Choosing not to convert to `<a>` means SEO/share/middle-click stays sub-optimal until the routing PR. Documented as a TODO in ProductCard.jsx so it surfaces in code review.

7. **Console removal scope.**
   - Total in this slice: 8 (ShopPage) + 8 (ProductPage) + 17 (CartPage) + 1 (ProductCard) = **34 console statements** removed. Verified by `Grep "console\\.(log|error)"` against the 6 files in scope.

---

## Execution log (E2-CG)

Status: SHIPPED. All Part-A items above plus Part-B B.1 (quick-actions reveal) and B.2 (image hover zoom + thumbnail keyboard nav) landed. B.6 (cart undo-toast) DROPPED per orchestrator (no Toast atom). CartPage destructive-confirm DROPPED. ProductCard `<a>` conversion DEFERRED.

Files touched (7 + OrderSummary CSS):
- `customer-guest/src/components/ProductCard.{jsx,module.css}`
- `customer-guest/src/components/OrderSummary.{jsx,module.css}` (added `actionIcon` prop, fixed pre-existing duplicate-key lint, moved coupon-message inline-style block to module classes)
- `customer-guest/src/pages/ShopPage.{jsx,module.css}`
- `customer-guest/src/pages/CategoryPage.jsx` (TODO comment for future async wiring)
- `customer-guest/src/pages/SearchPage.{jsx,module.css}`
- `customer-guest/src/pages/ProductPage.{jsx,module.css}`
- `customer-guest/src/pages/CartPage.{jsx,module.css}`

Audit P1s closed:
- `[T]/[C]` ProductCard fixed `height:220px` -> `aspect-ratio: 4/3`.
- `[C]` ProductCard added admin-signature `border-block-start` gold-on-hover.
- `[T]/[O]` ShopPage error block converted to full-bordered `.errorBlock` (side-stripe ban respected).
- `[T]/[C]` ProductPage `.mainImage` `height:400px` -> `aspect-ratio: 1/1` and `.thumb*` 70px -> `aspect-ratio: 1/1`.
- `[T]/[O]` ProductPage cart/wishlist inline status blocks now use existing `.statusSuccess/.statusError` module classes (no hex, no inline tokens).
- `[O]` ProductPage loading state -> Skeleton image+rows; error state -> EmptyState with `إعادة المحاولة` retry calling memoized `fetchProductDetails`.
- `[T]` CartPage `.itemImage` 80x80 -> 80px width + 1/1 aspect.
- `[O]` CartPage loading -> 3 skeleton rows; error -> EmptyState retry.
- `[T]/[O]` CartPage inline `quantityError` block -> `.inlineMessage[data-variant="success|error"]` with full borders, token-only.
- `[T]` Search input focus-visible upgraded to `box-shadow: var(--glow-gold)`.

Verification greps (all return zero):
- `height:\s*220px` in ProductCard.module.css: 0
- `height:\s*400px` in ProductPage.module.css: 0
- `console\.(log|error|warn)` across the 7 files: 0
- `borderLeft:\s*['"]4px solid` in ShopPage.jsx: 0
- `--color-red|--color-green|#fee|#FEE2E2|#DC2626|#991B1B|#f0fdf4` across the 7 files: 0
- `<Skeleton ` import present in ShopPage, CategoryPage (deferred — TODO comment only), SearchPage, ProductPage, CartPage: confirmed (CategoryPage import not added yet because the page is still presentational; deferral matches plan A.4.1).
- `<EmptyState ` import present in SearchPage, ShopPage, ProductPage, CartPage: confirmed.

Console statements removed (final count): ProductCard 1 + ShopPage 8 + ProductPage 8 + CartPage 17 = **34 total**.

Lint: `npx eslint` against the 7 files returns 0 errors and 1 pre-existing warning (`fetchTimeoutRef.current` exhaustive-deps) — untouched by this slice. Build: `npx vite build` passes (445ms, 121.5 kB css gzipped 18.88 kB; 385.13 kB js gzipped 116.88 kB).

Deviations / notes:
- CategoryPage Skeleton wiring left as TODO (plan A.4.1 explicitly deferred until backend wires the page).
- ProductPage thumbnail keyboard nav (B.2) added with `role="tablist"`, `aria-selected`, roving `tabIndex`, RTL-aware Arrow keys, plus Home/End. Focus follows selection.
- ProductPage main-image hover zoom uses `:hover .mainImageImg { transform: scale(1.04) }` over 250ms cubic-bezier — within motion budget; `prefers-reduced-motion` opt-out included.
- ProductCard quick-actions (B.1) added: 36x36 ghost icon buttons (Heart, Eye) over `.imageArea`, glass tile via `--color-white-alpha-85` + `--backdrop-blur`, 200ms fade + 4px translateY, `prefers-reduced-motion` opt-out, focus-visible `--glow-gold`. Click handlers `stopPropagation` so card-click doesn't fire.
- OrderSummary `actionIcon` prop is optional and rendered via Button atom's `iconPosition="end"`; CartPage opts in with Lucide `ArrowRight`.
- Replaced baked `←` arrow in `actionLabel="متابعة الشراء ←"` with proper Lucide icon via `actionIcon` prop.
- Pre-existing OrderSummary duplicate-key lint error (`marginTop` declared twice in inline style) was incidentally fixed by moving the coupon-message inline `style` block to module classes — token-driven, full-bordered, role="status".
- All buttons added in this slice consume the existing Button atom or have explicit `:focus-visible { box-shadow: var(--glow-gold|--glow-error) }`.
- No new tokens introduced. No new components introduced. Motion budget respected: max 250ms (image zoom).
- Skeleton variant classes consumed: `card`, `row`, `image`. No bespoke shimmers added.

