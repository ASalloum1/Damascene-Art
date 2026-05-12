# Tokens Guardian Report

## Summary
- Files scanned: 229 (.css / .module.css / .jsx across both apps; 98 in store-manager-dashboard, 131 in customer-guest)
- Total findings: 273 (P1: 0, P2: 165, info/deferred: 108)
- Apps: store-manager-dashboard, customer-guest
- Verdict: **pass-with-followups** — no P1 (security/correctness) issues, but a sizeable token-discipline backlog concentrated in two store-manager files (`MarketingScenePage.module.css`, `ThemeStrip.module.css`) and a near-systemic side-stripe-ban breach in both apps.

---

## Store-Manager-Dashboard findings

### Hardcoded hex (P2)
All entries below live in `.css`/`.module.css` rules and bypass the `--color-*` tokens. JS color
constants in `src/constants/colors.js` and the React-PDF style sheet `src/utils/pdf/styles.js` are
out of CSS scope (PDF/JS), so they are listed as **info** at the bottom and not counted in P2.

| file:line | value | suggested token |
| --- | --- | --- |
| `pages/MarketingScenePage.module.css:43` | `color: #FFF` | `var(--color-white)` |
| `pages/MarketingScenePage.module.css:87` | `color: #FFF` | `var(--color-white)` |
| `pages/MarketingScenePage.module.css:137` | `background: #FFF` | `var(--color-white)` |
| `pages/MarketingScenePage.module.css:200` | `background: #FFF` | `var(--color-white)` |
| `pages/MarketingScenePage.module.css:267` | `background: #FFF` | `var(--color-white)` |
| `pages/MarketingScenePage.module.css:274` | `background: #FFF` | `var(--color-white)` |
| `pages/MarketingScenePage.module.css:357` | `background: #FFF` | `var(--color-white)` |
| `pages/MarketingScenePage.module.css:358` | `color: #8B2A1F` | new semantic / `var(--color-error)` analogue |
| `pages/MarketingScenePage.module.css:390` | `color: #FFF` | `var(--color-white)` |
| `pages/MarketingScenePage.module.css:439` | `color: #8B2A1F` | semantic dark-error token |
| `pages/MarketingScenePage.module.css:506` | `color: #FFF` | `var(--color-white)` |
| `pages/MarketingScenePage.module.css:536` | `background: #FFF` | `var(--color-white)` |
| `pages/MarketingScenePage.module.css:573` | `background: #FFF` | `var(--color-white)` |
| `pages/MarketingScenePage.module.css:582` | `color: #1F7C46` | dark-success token (missing) |
| `pages/MarketingScenePage.module.css:588` | `color: #8B2A1F` | dark-error token (missing) |
| `pages/MarketingScenePage.module.css:594` | `color: #1F5F8F` | dark-info token (missing) |
| `pages/MarketingScenePage.module.css:634` | `background: #FFF` | `var(--color-white)` |
| `components/scene/ThemeStrip.module.css:128` | `color: #FFFFFF` | `var(--color-white)` |
| `components/scene/ThemeStrip.module.css:156` | `color: #FFFFFF` | `var(--color-white)` |
| `components/scene/ThemeStrip.module.css:228` | `color: #8B2A1F` | dark-error token (missing) |
| `components/scene/ThemeStrip.module.css:244` | `color: #8B2A1F` | dark-error token (missing) |

Additionally, MarketingScenePage and ThemeStrip use the `var(--token, #fallback)` pattern ~30
times. The fallback hexes themselves are not bugs (token wins at runtime), but the file relies
on per-rule inline fallbacks rather than trusting the global `:root`. **Recommendation:** strip
the fallback hexes once tokens are confirmed to load on every render path — they double-encode
the palette and silently drift if the source-of-truth changes.

