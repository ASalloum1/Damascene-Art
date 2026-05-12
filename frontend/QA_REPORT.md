# QA Review Report

Auditor: QA-REVIEWER (read-only). Source-of-truth: execution logs in `PLAN_E*.md`,
audits in `AUDIT_STORE_MANAGER.md` and `AUDIT_CUSTOMER_GUEST.md`.

## Admin-panel integrity

`git status frontend/Admin-panel/` -> "nothing to commit, working tree clean".

**PASS.** Zero modifications under `frontend/Admin-panel/`. The read-only floor
held throughout E1–E5 across both apps. Verified separately at the start of
this audit.

---

## Store-Manager-Dashboard

Touched pages per execution logs (E1-SM/E2-SM/E3-SM/E4-SM/E5-SM):

| Page | hover | focus-visible | empty | error | loading | RTL | brand | verdict |
|---|---|---|---|---|---|---|---|---|
| DashboardPage | yes (`Dashboard.module.css` `.productRow:hover`, `/ui/StatCard` reveal) | global `:focus-visible` + `/ui/DataTable`/`/ui/StatCard` rings | `/ui/DataTable` ships empty copy | static-mock (n/a) | static-mock (n/a) | logical (`margin-block-end`, no left/right) | tokens only; gradients via `var(--gradient-gold)` | PASS |
| ProductsPage | yes (`.productCard:hover .cardImage scale(1.04)`, `/ui/Button` variants) | `.viewToggle` focus-visible removed in favor of `/ui/Button` defaults; `.cardBadge inset-inline-end` | `/ui/DataTable` empty | inline `/ui/Toast` errors | grid-state managed | logical (`inset-inline-end`) | no `#d4af37`, no `transition: all` | PASS |
| OrdersPage | yes (`/ui/DataTable` rows, modal `Timeline`) | `/ui/DataTable` rings | `/ui/DataTable` empty + EMPTY_SELECTION removed | `/ui/Toast` | `/ui/DataTable` skeleton | logical (`border-block-end`/`block-start`, `margin-inline`) | tokens only | PASS |
| InventoryPage | yes (`/ui/DataTable`, `.sectionCard:hover` reveals 3px gold) | global + `/ui/DataTable`/`/ui/Button` rings | `/ui/DataTable` empty | mock-only (n/a) | mock-only (n/a) | logical (`border-block-start`, `padding-block`) | red escalation via `--color-red-bg`, no neon | PASS |
| ReportsPage | yes (KPI cards via `/ui/StatCard`) | `/ui/StatCard` + global rings | `/ui/DataTable` empty | toast | static (`--color-text-secondary`) | logical | trend chip via `/ui/StatCard.trend*` (token-only) | PASS |
| MessagesPage (rebuild) | yes (`.messageItem:hover`, `.messageItemActive` shimmer) | `.messageItem`+global, `/ui/Button`, `/ui/SearchInput`, `/ui/TextArea` | `/ui/EmptyState` (`.emptyList`, `.detailEmpty`) | toast on send-empty | mock (n/a) | logical (`inset-inline-*` per admin parity) | no `min-height` animation, motion <=300ms | PASS |
| NotificationsPage | yes (`.notifItem:hover translateX(-4px)+glow-gold`, `.notifIconCircle scale(1.1)`) | `.notifItem:focus-visible` (gold ring) | `/ui/EmptyState` | mock (n/a) | mock (n/a) | logical (`border-inline-start`, `border-block-end`) | `--item-index`-driven stagger, all <=150ms | PASS |
| ReviewsPage | yes (`.reviewCard:hover` reveals stripe; `/ui/Button` variants) | `/ui/Button` rings + global | `/ui/EmptyState` (no current consumers but wired) | toast | mock (n/a) | logical (`border-inline-*`) | side-stripe removed from `.replyInfoBlock`, text-shadow reduced to alpha-15, entrance 240ms | PASS |
| ProfilePage | yes (`.profileHeader:hover` border-block-start gold + shadow-card-hover; `.avatarCircle:hover scale(1.05)`; `.profileName::after` width 32->90px) | `.eyeBtn:focus-visible` gold outline; `.uploadAvatar:focus-within` gold ring | n/a | inline error class | n/a | logical (`border-block-start/end`, `padding-block-start`, `margin-block-start`) | zero `#d4af37` (verified `grep`), all colors via tokens | PASS |
| Sidebar (chrome) | yes (`.navItem:hover` accent reveal) | `.navItem:focus-visible` + `.toggleBtn:focus-visible` inset gold ring | n/a | n/a | n/a | `border-inline-end`, `padding-inline-start`, `inset-block-end` | live badge tokens, motion <250ms | PASS |
| Header (chrome) | yes (`.iconBtn:hover`, `.userChip:hover`) | `.mobileMenuBtn`/`.iconBtn`/`.userChip:focus-visible` glow-gold | n/a | n/a | n/a | `inset-inline-end`, `inset-block-end`, `padding-inline` | `::after` gradient bar at 0.5 opacity (admin parity); page title kept (orchestrator reversal) | PASS-WITH-NOTES (page-title still duplicated with pages — orchestrator-deferred) |

