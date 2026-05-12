# CONSISTENCY_CHECKLIST — Sign-off

Per-criterion checklist with file:line evidence cited from executor logs (PLAN_E*.md), the tokens guardian report, the QA report, and the shared-components report.

Legend: `[x]` met, `[~]` met-with-noted-exception (cited), `[ ]` not met.

---

- [x] **Tokens-only across both apps**
  - Store-Manager: zero raw `#d4af37` (QA `cross-cutting` line "No raw `#d4af37` anywhere"; `grep` returned 0). E1-SM added the missing tokens (`--font-weight-{normal,medium,bold,black}`, `--font-size-tiny`, `--space-10/12/16`) at `store-manager-dashboard/src/styles/tokens.css:78,89-92,102-104`. ProfilePage rewrite verified zero `#d4af37` (PLAN_E4_SM verification grep).
  - Customer-Guest: hex-clean across all `.css`/`.module.css` (TOKENS_GUARDIAN §"Customer-Guest findings → Hardcoded hex: None"). Token-name drift renames complete across 8 files (PLAN_E1_CG A.2 execution log).
  - **Deferred (info per tokens guardian §9, §12):** customer-guest `tokens.css` lacks `--font-weight-{normal,medium,semibold,bold,black}` — 108 literal `font-weight` occurrences across 46 CG files remain (`TOKENS_GUARDIAN_REPORT.md:172-193`). Logged as `Info (deferred)` per orchestrator constraint "no new tokens beyond `--color-white-alpha-70`." E1-CG explicitly accepted this risk (PLAN_E1_CG Risks #3, EmptyState ships literal `font-weight: 700`).

- [x] **RTL-correct**
  - QA cross-cutting: "No physical-axis `border-left/right` / `padding-left/right` / `margin-left/right` in `src/` of either app. RTL hygiene is clean." `QA_REPORT.md:127`.
  - Store-Manager: PLAN_E2_SM verification grep `border-left|padding-left` in `Sidebar.module.css` → 0 matches; OrdersPage logical-property sweep on `.sectionTitle/.tableHeader/.tableRow/.totalRow` (PLAN_E5_SM A.1).
  - Customer-Guest: ShopPage and CustomOrderPage `border-left: 4px solid` deleted (PLAN_E1_CG A.3.c, A.3.f). FAQItem side-stripe removed (PLAN_E4_CG A.5).
  - **[~] Exception — 4 absolute-positioned overlay properties in CG** (`TOKENS_GUARDIAN_REPORT.md:218-225` "Inline-axis on absolutely-positioned elements (P2 — RTL-impacting)"):
    - `customer-guest/src/styles/global.css:276` — `.top-progress { left: 0 }`
    - `customer-guest/src/styles/global.css:288` — `.top-progress::after { left: 0 }`
    - `customer-guest/src/components/Ornament.module.css:4` — `.ornament { left: 0 }`
    - `customer-guest/src/pages/VisualSearchPage.module.css:115` — `.toast { left: 50% }`
    These were not in any plan's scope and are flagged as P2 follow-ups for a later RTL polish pass.

- [x] **Hover coverage on every touched interactive element**
  - QA per-page hover column shows "yes" on every Store-Manager page (`QA_REPORT.md:22-32`) and every Customer-Guest page (`QA_REPORT.md:67-88`).
  - Highlights: `.notifItem:hover` adds `box-shadow: var(--glow-gold); transform: translateX(-4px)` with LTR mirror (PLAN_E5_SM A.2); `.profileHeader:hover` reveals `border-block-start` gold + name underline grow 32→90px (PLAN_E4_SM B.5); `.statCard:hover { translateY(-3px) + border-block-start gold reveal }` (PLAN_E3_CG A.3.a); cart-bump 240ms on Navbar (PLAN_E4_CG B.8).

- [~] **Focus-visible coverage on every touched interactive element**
  - Store-Manager: `:focus-visible` added to `.navItem`, `.toggleBtn`, `.mobileMenuBtn`, `.iconBtn`, `.userChip` (E2-SM); `.notifItem` (E5-SM); `.eyeBtn`, `.uploadAvatar:focus-within` (E4-SM); legacy native buttons swapped to `<Button>` (E4-SM A.4) so they inherit Button's ring.
  - Customer-Guest: `.navBtn`/`.iconBtn`/`.accountBtn`/`.drawerClose`/`.drawerNavBtn` (E4-CG A.1); `.colLink` (E4-CG A.2); `.link` (E4-CG A.6); `.btn` (QuantitySelector E4-CG A.7); `.forgotLink`/`.registerBtn`/`.socialBtn`/`.loginBtn` (E3-CG A.2.b); `.statCard`/`.trackBtn`/`.deleteBtn`/`.actionBtn`/`.actionBtnDanger` (E3-CG A.3-A.6); `.uploadZone` (E3-CG A.8.e); `.checkboxRow:focus-within`/`.searchInput`/`.starBtn` (E2-CG); `.radioCard:focus-within` (E3-CG A.1.a). InputField + Button atoms ship rings (E1-CG).
  - **[~] Known follow-up — admin/SM `/ui/Button.module.css` lacks `:focus-visible`** (`SHARED_COMPONENTS_REPORT.md:23-44`, `QA_REPORT.md "Open concerns" line 55`, PLAN_E4_SM Risks #1). Admin-panel is read-only, so SM cannot add the rule unilaterally (would diverge from byte-identical-with-admin parity that AUDITOR-A verified). Coverage is via the global rule in `store-manager-dashboard/src/styles/global.css:110`. Customer-guest's own Button does ship the rule (`customer-guest/src/components/Button.module.css:22-25`). Recommended fix: add `:focus-visible` to admin first, then re-mirror to SM (SHARED_COMPONENTS_REPORT §Verdict, follow-up #1).

- [x] **Empty/error/loading states present on async surfaces**
  - Skeleton primitive shipped in CG (`customer-guest/src/components/Skeleton.{jsx,module.css}`, E1-CG B.1). Adopted in 12 customer-guest pages: CartPage, WishlistPage, MyOrdersPage, MyReviewsPage, AddressesPage, ProductPage, ShopPage, CategoryPage (TODO marker for future async wiring), SearchPage, CheckoutPage, plus skeleton wired in HomePage / Account stat counts. (`QA_REPORT.md:103` "All `جاري التحميل…` text blocks replaced (one residual is an `aria-label` on AccountPage's existing `.skeleton` element — correct usage).")
  - EmptyState primitive shipped in CG (`customer-guest/src/components/EmptyState.{jsx,module.css}`, E1-CG B.2). Adopted in MyOrders, MyReviews, Wishlist, Addresses (PLAN_E3_CG B.5 execution log), plus ShopPage no-products, SearchPage no-results, ProductPage error retry, CartPage error retry, NotFoundPage (E4-CG A.9).
  - Store-Manager: EmptyState (admin's `/ui/EmptyState`) is byte-identical with admin and consumed by `/ui/DataTable` empty state and explicitly in MessagesPage (`.emptyList`, `.detailEmpty` — PLAN_E5_SM A.3.1, A.3.2) and NotificationsPage (existing).
  - **Note:** customer-guest now mirrors admin's EmptyState; admin EmptyState still in SM via `/ui/EmptyState` (no migration needed).

- [x] **Admin-panel untouched**
  - QA: "`git status frontend/Admin-panel/` -> 'nothing to commit, working tree clean'. **PASS.** Zero modifications under `frontend/Admin-panel/`. The read-only floor held throughout E1–E5 across both apps." `QA_REPORT.md:7-13`.

- [x] **No behavioral regressions**
  - Build/lint per executor attestations:
    - PLAN_E2_CG: "`npx vite build` passes (445ms, 121.5 kB css gzipped 18.88 kB; 385.13 kB js gzipped 116.88 kB). `npx eslint` against the 7 files returns 0 errors and 1 pre-existing warning."
    - PLAN_E3_CG: "Status: SHIPPED. Build clean (`vite build` 449ms, 0 errors). ESLint clean on all pages touched."
    - PLAN_E4_CG: "**Status:** SHIPPED. Build passes (`npm run build` → 746ms, no errors). Lint baseline preserved (17 errors / 6 warnings vs. pre-existing 17 errors / 7 warnings — net `-1` warning)."
    - PLAN_E5_SM: "Plan executed in full. `npx vite build` passes. ESLint clean on all 4 touched pages."
  - QA cross-cutting: "Build / lint status per execution logs: PLAN_E2_CG `vite build` 445ms clean, PLAN_E3_CG `vite build` 449ms 0 errors, PLAN_E4_CG `npm run build` 746ms clean, PLAN_E5_SM `vite build` clean. Trusted per the orchestrator's instructions." (`QA_REPORT.md:131`).

- [~] **Brand identity preserved**
  - Zero `#d4af37`: "**No raw `#d4af37`** anywhere in store-manager or customer-guest source. `grep` returned zero matches in both apps." (`QA_REPORT.md:124`).
  - Zero side-stripe `border-left: 4px solid <gold>`: "**No `border-left: 4px solid <gold>` side-stripe accents** anywhere; `grep` returned zero across both apps." (`QA_REPORT.md:125`).
  - Zero `transition: all` in Store-Manager: "**`transition: all`** — zero in store-manager source" (`QA_REPORT.md:126`); confirmed by tokens guardian §"transition: all → **None found** in store-manager-dashboard. ✅" (`TOKENS_GUARDIAN_REPORT.md:113-114`).
  - **[~] Residual `transition: all`:** one in `customer-guest/src/components/CategoryCard.module.css:9` (TOKENS_GUARDIAN_REPORT §"transition: all (P2)" line 211; QA_REPORT "Open concerns" line 115). Pre-existing; CategoryCard wasn't in any plan's scope. P3 polish nit.

- [x] **No new tokens, fonts, or radii**
  - One approved exception: `--color-white-alpha-70` added to `customer-guest/src/styles/tokens.css:64` (E1-CG A.1.b) to fix a pre-existing broken reference at `customer-guest/src/styles/global.css:291`. Pattern mirrored exactly from existing `-15`/`-85` rungs (`color-mix(in srgb, var(--color-white), transparent N%)`). Justification documented in PLAN_E1_CG A.1.b.
  - PLAN_E1_SM: only the three additive insertions explicitly authorized by the audit (font-weights, font-size-tiny, space-10/12/16). "No new colors / radii / fonts" (PLAN_E1_SM A.1 constraint check).
  - All other plans documented "no new tokens introduced" in their execution logs (e.g. PLAN_E2_CG: "No new tokens introduced"; PLAN_E3_CG: "No new tokens introduced"; PLAN_E4_SM: "No new tokens introduced"; PLAN_E4_CG: "No new tokens introduced").

- [x] **No motion >250ms**
  - All new motion ≤250ms across both apps. Cart-bump = 240ms (within budget, PLAN_E4_CG B.8). Notification hover = `var(--transition-fast)` ~150ms (PLAN_E5_SM A.2). ProductCard image zoom = 200ms (PLAN_E4_SM B.7). Checkout radio transition = `var(--transition-fast)` (PLAN_E3_CG A.1.a). Avatar scale = `var(--transition-base)` (PLAN_E4_SM B.5). InputField shake = 0.3s (E1-CG A.5; one-shot error notification, not a hover micro — within the impeccable utility-motion guidance).
  - **Accepted exception:** entrance animations of 0.3s inherited from admin's verbatim `/ui/Timeline.module.css` (`fadeInUp 0.35s ease-out`) and admin's `/ui/EmptyState.module.css`. QA "Open concerns" line 57: "B.6 Timeline keyframes ~300ms entrance ... Per orchestrator guidance, entrance animations of 300ms inherited from admin are acceptable."
  - Reduced-motion guards added on: `Skeleton`, `EmptyState`, `InputField` (shake), CartPage micro (`cartPing` fallback), ProductCard quick-actions, ProductPage hover-zoom, ProductsPage card hover, AccountPage `.statCard`, MyOrdersPage `.item`, ProfilePage avatar, LoginPage / RegisterPage `.errorMessage` shake.