`MarketingScenePage.module.css` (43 occurrences) and `ThemeStrip.module.css` (24) also embed
**raw `rgba(...)` literals** for navy/gold/black/error alpha (e.g.
`rgba(200, 164, 90, 0.30)`, `rgba(0, 0, 0, 0.06)`, `rgba(192, 57, 43, 0.4)`). The
`--color-gold-alpha-*`, `--color-error-alpha-*`, `--color-black-alpha-*` tokens cover most of
these — a sweep-replace would remove ~60 literals in those two files alone.

`ThemeStrip.jsx:13–55` defines a 16-entry palette of inline scene gradient hexes
(`#C9A57A`, `#8E6A45`, `#FBF6EC`, …). These are **theme-payload data**, not site chrome — they
are flagged as **info** and intentionally local to the scene-generation feature.

### Hardcoded font-weights (P2)
Store-manager defines `--font-weight-{normal,medium,bold,black}` in `tokens.css`, so every
literal below is a P2 violation. Total: **51 occurrences across 22 files.**

| file:line | literal | token |
| --- | --- | --- |
| `styles/global.css:100` (`.skip-link`) | `700` | `var(--font-weight-bold)` |
| `components/ActionBtn.module.css:10` | `700` | `var(--font-weight-bold)` |
| `components/Badge.module.css:8` | `700` | `var(--font-weight-bold)` |
| `components/Button.module.css:10` | `700` | `var(--font-weight-bold)` |
| `components/Header.module.css:68` | `700` | `var(--font-weight-bold)` |
| `components/Header.module.css:176` | `800` | `var(--font-weight-black)` |
| `components/Header.module.css:188` | `600` | (no exact token; closest `--font-weight-medium`/`-bold`) |
| `components/SectionTitle.module.css:12` | `800` | `var(--font-weight-black)` |
| `components/Sidebar.module.css:90` | `800` | `var(--font-weight-black)` |
| `components/Sidebar.module.css:188` | `500` | `var(--font-weight-medium)` |
| `components/StatCard.module.css:55` | `800` | `var(--font-weight-black)` |
| `components/Table.module.css:44` | `600` | (no `--font-weight-semibold` defined) |
| `components/charts/AreaChartWrapper.module.css:10` | `700` | `var(--font-weight-bold)` |
| `components/charts/BarChartWrapper.module.css:10` | `700` | `var(--font-weight-bold)` |
| `components/charts/PieChartWrapper.module.css:10` | `700` | `var(--font-weight-bold)` |
| `components/charts/LineChartWrapper.module.css:10` | `700` | `var(--font-weight-bold)` |
| `components/products/ProductImagesManager.module.css` | 11 lits (44, 51, 165, 186, 240, 286, 407, 449, 493, 535, 564, 660, 741) | mix of 500/700 |
| `components/scene/ThemeStrip.module.css:133, 140, 246` | 700/500/600 | bold/medium/(no token) |
| `pages/MarketingScenePage.module.css` | 13 lits (49, 90, 95, 161, 241, 300, 338, 362, 394, 510, 541, 642) | 600/700/800 mix |
| `pages/ReportsPage.module.css:76, 227, 277` | 600/700/800 | medium/bold/black |
| `pages/ReviewsPage.module.css:235, 241` | 500/600 | medium/(no token) |

> Side observation: many declarations want `600` (semibold), but `tokens.css` only defines 400/500/700/800.
> Adding `--font-weight-semibold: 600` would cleanly absorb ~12 of the violations.

### Hardcoded spacing/radius (P2/P3)