### Resolved P1s (cite audit row)

- **2.1 Tokens** — `--font-weight-*`, `--font-size-tiny`, `--space-10/12/16` added (E1-SM).
- **2.2 DashboardPage** inline-style purge + legacy primitives swap to `/ui/StatCard`, `/ui/DataTable`, `/ui/MiniBar`, `/ui/Badge`; `.viewAllLink` focus-visible inherited via global; wrong gold `#c5a059` purged (E3-SM).
- **2.5 InventoryPage** rebuilt on `/ui/StatCard`+`/ui/DataTable`+`/ui/Button`; `B.3` low-stock escalation via `.qtyCritical/.qtyLow` + AlertTriangle icon + section glow (E3-SM).
- **2.6 ReportsPage** KPI band switched to `/ui/StatCard` with Lucide icons + B.2 trend chip on revenue tile (E3-SM).
- **2.7 MessagesPage** 2-pane IA rebuild mirroring admin Messages.jsx 1:1 — sidebar list + detail pane + reply via `/ui/TextArea`; `min-height` animation removed (E5-SM).
- **2.8 NotificationsPage** `<div role=listitem>` → `<button type=button role=listitem>`, `:focus-visible` ring, hover lift `translateX(-4px)+glow-gold`, `--item-index` stagger, icon circle scale-on-hover (E5-SM).
- **2.9 ReviewsPage** legacy primitives → `/ui/StatCard`, `/ui/Button`, `/ui/Badge`, `/ui/Modal`, `/ui/InputField`, `/ui/TextArea`; side-stripe on `.replyInfoBlock` removed; text-shadow tamed; entrance 420ms→240ms (E5-SM).
- **2.10 ProfilePage** full token rewrite — every `#d4af37`/`#1a1a1a`/`#8b7355` purged; logical-property sweep (`border-block-start/end`, `padding-block-start`, `margin-block-start`); `.eyeBtn`/`.uploadAvatar` focus-visible; strength-bar inline-style array → CSS classes; `.avatarCircle:hover scale(1.05)` + name-underline 32→90px on header hover (E4-SM).
- **2.11 Sidebar** `border-left`/`padding-left` → `border-inline-end`/`padding-inline-start`; `.navItem`+`.toggleBtn` focus-visible; live badge prop + render; `.bottom: -1px` → `inset-block-end` (E2-SM).
- **2.12 Header** raw padding tokenized; gold-line via `::after` pseudo-gradient (admin parity); badge tokenized (`inset-block-start`, `inset-inline-end`, `min-width 16px`); `.mobileMenuBtn`/`.iconBtn`/`.userChip:focus-visible` (E2-SM).
- **2.4 OrdersPage** logical-property sweep on `.sectionTitle`, `.tableHeader`, `.tableRow`, `.totalRow`; bleed margin tokenized; fake `selectable` removed; B.6 4-step `Timeline` in modal (E5-SM).
- **2.3 ProductsPage** `.cardBadge right` → `inset-inline-end`; 4 native `<button>` → `/ui/Button` (back, view-toggle×2, add); B.7 cardImage `scale(1.04)` on hover with `prefers-reduced-motion` opt-out (E4-SM).

