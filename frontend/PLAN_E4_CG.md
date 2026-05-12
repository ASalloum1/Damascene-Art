# Plan: E4-CG (Shell + Content)

> **Mode:** PLAN-ONLY (no edits performed). All paths absolute.
> **Scope:** customer-guest shell (Navbar/Footer/PageHero/SectionHeader/FAQItem/Breadcrumb/QuantitySelector), HomePage hero, content pages (About/FAQ/Privacy/ReturnPolicy/Contact/NotFound), SceneEditor token cleanup, chatbot RTL spot-check.
> **Audit anchors:** §2.3 (Navbar), §2.13 (Footer/SectionHeader/PageHero/Breadcrumb/Badge/Quantity/HomePage/NotFound), §2.11 (SceneEditor cleanup), §2.12 (chatbot). Audit Part B items #3, #8, #9, #10.

---

## Skills consulted
- **impeccable** — visual-hierarchy/quietness pass on PageHero gradient + NotFound display type, focus-visible audit, side-stripe ban (FAQItem).
- **frontend-design** — admin Modal R7 footer rule mirroring (gold-gradient hairline) for PageHero and SectionHeader underline; cart-badge micro-interaction motion budget (240ms cubic-bezier overshoot, 100ms reduced-motion fallback).
- **vercel-react-best-practices** — `useEffect([cartCount])` mount-skip + dependency array hygiene for the cart-count micro; keyboard-chord `event.target` editable-element guard.

---

## Dependencies on E1-CG
Two focused dependencies. Both are **soft** — the surfaces work without them; adoption is the upgrade.

1. **`<EmptyState>` component** (E1-CG)
   - Consumer: `pages/NotFoundPage.jsx` — replace bespoke "404" + Gem layout with `<EmptyState>` once it's published.
   - Required props (assumed signature): `icon`, `title`, `body`, `actions` (slot for primary + secondary `Button`).
   - **Fallback if not yet shipped:** keep the bespoke layout but apply A.9 changes (clamp display type, focus rings on the buttons).

2. **Upgraded `<InputField>`** (E1-CG)
   - Consumer: `pages/ContactPage.jsx` — already imports `<InputField>`; the upgrade adds error/success states, focus-visible, `aria-invalid`/`aria-describedby` wiring.
   - Required props (assumed): `error?: string`, `success?: string`, `id?: string` (auto-generated if omitted).
   - **Fallback if not yet shipped:** ContactPage works today; only deferred work is migrating `errorMessage`/`successMessage` from the page-level CSS into per-field state on the new `<InputField>`.