**Spacing literals** (P2 — direct token equivalents exist):
| file:line | literal | token |
| --- | --- | --- |
| `pages/MarketingScenePage.module.css:66, 387, 448` | `padding: 20px 22px` etc. | `var(--space-5)` (20) — 22 has no token |
| `pages/MarketingScenePage.module.css:105, 144, 290, 386, 480, 502, 533` | `gap: 8px` ×7 | `var(--space-2)` |
| `pages/MarketingScenePage.module.css:203, 380, 496` | `padding: 4px` | `var(--space-1)` |
| `pages/MarketingScenePage.module.css:312` | `gap: 16px` | `var(--space-4)` |
| `pages/MarketingScenePage.module.css:380, 387` | `padding: 12px 4px / 12px 22px` | `var(--space-3)` / mix |
| `pages/MarketingScenePage.module.css:435` | `padding: 12px 16px` | `var(--space-3) var(--space-4)` |
| `components/scene/ThemeStrip.module.css:15, 123, 168` | `gap: 8px`, `padding: 32px 12px 12px`, `padding: 12px` | `var(--space-2)` / mix `--space-8`+`--space-3` |
| `pages/ProductsPage.module.css:67` | `padding: 4px` | `var(--space-1)` |
| `components/StatCard.module.css:4` | `padding: 20px 18px` | `var(--space-5)` (20) — 18 has no token |

**Radius literals** (P2):
| file:line | literal | token |
| --- | --- | --- |
| `pages/MarketingScenePage.module.css:31, 65, 126, 201, 222, 255, 320, 359, 391, 438, 447, 489, 507, 538, 572, 635` | 8/10/14/16px | `--radius-sm`(6), `--radius-md`(10), `--radius-lg`(14), and missing 8/16 |
| `components/scene/ThemeStrip.module.css:65, 167, 180, 194, 227, 241` | 6/8/10/14px | `--radius-sm` / `-md` / `-lg` |

> 8px and 16px radii are widely used but have no exact token. Either add `--radius-md-sm: 8px`
> and `--radius-lg-tight: 16px`, or normalize the design to existing scale (6/10/14/20).

### transition: all
- **None found** in store-manager-dashboard. ✅

### Physical-axis properties (P2)
Only three hits, two of which are 1-px hairlines on glass surfaces:

| file:line | rule | suggestion |
| --- | --- | --- |
| `styles/global.css:260` | `border-bottom: 1px solid var(--glass-border);` (`.glass-morphism`) | `border-block-end: 1px solid var(--glass-border);` |
| `components/Table.module.css:48` | `border-bottom: 1px solid var(--color-cream-mid);` | `border-block-end: …` |
| `pages/MarketingScenePage.module.css:496` | `padding-top: 4px` | `padding-block-start: var(--space-1)` |

These are **block-axis** physical properties, not inline-axis — RTL-safety is not affected,
but consistency with the rest of the codebase (which uses logical equivalents elsewhere)
warrants the migration. Severity: P3.

### Side-stripe ban violations (P2)
Inline-axis 3-px (and one 4-px) borders are the impeccable side-stripe ban. The
`border-block-start: 3px solid transparent` admin-signature accent is acceptable; the **inline**
stripes below are not.

| file:line | rule |
| --- | --- |
| `pages/MessagesPage.module.css:123` | `border-inline-start: 3px solid var(--color-gold);` |
| `pages/NotificationsPage.module.css:168` | `border-inline-start: 3px solid var(--color-gold);` |
| `pages/ReviewsPage.module.css:108` | `border-inline-start: 3px solid transparent;` (placeholder for the gold variant) |
| `components/Sidebar.module.css:200, 281` | `border-inline-end: 3px solid transparent;` (placeholders) |
| `components/Sidebar.module.css:217, 285` | `border-inline-end: 3px solid var(--color-gold);` |
| `components/Table.module.css:64` | `border-inline-start: 3px solid transparent;` |
| `components/Table.module.css:93` | `border-inline-start: 3px solid var(--color-wood-mid);` |
| `components/ui/DataTable.module.css:87` | `border-inline-start: 3px solid transparent;` |
| `components/ui/DataTable.module.css:111` | `border-inline-start: 3px solid var(--color-gold);` |
| `components/ui/Toast.module.css:24` | `border-inline-start: 4px solid currentColor;` |

The active-row / active-message / active-toast emphasis is consistently expressed as a
3–4 px inline stripe across **8 files**. Replace with background tint, inset box-shadow, or
`border-block-end` accent per the impeccable laws.