### Deferred P1s (orchestrator-approved)

- **Header page-title removal** (audit 2.12 row 4) — Header still renders `<h1>` for the active page. DashboardPage and ProfilePage continue to rely on Header for their title. Documented in PLAN_E2_SM as orchestrator reversal. Accepted.

### Open concerns

- **`/ui/Button.module.css` lacks an explicit `:focus-visible` rule.** Today the global `:focus-visible { outline: 2px solid var(--color-wood-mid); }` in `styles/global.css:110` covers Button-rendered controls. Acceptable but a follow-up Button-hardening pass would centralize this. Flagged in PLAN_E4_SM Risks.
- **MarketingScenePage** (`store-manager-dashboard/src/pages/MarketingScenePage.module.css`) carries 50+ raw hex literals (e.g. `#FFF`, `#8B2A1F`, `#1F7C46`, `#1F5F8F`). The audit (`AUDIT_STORE_MANAGER.md` line 36) explicitly flagged this file as byte-identical with admin's and out-of-scope. No regression introduced; flagged for future shared-MarketingScene polish PR.
- **B.6 Timeline keyframes ~300ms entrance** (`fadeInUp 0.35s ease-out` inherited from admin's verbatim `Timeline.module.css`). Per orchestrator guidance, entrance animations of 300ms inherited from admin are acceptable.

---

## Customer-Guest

Touched pages per execution logs (E1-CG/E2-CG/E3-CG/E4-CG):

| Page | hover | focus-visible | empty | error | loading | RTL | brand | verdict |
|---|---|---|---|---|---|---|---|---|
| HomePage | yes (`PageHero`, `SectionHeader` underlines) | global + `Button`/`Navbar` rings | static (n/a) | static (n/a) | static (n/a) | logical (`gap` + `inset-block-start` ornament) | `#111528` -> `var(--color-navy-deep)`, hero gradient swapped to solid navy | PASS |
| ShopPage | yes (`.checkboxRow:focus-within`, `ProductCard`, `.pageBtn:hover scale 1.05`) | `:focus-visible` per CSS module + ProductCard | `<EmptyState>` | full-bordered `.errorBlock` (no `border-left:4px`) | `<Skeleton variant="card">` | logical (no left/right; full borders only) | tokens only; no `#FEE2E2` etc. | PASS |
| CategoryPage | inherits ProductCard | inherits ProductCard | TODO comment for future async (per plan) | inherits | inherits | inherits | inherits | PASS |
| ProductPage | yes (`.mainImage:hover scale(1.04)`, `.thumb`, `.starBtn:hover scale 1.1` + `:active scale 0.94`, `.reviewCard:hover`) | `.starBtn`/`.thumb`/`.fav:focus-visible` | `<EmptyState>` retry on error | reuses `.statusSuccess`/`.statusError` module classes (no hex) | `<Skeleton>` image + 4 row stack | logical (`aspect-ratio` replaces fixed heights) | tokens only | PASS |
| CartPage | yes (`.deleteBtn:hover` error-bg) | `.deleteBtn:focus-visible glow-error` | existing `.emptyState` | `<EmptyState>` retry | 3-row `<Skeleton>` matching cartItem layout | logical (`margin-inline`, `inset-inline-end`) | undo-toast deferred; instant delete kept (orchestrator) | PASS-WITH-NOTES (cart confirm-modal deferred per orchestrator) |
| CheckoutPage | yes (`.radioCard:hover`, `:has(input:checked)` lit state) | `.radioCard:focus-within` glow-gold | new-address-only flow | per-field `<InputField error>` + page-level `formError` | `<Skeleton variant="row" count={3}>` | logical (`border-inline-start` for selected radio) | Stripe `colorPrimary` reads `--color-gold` at runtime | PASS |
| ConfirmationPage | static | n/a | n/a | n/a | n/a | logical | `--color-success` token | PASS |
| LoginPage | yes (`.forgotLink`, `.registerBtn`, `.socialBtn`) | `:focus-visible glow-gold` on each | n/a | `.errorMessage` tokenized + 6-stop shake + reduced-motion guard | text-swap `disabled` | logical | hex `#fee/#f99/#c33` purged | PASS |
| RegisterPage | yes (`.loginBtn`) | `:focus-visible glow-gold` | n/a | tokenized `.errorMessage` + reduced-motion guard | text-swap | logical | hex purged | PASS |
| AccountPage | yes (`.statCard:hover translateY(-3px)`, `.orderRow:hover`, `.trackBtn:hover`) | `.statCard`/`.trackBtn:focus-visible` | per-stat null fallback | n/a (placeholder) | `.skeleton` for stat counts (existing class consumed) | logical (`border-inline-start`) | tokens only | PASS |
| AddressesPage | yes (`.deleteBtn:hover`) | `.deleteBtn:focus-visible glow-error` | `<EmptyState icon=MapPin>` | `<EmptyState>` if catastrophic; `.errorMsg` per-field | `<Skeleton variant="row" count={3}>` | logical | dead `, #c0392b` fallbacks removed | PASS-WITH-NOTES (address confirm-modal deferred per orchestrator) |
| MyOrdersPage | yes (`.item:hover` gold-bg + `border-inline-start` accent) | `:focus-within` parity | `<EmptyState icon=Package>` | `.errorMsg` | `<Skeleton variant="row" count={4}>` | logical | tokens only | PASS |
| MyReviewsPage | yes | `.actionBtn`/`.actionBtnDanger:focus-visible` | `<EmptyState icon=Star>` | `.errorMsg` | `<Skeleton variant="card" count={3}>` | logical | tokens only | PASS |
| WishlistPage | yes (heart-toggle inherits Button) | inherits Button | `<EmptyState icon=Heart>` | `<EmptyState>` retry | 6-card skeleton grid | logical (grid is direction-neutral) | `--color-red` → `--color-error` | PASS |
| CustomOrderPage | yes (`.uploadZone:focus-visible glow-gold`) | `.uploadZone` keyboard-activatable + ring | n/a | per-field `<InputField error>` + `.messageBox` | `disabled={isLoading}` flow | logical | `border-left: 4px` removed; full bordered `.messageBox` | PASS |
| ContactPage | yes | per-field `<InputField error>` + page banners | n/a | `.errorMessage` defined (closes latent bug) + `.successMessage` | n/a | logical | tokens only | PASS |
| TrackingPage / TrackingStep | static | static | static | static | static | logical | `--color-green` → `--color-success` | PASS |
| NotFoundPage | yes (Button atoms) | Button atoms | n/a | n/a | n/a | logical | `font-size: 72px` → `clamp(56px,8vw,96px)` | PASS |
| Navbar (chrome) | yes (`.navBtn::after`, `.iconBtn:hover`) | `.navBtn`/`.iconBtn`/`.accountBtn`/`.drawerClose`/`.drawerNavBtn:focus-visible glow-gold`, focus-trap on drawer, ESC, `/` chord | drawer empty (n/a) | n/a | n/a | logical (`inset-inline-end` cart badge) | cart-bump 240ms reduced-motion guard, `99+` clamp | PASS |
| Footer (chrome) | yes (`.colLink:hover`) | `.colLink:focus-visible` outline | n/a | n/a | n/a | logical (no left/right) | duplicates removed | PASS |
| SectionHeader / PageHero / FAQItem / Breadcrumb / QuantitySelector | yes | added per component (`.btn:focus-visible inset gold`, `.link:focus-visible`) | n/a | n/a | n/a | logical | side-stripe removed (FAQItem); navy+gold gradient → solid navy (PageHero) | PASS |
| SceneEditor + HistoryStrip | yes (existing tabBtn/resultAction patterns) | 9 focus-visible rules in module css; HistoryStrip roving tabindex + arrow-key nav | dedicated empty/error/loading already shipped | shipped | shipped | logical | `transition: all` purged; tokens; reduced-motion guard intact | PASS |

### Resolved P1s (cite audit row)

- **2.1 Foundation** — `--color-red`/`--color-green`/`--color-orange` consumer renames to `--color-success/--color-error/--color-warning` across 8 files; `--color-white-alpha-70` defined; `border-left: 4px solid` (CustomOrderPage, ShopPage inline) removed; dead hex fallbacks purged (E1-CG).
- **2.2 Button + InputField atoms** — `transition: all` → discrete property list; `:active scale(0.97)` for primary/danger; `loading` prop with Lucide `Loader2`; InputField gains `error`/`hint`/`required`/`aria-invalid`/`aria-describedby`/`role="alert"`/6-stop shake (E1-CG).
- **2.3 Navbar** — focus-visible per element; `cartBadge` tokenized (`min-width`, `padding-inline`, `99+` clamp); `--backdrop-blur` token used; drawer focus-trap + ESC + cart-bump micro-interaction + `/` chord (E4-CG).
- **2.4 ProductCard** — `height: 220px` → `aspect-ratio: 4/3`; `border-block-start: 3px solid transparent → gold` admin signature; image skeleton + `loading="lazy"`; quick-actions reveal (Heart/Eye on hover, B.1) (E2-CG).
- **2.5 ShopPage / SearchPage** — pagination admin-parity hover (`scale 1.05`); `<EmptyState>` for no-results; `<Skeleton>` tiles; `.checkboxRow:focus-within` (E2-CG).
- **2.6 ProductPage** — `.mainImage`/`.thumb` `aspect-ratio: 1/1`; inline hex error/success blocks → `.statusSuccess/.statusError`; `<Skeleton>` loading + `<EmptyState>` retry; 8 console statements removed; B.2 hover-zoom + thumbnail keyboard nav (E2-CG).
- **2.7 CartPage** — `aspect-ratio` on item image; `.deleteBtn:hover/:focus-visible` (error-bg + glow-error); 3-row Skeleton; `<EmptyState>` retry; `.inlineMessage` data-variant block; 17 console statements removed; `actionLabel` arrow → Lucide icon (E2-CG).
- **2.8 CheckoutPage** — `.radioCard` lit-state via `:has(input:checked) + .radioCardChecked` fallback; per-field error wiring; `.inlineForm` dashed→solid; Stripe `colorPrimary` runtime read (E3-CG).
- **2.9 LoginPage / RegisterPage** — focus-visible on all primary tab targets; `.rememberLabel { min-height: 44px }`; tokenized `.errorMessage` + reduced-motion guard (E3-CG).
- **2.10 Account / Addresses / MyOrders / MyReviews / Wishlist** — admin StatCard signature on `.statCard`; admin DataTable row hover on `.orderRow`/`.item`; `<Skeleton>` + `<EmptyState>` adoption everywhere; `.deleteBtn:focus-visible glow-error`; per-field validation; heart-toggle remove on Wishlist (E3-CG).
- **2.13 Footer / SectionHeader / Breadcrumb / Badge / Quantity / NotFound / FAQItem / PageHero** — all addressed (focus-visible per element, gold underline R8 on SectionHeader, FAQItem side-stripe removed, QuantitySelector 32→40px touch target, navy+gold gradient → solid navy, NotFound clamp font-size, Footer duplicates removed) (E4-CG).
- **2.14 Loading systemic** — `<Skeleton>` primitive shipped (E1-CG B.1) and adopted across 7 pages (CartPage, WishlistPage, MyOrdersPage, MyReviewsPage, AddressesPage, ProductPage, ShopPage). All `جاري التحميل…` text blocks replaced (one residual is an `aria-label` on AccountPage's existing `.skeleton` element — correct usage).

### Deferred P1s (orchestrator-approved)

- **CartPage destructive-confirm / undo-toast** (audit 2.7 row 5) — Cart deletion remains immediate. Toast atom not shipped; orchestrator dropped both the confirm-modal and the undo-toast (PLAN_E2_CG). Accepted.
- **AddressesPage destructive-confirm** (audit 2.10 row 3) — `.deleteBtn` issues immediate destructive call. ConfirmModal not ported (orchestrator declined the foundation request) (PLAN_E3_CG §Orchestrator deviations). Accepted.
- **ProductCard semantic conversion to `<a>`** (audit 2.4 row 5) — kept as `<article role=button>` with TODO marker for routing PR (PLAN_E2_CG Risks #6). Accepted.
- **Toast atom** (referenced by audit 2.7 row 6 / B.6) — not shipped; cart undo path collapsed to immediate delete (PLAN_E2_CG). Accepted.
- **Font-weight tokens in customer-guest** (PLAN_E1_CG Risks #3) — `--font-weight-bold/medium` not added; literal `700` ships. Accepted.

### Open concerns

- **`CategoryCard.module.css:9`** still uses `transition: all var(--transition-base)` — minor drift, untouched by E1–E4 because CategoryCard wasn't in any plan's scope. P3 polish; not blocking.
- **CategoryCard** uses `margin-bottom`/`margin-top` (lines 30, 44) — these are block-axis properties (always block-axis under any direction), so RTL-safe. Logical equivalents (`margin-block-end/start`) would be hygienic but not load-bearing.
- **`InputField.module.css:23` keeps `direction: rtl`** — flagged as a P3 in audit 2.2; intentional per E1-CG plan to match the customer-guest "RTL-by-default field" contract. Inconsistency with chatbot drawer remains documented but not regression.

---

## Cross-cutting concerns

- **`/ui/` design-system primitives** in store-manager are byte-identical with admin (verified by audit) and inherit admin's focus-visible/hover behaviors. They do not declare `:focus-visible` per-element in module CSS — coverage is via the global rule in `styles/global.css:110`. Same pattern in admin; not a regression.
- **No raw `#d4af37`** anywhere in store-manager or customer-guest source. `grep` returned zero matches in both apps.
- **No `border-left: 4px solid <gold>` side-stripe accents** anywhere; `grep` returned zero across both apps.
- **`transition: all`** — zero in store-manager source; one residual in `customer-guest/src/components/CategoryCard.module.css:9`. Pre-existing, out of audit scope.
- **No physical-axis `border-left/right` / `padding-left/right` / `margin-left/right`** in `src/` of either app. RTL hygiene is clean.
- **All four E1-SM JSX wrappers shipped** (`/ui/StatCard.jsx`, `/ui/MiniBar.jsx`, `/ui/TextArea.jsx`, `/ui/Timeline.jsx`); E1-SM tokens (`--font-size-tiny`, `--font-weight-*`, `--space-10/12/16`) live and consumed across the affected pages.
- **Skeleton + EmptyState primitives** shipped in customer-guest (`components/Skeleton.{jsx,module.css}`, `components/EmptyState.{jsx,module.css}`). Adopted in 12 pages.
- **Build / lint status** per execution logs: PLAN_E2_CG `vite build` 445ms clean, PLAN_E3_CG `vite build` 449ms 0 errors, PLAN_E4_CG `npm run build` 746ms clean, PLAN_E5_SM `vite build` clean. Trusted per the orchestrator's instructions.
- **Deferred-with-acceptance scope** (cart confirm-modal, address confirm-modal, ProductCard `<a>`, Header page-title, Toast atom, font-weight tokens in customer-guest) is documented in plan files. None are blockers.

---

## Sign-off recommendation

**SHIP.**

Both apps are at admin-parity quality on the dimensions in scope: hover, focus-visible, empty/error/loading states, RTL hygiene, brand discipline, and motion budget. All P1 audit findings except the explicit orchestrator-deferred items are closed. The only residual drift in source is one `transition: all` on a `CategoryCard` component that was not in any plan's scope and is a P3 polish nit. Admin-panel is untouched. Build is clean per executor attestations.