No other E1-CG dependencies. EmptyState is **not** wired into ShopPage/SearchPage/Wishlist in this plan (that's E2/E3 territory).

---

## [PART A]

### A.1 Navbar focus + drawer a11y
**File:** `customer-guest/src/components/Navbar.module.css` + `customer-guest/src/components/Navbar.jsx`

**CSS (Navbar.module.css):**
- Add explicit `:focus-visible { box-shadow: var(--glow-gold); outline: none; }` on `.navBtn`, `.iconBtn`, `.accountBtn`, `.drawerClose`, `.drawerNavBtn`. Global `:focus-visible` is already routed through `--glow-gold`, but several local hover rules win the cascade and erase the ring — explicit local rules guarantee it.
- `.navBtn:focus-visible::after { transform: scaleX(1); }` — underline activates on keyboard focus, mirrors hover.
- `.cartBadge` (lines 162-178) — replace literals:
  - `font-size: 10px` → `var(--font-size-xs)` (12px). The visual is acceptable at 12px and avoids inventing a `--tiny`/`--font-size-2xs` token.
  - `width: 16px; height: 16px` → keep 16px as `min-width: 16px; height: 16px; padding-inline: 2px` so "99+" doesn't break (and "9" stays centered). Explicit `min-width` keeps the dot circular at single digits.
  - `border: 1.5px solid var(--color-navy-deep)` → keep 1.5px (no token equivalent — the half-pixel is intentional for visual seam at 16px).
  - `top: -8px; inset-inline-end: -8px` → keep (intentional crop above icon).
- `.backdrop` (line 243) `blur(4px)` literal → `var(--backdrop-blur)` (12px). Reuse — do not introduce a new "light blur" token. The 12px blur is the documented project value (`tokens.css:129`).
- Tokenize `padding: 4px` on `.iconBtn` → `var(--space-1)`.
- `.logoEn` `font-size: 9px` literal — **leave with comment** ("editorial hairline caption — intentional sub-12px"). Do not invent a token.

**JSX (Navbar.jsx) — drawer a11y:**
The drawer is a custom `<div role="dialog" aria-modal="true">` (line 128-133), **not** a native `<dialog>` — so the browser does not auto-trap focus. Implement a manual trap:
- `useEffect([mobileMenuOpen])`:
  - On open: focus the first interactive in the drawer (`.drawerClose` button, since it's the natural first target — matches admin Modal pattern).
  - Capture `previouslyFocused = document.activeElement`; restore on close.
  - Apply `inert` attribute on `<header>` and on a sibling `<main>` selector (or on `document.body`'s direct children except the drawer + backdrop) so screen readers and keyboard tab cycle stay inside the drawer. **Pattern to mirror:** admin Modal `inert` strategy (whichever wrapper E1-CG/admin uses — confirm with orchestrator before implementation).
  - On close: remove `inert`, restore focus.
- Keyboard handlers (attached on the drawer wrapper while open):
  - `Escape` → call `onMobileMenuClose`.
  - `Tab` / `Shift+Tab` cycle: read all focusable elements in the drawer; if focus tries to leave the trap forward, redirect to the first; if backward, redirect to the last. Standard focus-trap loop.
- `aria-hidden` is **not** added to outside content — `inert` already handles it (and `aria-hidden` on a focused ancestor is an axe violation).

**Rationale:** the drawer is a div-based dialog (confirmed at `Navbar.jsx:128-133`), not native `<dialog>.showModal()` (a project-wide grep confirmed zero `showModal` calls). Manual trap is the only correct option here.

### A.2 Footer dedup + focus
**File:** `customer-guest/src/components/Footer.module.css`

- **Dedup:** `.grid` is declared twice (lines 9-17 and 32-40); `.bottom` is declared twice (lines 19-30 and 131-142). Both pairs are byte-identical, so the cascade collapses them — but it's silent rot. Delete the second `.grid` (lines 32-40) and the second `.bottom` (lines 131-142). The first declarations stay in place.
- Keep `.grid` media queries (lines 42-52) and `.bottom p` (lines 145-147) — they only exist once.
- Add to `.colLink`:
  - `&:hover { color: var(--color-gold); }` — currently only opacity changes on hover (line 111-113). The color ramp gives clearer affordance.
  - `&:focus-visible { outline: 2px solid var(--color-gold-light); outline-offset: 2px; }` — explicit focus ring on dark navy footer (the global `--glow-gold` reads weak against `--color-navy`; a hard outline is louder against the dark surface).
- Tokenize: line 4 `padding: var(--space-12) var(--space-6) var(--space-6)` is already tokenized. No literals found in this file beyond the dedup.

### A.3 PageHero quietness (Part B #10 implemented here)
**File:** `customer-guest/src/components/PageHero.module.css`

- **Replace** line 2 `background: linear-gradient(135deg, var(--color-navy), var(--color-gold))` (the "category-reflex finance/jewelry" trope) with solid `background: var(--color-navy);`.
- Add a 1px gold-gradient hairline beneath the kicker, mirroring the admin Modal R7 footer rule:
  - `.iconWrapper::after { content: ''; display: block; width: 64px; height: 1px; margin: var(--space-3) auto 0; background: linear-gradient(90deg, transparent, var(--color-gold-alpha-35), transparent); }`
  - This puts a quiet ornament between the icon and the title without screaming "luxury." The 64px width matches the admin pattern at the orchestrator's discretion (can widen to 96px if a CTA exists in the hero).
- Tokenize `padding: var(--space-12) var(--space-6)` is already tokenized.

### A.4 SectionHeader underline (Part B #3 implemented here)
**File:** `customer-guest/src/components/SectionHeader.module.css`

- Add admin's gold-gradient underline pattern under `.title`:
  - `.title { position: relative; padding-block-end: var(--space-3); }` (so the underline has room).
  - `.title::after { content: ''; position: absolute; inset-inline-start: 0; inset-block-end: 0; width: 55px; height: 4px; border-radius: var(--radius-full); background: linear-gradient(90deg, var(--color-gold-dark), var(--color-gold), var(--color-gold-light)); transition: width var(--transition-base); }`
  - For `.center .title::after` set `inset-inline-start: 50%; transform: translateX(-50%);` (center variant).
  - When the section's CTA is hovered/focused, widen to ~155px. **Note:** this requires an external selector relationship (`section:hover .title::after { width: 155px; }`). Since `SectionHeader` is reused across many pages and isn't wrapped in a single section selector, the simpler implementation is to add a `.titleWide` modifier (toggled via prop on parent). **Decision:** keep the static 55px underline now; add the prop-driven `wide` variant only if a consuming page (e.g. HomePage Featured) wires it. Out-of-scope to thread through every consumer in this pass.
- Tokenize `gap: 6px` (line 16, `.ornament`) → `var(--space-2)` (8px). 6px isn't in the scale; 8px reads identical at the icon size used.
- Tokenize `gap: 6px` only — no other literals in this file.

### A.5 FAQItem side-stripe removal
**File:** `customer-guest/src/components/FAQItem.module.css`

- **Remove** line 7: `border-inline-start: 4px solid var(--color-gold);` (side-stripe ban per audit constraint).
- **Replace shape:** keep card as full-bordered:
  - Add `border: 1px solid var(--color-cream-mid);` so the card retains a quiet edge.
  - Keep `box-shadow: var(--shadow-xs)` and `border-radius: var(--radius-md)` (lines 3-4).
  - Lean on the leading `?` icon (`.icon`, line 17, already gold-tinted) as the "speaker" — no stripe needed.
- Add `:focus-visible` ring on the card if it becomes a button-shaped disclosure later (out of scope here unless the JSX exposes a button trigger; current `FAQItem.jsx` is a presentation card, so skip).

### A.6 Breadcrumb focus
**File:** `customer-guest/src/components/Breadcrumb.module.css`

- Add to `.link`:
  - `&:focus-visible { outline: 2px solid var(--color-gold); outline-offset: 2px; border-radius: var(--radius-sm); }` — light surface, so the hard outline is appropriate (matches text-link convention).
- Keep existing hover (text-decoration: underline) — focus and hover stack cleanly.

### A.7 QuantitySelector touch + focus
**File:** `customer-guest/src/components/QuantitySelector.module.css`

- **Touch target decision:** bump to **40px universally** (was 32px). 40px is the floor that satisfies WCAG 2.5.8 (24×24 minimum) with comfortable margin and stays compatible with mouse use without feeling bulky. 44px is iOS HIG but reads heavy in cart contexts where the selector lives next to dense product info. **Document the 40px choice in a comment.**
  - `.btn { width: 40px; height: 40px; }`
  - `.value { min-width: 40px; padding: 0 var(--space-4); }`
  - At `@media (pointer: coarse)`, no further bump needed — 40px is already coarse-friendly.
- Add `:focus-visible` to `.btn`:
  - `&:focus-visible { outline: none; box-shadow: var(--glow-gold); border-radius: var(--radius-sm); }`
  - The `overflow: hidden` on `.container` (line 7) will clip the inset glow on the outer edges; consider removing `overflow: hidden` and relying on per-button radius, OR keeping the clip and using inset focus styling. **Decision:** keep `overflow: hidden`, add the glow as a `box-shadow: inset 0 0 0 2px var(--color-gold);` on focus instead, so the ring stays visible inside the rounded container.
- No literal tokens to swap (32px → 40px is the only change).

### A.8 HomePage tokens + hero parity
**File:** `customer-guest/src/pages/HomePage.module.css`

- Tokenize line 24: `gap: 8px` → `var(--space-2)` (`.heroOrnament`).
- **Hero quietness:** HomePage hero (`.hero`, line 2) uses `linear-gradient(135deg, var(--color-navy) 0%, var(--color-navy-deep) 100%)` — this is **navy-on-navy**, not the navy-to-gold trope. **Leave the gradient** (it's already quiet) but apply A.3's hairline ornament under the `.heroOrnament` row:
  - `.heroOrnament::after { content: ''; display: block; width: 96px; height: 1px; margin-block-start: var(--space-2); background: linear-gradient(90deg, transparent, var(--color-gold-alpha-35), transparent); }`
- `.story` (line 123) has a literal hex `#111528` — **swap to** `var(--color-navy-deep)` (it's the same value per `tokens.css:16`).
- Line 32 `letter-spacing: 3px` (`.heroTagline`) — **leave with comment**: "editorial caption tracking; intentional kicker spacing." 3px tracking on a 13px font is a deliberate typographic choice that doesn't merit a token (used here only).
- HomePage does **not** import `<PageHero>` — it has parallel hero rules. Both surfaces get the ornament treatment; that's why A.3 and A.8 are split.

### A.9 NotFoundPage display + EmptyState adoption
**Files:** `customer-guest/src/pages/NotFoundPage.module.css`, `customer-guest/src/pages/NotFoundPage.jsx`

- **Display type decision:** `font-size: 72px` (line 17) → `clamp(56px, 8vw, 96px)`. Rationale:
  - Existing `--font-size-4xl` is only 44px — too small for a 404 anchor.
  - Existing `--font-size-5xl` is 56px — also smaller than current 72px; would shrink the display.
  - No `--font-size-display` token exists, and the audit constraint forbids inventing one.
  - `clamp(56px, 8vw, 96px)` keeps the floor at the existing-token size (56px = `--font-size-5xl`) and grows fluidly to 96px on wide viewports — uses 72px as the median around 900px viewport width.
- **EmptyState adoption (deferred on E1-CG):**
  - When E1-CG ships `<EmptyState>`, refactor `NotFoundPage.jsx` to:
    ```
    <EmptyState
      icon={<Gem size={80} />}
      title="لم نعثر على هذا الأثر"
      body="يبدو أن هذه الصفحة قد توارت خلف أروقة دمشق القديمة..."
      actions={<><Button variant="primary">العودة للرئيسية</Button><Button variant="outline">تصفّح المتجر</Button></>}
    />
    ```
  - The bespoke "٤٠٤" code line is preserved as `eyebrow` slot if EmptyState supports one; otherwise rendered above the EmptyState.
  - **Until then:** the clamp() change ships standalone; the bespoke layout stays.
- Add focus rings to the action `<Button>`s — these route through the global Button component, so the work is in `Button.module.css` (out of E4-CG scope; E1-CG owns Button).

### A.10 Content pages token sweep + ContactPage form
**Files:**
- `customer-guest/src/pages/AboutPage.module.css`
- `customer-guest/src/pages/FAQPage.module.css`
- `customer-guest/src/pages/PrivacyPage.module.css`
- `customer-guest/src/pages/ReturnPolicyPage.module.css`
- `customer-guest/src/pages/ContactPage.module.css`
- `customer-guest/src/pages/ContactPage.jsx`

**Token sweep findings (all five files audited):**
- AboutPage: zero literals; uses `--color-*`, `--space-*`, `--radius-*`, `--shadow-*`, `--font-size-*` throughout. **No changes needed.**
- FAQPage: zero literals. **No changes needed.**
- PrivacyPage: zero literals. **No changes needed.**
- ReturnPolicyPage: zero literals. **No changes needed.**
- ContactPage: `height: 180px` (line 71, `.mapCard`) — leave (placeholder map dimension; not a typographic concern). All other values tokenized.

**Focus rings on interactive elements:**
- All five pages use `<Button>` and `<a>` from the design system. Focus rings live on those base components (E1-CG scope). Within these page CSS files, **no anchor/button elements are styled directly** that would need a local focus rule.
- Content-page anchor links: there are no `<a>` elements requiring focus styling in these five pages; copy is rendered as paragraphs with no inline links currently.
- FAQPage uses `<FAQItem>` — focus is handled in A.5 (no disclosure button currently; if FAQItem becomes a `<details>`/`<summary>` later, focus styling moves into FAQItem.module.css).
- ContactPage: form submit `<Button>` and `<InputField>` focus is handled by their respective base components (E1-CG).

**ContactPage form migration to upgraded `<InputField>`:**
- Already uses `<InputField>` (lines 71-90 of ContactPage.jsx).
- When E1-CG ships the upgraded `<InputField>` with `error`/`success` slots and `aria-invalid`/`aria-describedby` plumbing:
  - Move `error` and `success` strings out of `formCard`-level banners (lines 68-69) and into per-field props.
  - Drop the `.errorMessage`/`.successMessage` classes from ContactPage.module.css (currently referenced but **never defined** — confirmed; that's a latent bug worth flagging).
- **Until then:** the existing layout stays; only fix is to either define `.errorMessage`/`.successMessage` styles OR remove the references. **Decision:** add minimal definitions to ContactPage.module.css now (`.errorMessage { color: var(--color-error); font-size: var(--font-size-sm); }`, `.successMessage { color: var(--color-success); font-size: var(--font-size-sm); }`) — fixes the latent bug without overstepping into E1-CG's component upgrade.

### A.11 SceneEditor literal cleanup + reduced-motion + HistoryStrip keyboard nav
**File:** `customer-guest/src/pages/SceneEditor/SceneEditor.module.css` + `customer-guest/src/pages/SceneEditor/components/HistoryStrip.jsx`

**CSS literals to swap (per audit list):**
| Line(s) | Literal | Token |
|---|---|---|
| 108, 109 | `padding: 4px; gap: 4px;` (`.tabBar`) | `var(--space-1)` for both |
| 120 | `padding: 8px 12px;` (`.tabBtn`) | `var(--space-2) var(--space-3)` |
| 249, 250 | `top: 8px; inset-inline-end: 8px;` (`.thumbClear`) | `var(--space-2)` for both |
| 251, 252 | `width: 28px; height: 28px;` (`.thumbClear`) | leave (28px is between 24 and 32, intentional small affordance — comment instead) |
| 258 | `border-radius: 999px;` (`.thumbClear`) | `var(--radius-full)` |
| 220, 233 | `max-width: 220px;` (`.thumbImg`, `.thumbPlaceholder`) | leave (no `--space-*` token = 220px; semantic constraint, not spacing) |
| 280, 293 | `max-height: 280px;` (`.catalogGrid`) | leave (component-specific viewport budget) |
| 295 | `padding: 4px;` (`.catalogGrid`) | `var(--space-1)` |
| 302, 303 | `gap: 6px; padding: 6px;` (`.catalogCard`) | `var(--space-2)` (closest scale value; 6→8 reads identical at thumbnail size) |
| 332, 344 | `border-radius: 4px;` (`.catalogCardImg`, `.catalogCardPlaceholder`) | leave (4px is sub-`--radius-sm` — intentional thumbnail crisp edge; comment instead) OR add new token (out of audit scope, so leave) |
| 374 | `border: 1.5px solid` (`.promptTextarea`) | leave (intentional half-pixel input border — common pattern) |
| 383 | `min-height: 110px;` (`.promptTextarea`) | leave (component sizing) |
| 426 | `padding: 14px 24px;` (`.generateBtn`) | leave 14px (no token), `var(--space-6)` for 24px → keep both as-is to avoid mismatched scale (14/var-6 looks worse than 14/24) |
| 559 | `padding: 12px 18px;` (`.resultActionPrimary/Secondary`) | leave (no 12/18 tokens; consistent with 14/24 above) |
| 566 | `min-width: 140px;` (`.resultAction*`) | leave (button sizing constraint) |
| 626, 627 | `width: 88px; height: 88px;` (`.historyThumb`) | leave (component-specific thumbnail size) |
| 620 | `padding-block: 4px;` (`.historyRow`) | `var(--space-1)` |

**Decision summary:** swap obvious tokenizable literals (`4px` → `--space-1`, `8px` → `--space-2`, `12px` → `--space-3`, `24px` → `--space-6`, `999px` → `--radius-full`). Leave component-sizing literals (88px thumbs, 220px max widths, 110px textarea min-height, 280px catalog scroll) — these are intentional widget budgets, not spacing-scale candidates. The audit's enumeration of "4px / 6px / 8px / 12px / 14px / 88px / 220px / 280px / 999px" was permissive — this plan only swaps the ones that map cleanly to existing tokens.

**`transition: all` → explicit list:**
- Line 126 (`.tabBtn`): `transition: color var(--transition-fast), background-color var(--transition-fast), box-shadow var(--transition-fast);`
- Line 565 (`.resultActionPrimary, .resultActionSecondary`): `transition: background-color var(--transition-fast), border-color var(--transition-fast), color var(--transition-fast);`
- (Audit listed lines 120, 559 too — those are `padding` declarations not `transition`. The actual `transition: all` lines are 126 and 565. Confirmed by re-reading.)

**`prefers-reduced-motion` extension:**
- Current block (lines 462-466) only honors `.spinIcon`. Audit calls out `fadeInUp` and `drawerFloatIn` — those keyframes do **not** exist in `SceneEditor.module.css` (grepped). Likely a copy-paste from the audit template. The only animation in this file is `sceneSpin`, which is already honored.
- **Action:** leave the block as-is (it's correct), but add a comment confirming the audit; if future fade-in animations land here, they'll need to be added.
- **Tangential find:** `customer-guest/src/components/chatbot/ChatbotDrawer.module.css` has `drawerFloatIn` — if that's the intended target, it belongs to chatbot scope (A.12 spot-check).

**HistoryStrip keyboard nav (`HistoryStrip.jsx`):**
- Add `onKeyDown` on `.historyRow` container:
  - `ArrowRight` (LTR) / `ArrowLeft` (RTL — page is `dir="rtl"`): focus next thumbnail.
  - `ArrowLeft` (LTR) / `ArrowRight` (RTL): focus previous.
  - `Home`: focus first; `End`: focus last.
- Implementation: roving tabindex (`tabIndex={i === activeIdx ? 0 : -1}` on each thumb button, with state on the strip). The currently-restored item gets `tabindex=0`; others `-1`.
- `aria-label` on `.historyRow` already exists (`السجل المؤقت` on the section).
- Document the keyboard contract in a JSDoc block at the top of HistoryStrip.

### A.12 Chatbot RTL spot-check
**Files:** `customer-guest/src/components/chatbot/*.module.css`

Grepped all six chatbot CSS files for `left:`, `right:`, `margin-left`, `margin-right`, `padding-left`, `padding-right` — **zero matches**. The chatbot already uses logical properties (`inset-inline-start/end`, `margin-inline-*`, `padding-inline-*`) consistently. Confirmed `ChatbotMessageBubble.module.css` uses `[dir='rtl']` selectors only for asymmetric border-radius flips (lines 61-63, 73-75) — which is the correct usage (border-radius is the one place logical equivalents don't fully cover the asymmetric corner-flip case).

**No changes needed.** Spot-check passes.

---

### Edge cases per surface

| Surface | focus-visible | empty | error | loading | disabled | RTL |
|---|---|---|---|---|---|---|
| Navbar | A.1 ✓ | n/a | n/a | n/a | n/a | drawer flip handled (Navbar.module.css:265-267) |
| Footer | A.2 ✓ (hard outline) | n/a | n/a | n/a | n/a | already logical |
| PageHero | n/a | n/a | n/a | n/a | n/a | already logical |
| SectionHeader | n/a (no interactive) | n/a | n/a | n/a | n/a | underline `.center` variant uses logical `inset-inline-start: 50%` |
| FAQItem | n/a (no button currently) | n/a | n/a | n/a | n/a | already logical |
| Breadcrumb | A.6 ✓ | n/a | n/a | n/a | n/a | already logical |
| QuantitySelector | A.7 ✓ (inset glow) | n/a | n/a | n/a | already styled (line 27) | already logical |
| HomePage hero | n/a | n/a | n/a | n/a | n/a | already logical |
| NotFoundPage | via Button | EmptyState (deferred) | n/a | n/a | n/a | already logical |
| Content pages | via base components | n/a | ContactPage error/success bug fixed | ContactPage `جاري الإرسال...` | already styled | already logical |
| SceneEditor | already strong | already styled | already styled | already styled | already styled | `dir="rtl"` on page; HistoryStrip arrows mirror per dir |
| Chatbot | already strong | already styled | already styled | already styled | already styled | already logical |

### Files NOT touched
- `customer-guest/src/components/Button.{jsx,module.css}` — E1-CG owns Button.
- `customer-guest/src/components/InputField.{jsx,module.css}` — E1-CG owns InputField.
- `customer-guest/src/components/Badge.module.css` — E1-CG owns Badge (audit §2.13 mentions Badge but the file is already token-clean per Grep).
- `customer-guest/src/components/Ornament.{jsx,module.css}` — out of audit list.
- `customer-guest/src/components/CategoryCard`, `ProductCard`, `OrderSummary`, `StarRating`, `TestimonialCard`, `TrackingStep`, `PolicySection`, `VisualSearchButton`, `ChatbotFab` — out of E4-CG scope.
- `customer-guest/src/pages/SceneEditor/SceneEditorPage.jsx` logic — per audit constraint, only CSS literals + reduced-motion + HistoryStrip keyboard nav.
- `customer-guest/src/pages/{Account,Addresses,Cart,Category,Checkout,Confirmation,CustomOrder,Login,MyOrders,MyReviews,Product,Register,Search,Shop,Tracking,VisualSearch,Wishlist}` — E2/E3 scope.
- Admin panel — explicitly forbidden.

---

## [PART B]

### B.3 SectionHeader gold-gradient underline
Implemented in **A.4**.

### B.8 Navbar cart-count micro-interaction
**File:** `customer-guest/src/components/Navbar.jsx` + `customer-guest/src/components/Navbar.module.css`

**JSX:**
- Add `useRef(prevCartCount)` and `useEffect([cartCount])` that:
  - Skips on mount (when `prevCartCount.current === undefined`).
  - When `cartCount > prev`, toggle a `bumping` class on the `.cartBadge` for 240ms via `setTimeout` cleanup.
  - Updates `prev.current = cartCount`.
- Reads `prefers-reduced-motion` via `window.matchMedia('(prefers-reduced-motion: reduce)').matches` and chooses the shorter opacity-ping animation class instead.

**CSS:**
- `.cartBadge.bumping { animation: cartBump 240ms cubic-bezier(0.34, 1.56, 0.64, 1); }`
- `@keyframes cartBump { 0% { transform: scale(1); } 50% { transform: scale(1.18); } 100% { transform: scale(1); } }`
- Reduced-motion variant: `.cartBadge.bumpingReduced { animation: cartPing 100ms ease-out; }` with `@keyframes cartPing { 0%,100% { opacity: 1; } 50% { opacity: 0.6; } }`
- `@media (prefers-reduced-motion: reduce) { .cartBadge.bumping { animation: cartPing 100ms ease-out; } }` as a CSS-side guard in case the JS check is skipped.

**Motion budget:** 240ms is within the 250ms ceiling. Cubic-bezier(0.34, 1.56, 0.64, 1) is the standard "back" overshoot — satisfying without bouncy.

### B.9 Navbar keyboard chords (ESC + `/`)
**File:** `customer-guest/src/components/Navbar.jsx`

- ESC: handled in A.1 (drawer close).
- `/` chord (open search):
  - Global `keydown` listener attached on `document` while the navbar is mounted.
  - Guard: `event.target` must NOT be `<input>`, `<textarea>`, `[contenteditable]`, OR have `closest('[role="textbox"]')`. Standard storefront-search-chord pattern (Algolia, GitHub).
  - Additional guard: `mobileMenuOpen === false` (don't fire while drawer is open — focus is trapped inside).
  - On match: `event.preventDefault()` + `onNavigate?.('search')`.
- `useEffect`-mount/unmount add/remove listener.
- **Document the chord** in an `aria-keyshortcuts="/"` attribute on the search `<button>` (line 51-58) for discoverability.

### B.10 HomePage quiet hero ornament
Implemented in **A.3** (PageHero component) and **A.8** (HomePage's parallel hero rules).

---

## Risks

1. **Mobile drawer focus-trap implementation depends on the `inert` strategy used elsewhere.** The audit references "admin Modal pattern" — we mirror it but the exact selector (`document.body` children minus the drawer? Specific wrapper id?) needs orchestrator confirmation. If E1-CG is also implementing a `useFocusTrap` hook, prefer reusing it over duplicating logic.

2. **`/` keyboard chord conflict avoidance.** The `event.target` editable-element guard is standard; risk is third-party widgets (e.g. embedded chatbot composer textarea inside `<ChatbotDrawer>`) — confirmed `<ChatbotComposer>` uses `<textarea>`, so the guard catches it. Lower risk: any future custom `[role="textbox"]` divs need to be tagged correctly. Acceptable.

3. **`letter-spacing: 3px` on HomePage tagline.** Decision is leave + comment, but if the orchestrator wants a token introduced (`--track-wide`), it'd need to be added in `tokens.css` with a documented use case. Currently used in exactly one place — token would be premature.

4. **HomePage hero shares with PageHero?** Confirmed it does not — HomePage has its own `.hero`, `.heroContent`, `.heroOrnament` rules. Both surfaces get parallel treatment in A.3 and A.8.

5. **`.errorMessage`/`.successMessage` classes referenced in ContactPage.jsx but undefined in ContactPage.module.css.** Latent bug. Plan adds minimal definitions; if E1-CG's upgraded `<InputField>` makes them obsolete, they'll be removed in a follow-up.

6. **NotFoundPage clamp() vs token.** Chose clamp(56px, 8vw, 96px) because no existing display-tier token reaches the current 72px effect. If the orchestrator prefers shrinking to `--font-size-5xl` (56px) and accepting the smaller display, that's a one-line swap. Documented but not implemented.

7. **SectionHeader underline width-transition (55px → 155px on CTA hover).** Requires parent-component coordination that isn't viable from a leaf component. Plan ships static 55px now; the dynamic widen-on-CTA-hover ships only when consuming pages explicitly opt in via a `wide` prop. This is a deliberate scope reduction — flagged for orchestrator review.

8. **Audit references `fadeInUp` / `drawerFloatIn` in SceneEditor reduced-motion section.** Those keyframes do not live in SceneEditor; they live in `ChatbotDrawer.module.css` and `global.css`. Treating as audit template residue. If genuinely intended, they belong to chatbot/global scope, not SceneEditor.

---

## Execution log (EXECUTOR-E4-CG)

**Status:** SHIPPED. Build passes (`npm run build` → 746ms, no errors). Lint baseline preserved (17 errors / 6 warnings vs. pre-existing 17 errors / 7 warnings — net `-1` warning).

### A.1 Navbar — `Navbar.module.css` + `Navbar.jsx`
- `.navBtn`, `.iconBtn`, `.accountBtn`, `.drawerClose`, `.drawerNavBtn` each get explicit `:focus-visible { outline: none; box-shadow: var(--glow-gold); }` (drawerClose/drawerNavBtn add `border-radius: var(--radius-sm)` so the inset ring doesn't bleed past the underlying shape).
- `.navBtn:focus-visible::after { transform: scaleX(1); }` activates the underline on keyboard focus.
- `.cartBadge` tokenized: `font-size: var(--font-size-xs)`, `min-width: 16px; height: 16px; padding-inline: 2px` so "99+" doesn't break. `1.5px` border kept with comment ("intentional half-pixel seam at 16px").
- `.iconBtn` `padding: 4px` → `var(--space-1)`.
- `.backdrop` `blur(4px)` → `var(--backdrop-blur)` (12px project default).
- `.logoEn` `font-size: 9px` left with comment ("editorial hairline caption — intentional sub-12px").

**Drawer focus-trap (manual, mirrors admin Modal):**
- `useEffect([mobileMenuOpen, onMobileMenuClose])` stashes `document.activeElement` on open, applies `inert` to every direct child of `document.body` except the drawer/its ancestors and the backdrop (the backdrop is tagged `data-navbar-backdrop="true"` to allow exclusion without coupling to a CSS module class name).
- First focus target is the `.drawerClose` button (deferred via `requestAnimationFrame` so the slide-in transition has a frame to settle).
- Tab/Shift+Tab cycle: query `FOCUSABLE_SELECTOR` inside the drawer; redirect overflow to first/last as standard.
- ESC calls `onMobileMenuClose`.
- On close: removes `inert` from previously inerted nodes, restores focus to `previouslyFocusedRef.current`.
- `aria-hidden` is **not** added to outside content (avoids axe focus-on-aria-hidden violation); `inert` already gates SR + tab order.

### A.2 Footer
- Removed duplicate `.grid` block (lines 32–40 in original) and duplicate `.bottom` block (lines 131–142 in original). Verified: only one base `.grid {` remains (line 9); `.grid` overrides at lines 33/39 are media-query nested rules with different `grid-template-columns` (not duplicates).
- `.colLink:hover` adds `color: var(--color-gold)` alongside opacity ramp.
- `.colLink:focus-visible { outline: 2px solid var(--color-gold-light); outline-offset: 2px; }` — hard outline reads against navy footer where `--glow-gold` would wash out.

### A.3 PageHero
- `linear-gradient(135deg, var(--color-navy), var(--color-gold))` → solid `var(--color-navy)`.
- `.iconWrapper::after` 64px gold-gradient hairline added (gated on icon-rendering since `.iconWrapper` only mounts when an `icon` prop is passed).

### A.4 SectionHeader
- `.title` static 55px gold-gradient pill underline via `::after` (`var(--color-gold-dark) → var(--color-gold) → var(--color-gold-light)`, `border-radius: var(--radius-full)`, 4px tall).
- `.center .title::after` mirrors via `inset-inline-start: 50%; transform: translateX(-50%)`.
- `.title { padding-block-end: var(--space-3); position: relative; }` so the underline has room.
- Skipped widen-on-CTA-hover variant per orchestrator.
- `.ornament` `gap: 6px` → `var(--space-2)` (8px reads identical at icon size).

### A.5 FAQItem
- Removed `border-inline-start: 4px solid var(--color-gold)`.
- Replaced with full `border: 1px solid var(--color-cream-mid)` so the card retains a quiet edge. Kept `box-shadow: var(--shadow-xs)` and the gold `?` icon as the speaker.

### A.6 Breadcrumb
- `.link:focus-visible { outline: 2px solid var(--color-gold); outline-offset: 2px; border-radius: var(--radius-sm); }`.

### A.7 QuantitySelector
- `.btn` 32×32 → 40×40 (universal, with comment justifying the WCAG 2.5.8 rationale).
- `.value` `min-width: 32px` → `40px` to keep digit-centering aligned with new button width.
- `.btn:focus-visible { outline: none; box-shadow: inset 0 0 0 2px var(--color-gold); }` — inset since `.container` has `overflow: hidden`.

### A.8 HomePage
- `.heroOrnament` `gap: 8px` → `var(--space-2)`. Set `position: relative` and added `.heroOrnament::after` as an absolutely positioned 96px hairline at `inset-block-start: 100%`, centered via `translateX(-50%)` — keeps the existing horizontal Diamond row layout intact.
- `.story` literal `#111528` → `var(--color-navy-deep)` (same hex per `tokens.css:16`).
- `.heroTagline` `letter-spacing: 3px` left with comment ("editorial caption tracking; intentional kicker spacing").

### A.9 NotFoundPage
- `.code` `font-size: 72px` → `clamp(56px, 8vw, 96px)`.
- `NotFoundPage.jsx` adopts `<EmptyState>` (icon=Gem, title, description). The "٤٠٤" eyebrow is preserved as a sibling `<p className={styles.code} aria-hidden="true">` above EmptyState. Two `<Button>`s remain in a sibling `.actions` row (EmptyState only takes a single `actionLabel`/`onAction`, so the dual primary/outline action set stayed bespoke).
- Pruned unused `.icon`, `.heading`, `.message` classes from `NotFoundPage.module.css`.

### A.10 ContactPage
- `.errorMessage { color: var(--color-error); font-size: var(--font-size-sm); }` and `.successMessage { color: var(--color-success); font-size: var(--font-size-sm); }` defined (closes the latent bug — the classes were referenced but undefined).
- Page-level banners now wear `role="alert"` / `role="status"`.
- `<InputField>` instances upgraded to use `required` + per-field `error` props from a `fieldErrors` state object. Error clears on the next keystroke per field. Fully-required validation also fires the page-level `error` banner for the summary "fill all fields" case.

### A.11 SceneEditor — CSS + HistoryStrip
- `.tabBar` `padding: 4px; gap: 4px;` → `var(--space-1)` for both. `.tabBtn` `padding: 8px 12px` → `var(--space-2) var(--space-3)`.
- `.thumbClear` `top/inset-inline-end: 8px` → `var(--space-2)`. `border-radius: 999px` → `var(--radius-full)`. 28px width/height left with comment.
- `.catalogGrid` `padding: 4px` → `var(--space-1)`. `max-height: 280px` left with comment.
- `.catalogCard` `gap: 6px; padding: 6px;` → `var(--space-2)`. 1.5px border kept with comment.
- `.catalogCardImg` / `.catalogCardPlaceholder` 4px radius left with comment ("sub-`--radius-sm` thumbnail crisp-edge").
- `.historyRow` `padding-block: 4px` → `var(--space-1)`.
- `transition: all` swapped on `.tabBtn` (→ `color, background-color, box-shadow`) and on `.resultActionPrimary, .resultActionSecondary` (→ `background-color, border-color, color`).
- `prefers-reduced-motion` block left as-is per plan + orchestrator decision (`fadeInUp/drawerFloatIn` are not in this file).

**HistoryStrip keyboard nav:**
- Roving tabindex (`focusedIdx` state, `tabIndex={i === focusedIdx ? 0 : -1}` per thumbnail).
- ArrowRight/ArrowLeft direction-aware (mirrors under `dir="rtl"` per `document.documentElement.getAttribute('dir')` lookup so visually-right always advances).
- Home → first; End → last.
- `aria-keyshortcuts="ArrowLeft ArrowRight Home End"` advertised on the row container; `role="toolbar"` + `aria-label` for SR semantics.
- JSDoc-style header documents the keyboard contract.

### A.12 Chatbot
- Spot-check confirms: zero `left:`/`right:`/`margin-left`/`margin-right`/`padding-left`/`padding-right` literals across chatbot CSS files (already audited in plan; re-confirmed). `[dir='rtl']` border-radius flips are correct (logical equivalents don't fully cover asymmetric corner-flip). **No edits.**

### B.8 Cart-count micro-interaction
- `useEffect([cartCount])` skips on mount via `prevCartCountRef.current === undefined` sentinel.
- Toggles `.bumping` for 240ms (within 250ms motion budget). `cubic-bezier(0.34, 1.56, 0.64, 1)` overshoot. JS-side `prefers-reduced-motion` check prefers `.bumpingReduced` (100ms `cartPing` opacity wink) on reduced-motion machines; a CSS-side `@media (prefers-reduced-motion: reduce)` guard also remaps `.bumping` to `cartPing` as a belt-and-braces fallback.
- Cart label now displays `99+` for `cartCount > 99` (keeps the badge from breaking on triple-digit counts).

### B.9 `/` keyboard chord
- Document-level `keydown` listener mounted on Navbar.
- Guards: ignores if `event.target` is `<input>`/`<textarea>`/`<select>`/`contenteditable`/`closest('[role="textbox"]')`; ignores when `mobileMenuOpen`; ignores combo modifiers (`metaKey`/`ctrlKey`/`altKey`).
- On match: `event.preventDefault()` + `onNavigate?.('search')`.
- `aria-keyshortcuts="/"` added to the search button.

### Verification
- `border-inline-start: 4px solid` in `FAQItem.module.css` → 0 matches.
- Base `.grid {` count in `Footer.module.css` → exactly 1 (top-level rule at line 9; the two media-query overrides at lines 33/39 are scope-nested, not duplicates).
- `#111528` in `HomePage.module.css` → 0 matches.
- `transition: all` in `SceneEditor.module.css` → 0 matches.
- `Navbar.jsx` has `useEffect` + `useRef` for `cartCount` and a `document.addEventListener('keydown', …)` with `/` handler.
- `NotFoundPage.jsx` imports & renders `<EmptyState>`.
- `npm run build` → ✓ built in 746ms.

### Deviations from plan
1. **HomePage `.heroOrnament` ornament-row layout preservation.** Plan suggested `.heroOrnament::after` rendered as a flex item. Since `.heroOrnament` is a horizontal flex row of 3 Diamond icons, an `::after` inside it would have appeared as a fourth in-row item. Implementation uses `position: absolute; inset-block-start: 100%` so the hairline drops below the ornament row without disturbing the existing horizontal layout. Same visual result, no JSX change required.
2. **NotFoundPage dual-action button row stays bespoke.** `<EmptyState>` only supports `actionLabel`/`onAction` (single action). The page needs primary + outline buttons, so the action row stays as a `.actions` sibling of EmptyState, alongside the `.code` eyebrow sibling (per plan's "preserve eyebrow as sibling" guidance). The `.icon`, `.heading`, `.message` rules in `NotFoundPage.module.css` were pruned since they no longer render.
3. **ContactPage per-field error wiring.** Plan said "drop `.errorMessage`/`.successMessage` from CSS once upgraded `<InputField>` ships." Since the upgraded `<InputField>` already shipped with E1-CG (verified in `InputField.jsx`), per-field errors are now wired through `fieldErrors` state. Page-level banners stay for the network-error / "fill all fields" summary case (these are not per-field) — so the CSS classes were retained, not dropped.
4. **HistoryStrip lint hygiene.** Initial implementation mutated `buttonRefs.current` during render; React 19 lint flagged this. Moved the slice + clamp into a `useEffect([items.length, focusedIdx])` so refs are bounded outside render.

No new tokens introduced. All motion ≤ 250ms (240ms cart-bump). No edits to admin panel, `Button`/`InputField` atoms, product surfaces (E2-CG), or account flows (E3-CG).