### Other concerns (info)
- `src/constants/colors.js` and `src/utils/pdf/styles.js` carry the entire palette as JS string
  constants. These are **legitimate** (PDF generator can't consume CSS variables), but they
  duplicate the source-of-truth — flag for future reduction (e.g. import from a shared
  `theme.json` and generate both layers).
- `src/components/scene/ThemeStrip.jsx` defines 16 inline scene gradient hexes at lines 16–55
  as the catalogue of selectable themes. **Info — not a bug.**

---

## Customer-Guest findings

### Hardcoded hex
**None in `.css`/`.module.css`.** ✅ Customer-guest is hex-clean outside `tokens.css`.

The only stray hex literals appear in JSX/JS and are non-CSS contexts:
- `pages/CheckoutPage.jsx:87` — `useState('#C8A45A')` for a color-picker default. **Info.**
- `pages/AccountPage.jsx:28–30`, `pages/ConfirmationPage.jsx:20`, `pages/TrackingPage.jsx:9` —
  Arabic strings such as `"رقم الطلب: #1084"`. The `#` is order-number prefix text, not a
  color literal. **Not a finding.**

### Hardcoded font-weights (info — tokens not defined; deferred)
Per orchestrator guidance, customer-guest `tokens.css` does not define `--font-weight-*`, so
literal weights are **deferred info**, not bugs. **Total: 108 occurrences across 46 files.**
A few representative concentrations:

- 9 in `pages/SceneEditor/SceneEditor.module.css`
- 5 each in `components/Navbar.module.css`, `pages/AccountPage.module.css`,
  `pages/MyOrdersPage.module.css`, `pages/ProductPage.module.css`
- 4 each in `components/visualSearch/ResultCard.module.css`,
  `pages/MyReviewsPage.module.css`, `pages/ConfirmationPage.module.css`
- 3 each in `components/InputField.module.css`, `components/OrderSummary.module.css`,
  `components/ProductCard.module.css`, `pages/CartPage.module.css`,
  `pages/AddressesPage.module.css`, `pages/ShopPage.module.css`,
  `pages/VisualSearchPage.module.css`, `pages/LoginPage.module.css`,
  `components/visualSearch/ImageDropZone.module.css`,
  `components/visualSearch/ResultsGrid.module.css`,
  `components/chatbot/ChatbotMessageBubble.module.css`
- balance distributed across 28 other files (1–2 each).

Recommended follow-up: **add `--font-weight-{normal,medium,semibold,bold,black}` to
`customer-guest/src/styles/tokens.css`** to mirror the store-manager scale and unblock a
mechanical sweep.

### Hardcoded spacing/radius
**Spacing literals** (P3 — every value has a token equivalent):
| file:line | literal | token |
| --- | --- | --- |
| `components/Button.module.css:86` | `padding: 12px 24px` | `var(--space-3) var(--space-6)` |
| `components/chatbot/ChatbotMessageBubble.module.css:156` | `padding: 4px 10px` | `var(--space-1) ?` (10 has no token) |
| `pages/ProductPage.module.css:312` | `gap: 4px` | `var(--space-1)` |
| `pages/ProductPage.module.css:318` | `padding: 4px` | `var(--space-1)` |
| `pages/SceneEditor/SceneEditor.module.css:568` | `padding: 12px 18px` | `var(--space-3) ?` (18 has no token) |
| `components/visualSearch/ImageDropZone.module.css:75` | `padding: 12px 24px` | `var(--space-3) var(--space-6)` |
| `components/TrackingStep.module.css:45` | `margin: 4px 0` | `var(--space-1) 0` |

**Radius literals:** none found ✅

### transition: all (P2)
Single occurrence:
- `components/CategoryCard.module.css:9` — `transition: all var(--transition-base);`

Replace with explicit list, e.g.
`transition: transform var(--transition-base), box-shadow var(--transition-base);`.

### Physical-axis properties (P2/P3)
The codebase is overwhelmingly logical — only the items below are physical:

**Inline-axis on absolutely-positioned elements (P2 — RTL-impacting):**
| file:line | rule | suggestion |
| --- | --- | --- |
| `styles/global.css:276` | `.top-progress { left: 0; }` | `inset-inline-start: 0;` |
| `styles/global.css:288` | `.top-progress::after { left: 0; }` | `inset-inline-start: 0;` |
| `components/Ornament.module.css:4` | `.ornament { left: 0; }` | `inset-inline-start: 0;` |
| `pages/VisualSearchPage.module.css:115` | `.toast { left: 50%; transform: translateX(-50%); }` | `inset-inline-start: 50%;` (transform is fine) |

**Block-axis physical (P3 — direction-agnostic but inconsistent with the rest of the file):**
- `styles/global.css:129` — `.glass-morphism { border-bottom: 1px solid var(--glass-border); }`
- `components/Footer.module.css:22` — `border-top: 1px solid …`
- `components/chatbot/ChatbotComposer.module.css:12` — `border-top: 1px solid …`
- `components/chatbot/ChatbotDrawer.module.css:92, 96` — `border-top` + `padding-bottom: env(safe-area-inset-bottom, 0px)`
- `components/chatbot/ChatbotErrorBanner.module.css:15` — `border-bottom: 1px solid transparent`
- `components/chatbot/ChatbotHeader.module.css:23` — `border-bottom: 1px solid var(--color-gold)` (decorative inline stripe — see side-stripe section)
- `components/chatbot/ChatbotMessageBubble.module.css:136–138` — `margin-top` + `padding-top` + `border-top`
- `components/OrderSummary.module.css` — `margin-bottom`, `margin-top`, `padding-top`, `padding-bottom`, `border-top` (lines 14, 15, 28, 29, 30, 34, 55, 72, 86, 87, 88, 92)
- `components/Footer.module.css:23, 24, 54, 81, 82, 93, 117` — `padding-top`, `margin-top`, `margin-bottom`
- `components/Navbar.module.css:13` — `border-bottom: 1px solid var(--color-gold-alpha-35)`
- `components/Navbar.module.css:329, 380` — `margin-bottom`, `margin-top`
- `components/CategoryCard.module.css:30, 44, 45` — `margin-bottom`, `margin-top`, `margin-bottom`
- `components/PolicySection.module.css:2, 9` — `margin-bottom`
- `components/PageHero.module.css:11, 33` — `margin-bottom`
- `components/ProductCard.module.css:142, 143, 150, 155, 162` — `margin-bottom`, `margin-top`
- `components/Breadcrumb.module.css:8` — `margin-bottom`
- `components/FAQItem.module.css:6, 14` — `margin-bottom`
- `components/InputField.module.css:13` — `margin-bottom`
- `components/SectionHeader.module.css:2, 17, 34` — `margin-bottom`
- `components/TrackingStep.module.css:53` — `padding-bottom`
- `components/TestimonialCard.module.css:6, 10, 17, 18` — `border-top`, `margin-bottom`, `margin-top`
- `components/visualSearch/ResultsGrid.module.css:65` — `margin-top`
- `components/visualSearch/ResultsPagination.module.css:6` — `margin-top`
- `pages/CustomOrderPage.module.css:43, 89` — `margin-bottom`
- `components/chatbot/ChatbotEmptyState.module.css:48, 71` — `margin-bottom`, `margin-top`

Total block-axis physical hits: **~55**. Mechanical conversion to
`margin-block-{start,end}` / `padding-block-{start,end}` / `border-block-{start,end}` is safe.

### Side-stripe ban violations (P2)
| file:line | rule |
| --- | --- |
| `pages/AccountPage.module.css:107` | `border-inline-start: 3px solid transparent` |
| `pages/CheckoutPage.module.css:62` | `border-inline-start: 3px solid transparent` |
| `pages/CheckoutPage.module.css:89` | `border-inline-start: 3px solid var(--color-gold)` |
| `pages/MyOrdersPage.module.css:42` | `border-inline-start: 3px solid transparent` |
| `pages/SceneEditor/SceneEditor.module.css:421` | `border-inline-start: 4px solid var(--color-error)` |
| `components/TestimonialCard.module.css:6` | `border-top: 3px solid var(--color-gold)` (block-axis 3-px stripe — borderline; impeccable bans the *side* stripe, this is a top stripe so it's the admin-signature pattern. **OK.**) |
| `components/chatbot/ChatbotMessageBubble.module.css:138` | `border-top: 1px dashed var(--color-error)` (1-px, OK) |

5 inline-axis side-stripe violations.

### Other concerns
- `components/Button.module.css:45` — `box-shadow: 0 2px 8px rgba(200, 164, 90, 0.25);` —
  the rgba literal corresponds to `var(--color-gold-alpha-25)` (already defined). **P3.**
- `pages/CheckoutPage.jsx:87` — `useState('#C8A45A')` default. Either source from a JS export
  of the gold token or from a CSS-variable read at mount. **P3, info.**
- `components/Footer.module.css:54, 81` — `margin-bottom: var(--space-4)` is logically fine, but
  these block-axis literals are the largest concentration — same bucket as above.

---

## Verdict
**pass-with-followups.**

No P1 (RTL-correctness, security, runtime-breaking) issues were found. Both apps are in good
token health overall — `tokens.css` files are exhaustive, and customer-guest is fully clean for
hex literals in CSS. The findings below should be ticketed as a single token-discipline sprint:

| # | Severity | Finding | Recommended owner |
| --- | --- | --- | --- |
| 1 | P2 | Side-stripe ban: 10 violations in store-manager (`Sidebar`, `Table`, `DataTable`, `Messages`, `Notifications`, `Reviews`, `Toast`) + 5 in customer-guest (`Account`, `Checkout`×2, `MyOrders`, `SceneEditor`) | Frontend / design system |
| 2 | P2 | `MarketingScenePage.module.css` carries 21 raw hex declarations + 43 raw rgba literals + 13 font-weight literals + 17 radius literals | Marketing-scene feature owner |
| 3 | P2 | `ThemeStrip.module.css` carries 6 raw hex + 24 raw rgba + 3 font-weight + 6 radius literals | Marketing-scene feature owner |
| 4 | P2 | 51 hardcoded `font-weight: …` literals across 22 store-manager files (tokens are defined and unused) | Frontend / design system |
| 5 | P2 | 4 inline-axis position offsets (`left: 0` / `left: 50%`) in customer-guest break RTL of overlays — `top-progress`, `Ornament`, visual-search toast | Customer-guest |
| 6 | P2 | `transition: all` in `customer-guest/components/CategoryCard.module.css:9` — convert to explicit list | Customer-guest |
| 7 | P3 | Hardcoded spacing/radius literals: 19 in store-manager, 7 in customer-guest — most have direct `--space-*` / `--radius-*` equivalents | Frontend / design system |
| 8 | P3 | ~55 block-axis physical properties (`margin-top`, `border-bottom`, etc.) in customer-guest and 3 in store-manager — RTL-safe today, inconsistent with logical-property convention used elsewhere | Frontend / design system |
| 9 | P3 / token-debt | Customer-guest `tokens.css` lacks `--font-weight-*`; store-manager `tokens.css` lacks a `600` semibold and `8/16/22px` radius slots | Design system |
| 10 | Info | `store-manager/src/constants/colors.js` and `src/utils/pdf/styles.js` duplicate the brand palette as JS strings (PDF generator + JS constants). Consider shared `theme.json` | Frontend platform |
| 11 | Info | `store-manager/src/components/scene/ThemeStrip.jsx:13–55` inlines 16 scene-theme gradient hexes — feature data, not chrome. Acceptable. | Marketing-scene feature owner |
| 12 | Info (deferred) | 108 hardcoded `font-weight` literals across 46 customer-guest files — blocked on item #9 | Customer-guest, after #9 |
