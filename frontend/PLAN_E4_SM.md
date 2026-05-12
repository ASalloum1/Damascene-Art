# Plan: E4-SM (Profile + Products)

> Scope: Store-manager-dashboard ONLY. Admin-panel is reference, never edited.
> Brand gold: `#C8A45A` from `var(--color-gold)`. Audit's `#d4af37` is wrong and must die.
> Path resolution: targets live under `store-manager-dashboard/src/pages/`, not `Store-manager/`.

## Skills consulted
- **impeccable** — focus-visible rings, RTL logical-property hygiene, gold-on-gold contrast, anti-pattern hunt for inline-style color arrays.
- **frontend-design** — token enforcement, hover/animation motion budget (<=250ms), gradient flourish wiring (`--gradient-gold-subtle`, `--glow-gold`), `::after` underline grow pattern from `AdminProfile.module.css:80-90`.

---

## [PART A]

### A.1 ProfilePage.module.css token rewrite
File: `store-manager-dashboard/src/pages/ProfilePage.module.css`
Reference: `Admin-panel/src/pages/admin/AdminProfile.module.css` (cited as `AP:<line>`).

**Per-literal map (before -> after):**

| Selector | Property | Before (raw) | After (token) | Cite |
|---|---|---|---|---|
| `.page` | `padding` | `24px` | `var(--space-6)` | AP:2 |
| `.page` | `gap` | `24px` | `var(--space-5)` (matches admin layout cadence) | AP:5 |
| `.profileHeader` | `background` | `white` | `var(--color-white)` + add `background-image: var(--gradient-gold-subtle);` | AP:10-11 |
| `.profileHeader` | `border-radius` | `12px` | `var(--radius-lg)` | AP:12 |
| `.profileHeader` | `box-shadow` | `0 2px 8px rgba(0,0,0,0.1)` | `var(--shadow-card)` | AP:13 |
| `.profileHeader` | `padding` | `24px` | `var(--space-6)` | AP:14 |
| `.profileHeader` | `gap` | `24px` | `var(--space-6)` | AP:16 |
| `.profileHeader` | add | — | `border: 1px solid var(--glass-border);` | AP:19 |
| `.profileHeader` | `border-top: 3px solid transparent` | logical | `border-block-start: 3px solid transparent;` | AP:20 |
| `.profileHeader` | `transition: all 0.3s ease` | explicit | `transition: box-shadow var(--transition-base), transform var(--transition-base), border-color var(--transition-base);` | AP:21 |
| `.profileHeader:hover` | `box-shadow` | `0 4px 12px rgba(0,0,0,0.15)` | `var(--shadow-card-hover)` | AP:26 |
| `.profileHeader:hover` | `border-top-color: #d4af37` | logical+token | `border-block-start-color: var(--color-gold);` | AP:27 |
| `.avatarCircle` | `border-radius: 50%` | token | `var(--radius-full)` | AP:34 |
| `.avatarCircle` | `background: #f5e6d3` | token | `var(--color-gold-bg)` | AP:35 |
| `.avatarCircle` | `color: #8b7355` | token | `var(--color-gold-dark)` | AP:36 |
| `.avatarCircle` | `font-size: 24px` | token | `var(--font-size-2xl)` | AP:40 |
| `.avatarCircle` | `font-weight: bold` | token | `var(--font-weight-black)` | AP:41 |
| `.avatarCircle` | `border: 3px solid #d4af37` | token | `3px solid var(--color-gold)` | AP:43 |
| `.avatarCircle` | `box-shadow: 0 4px 12px rgba(212,175,55,0.3)` | token | `var(--glow-gold)` | AP:44 |
| `.avatarCircle` | add | — | `transition: transform var(--transition-base), box-shadow var(--transition-base);` | AP:45 |
| `.avatarCircle:hover` | new | — | `transform: scale(1.05); box-shadow: var(--glow-gold);` | AP:48-51 |
| `.profileInfo` | `gap: 4px` | token | `var(--space-1)` | AP:68 |
| `.profileName` | `font-size: 18px` | token | `var(--font-size-xl)` | AP:72 |
| `.profileName` | `font-weight: bold` | token | `var(--font-weight-black)` | AP:73 |
| `.profileName` | `color: #1a1a1a` | token | `var(--color-navy)` | AP:74 |
| `.profileEmail` | `font-size: 14px` | token | `var(--font-size-sm)` | AP:93 |
| `.profileEmail` | `color: #666` | token | `var(--color-text-secondary)` | AP:94 |
| `.profileMeta` | `gap: 12px` | token | `var(--space-3)` | AP:101 |
| `.profileMeta` | `margin-top: 8px` | logical+token | `margin-block-start: var(--space-1);` (admin uses `--space-1`; matches visual rhythm) | AP:102 |
| `.profileRole` | `font-size: 12px` | token | `var(--font-size-xs)` | — |
| `.profileRole` | `font-weight: 600` | token | `var(--font-weight-medium)` | — |
| `.profileRole` | `color: #d4af37` | token | `var(--color-gold)` | — |
| `.profileSince` | `font-size: 12px` | token | `var(--font-size-xs)` | AP:106 |
| `.profileSince` | `color: #999` | token | `var(--color-text-secondary)` | AP:107 |
| `.card` | `background: white` | token | `var(--color-white)` | AP:112 |
| `.card` | `border-radius: 12px` | token | `var(--radius-lg)` | AP:113 |
| `.card` | `box-shadow: 0 2px 8px rgba(0,0,0,0.1)` | token | `var(--shadow-card)` | AP:114 |
| `.card` | `border-top: 3px solid transparent` | logical | `border-block-start: 3px solid transparent;` | AP:117 |
| `.card` | `transition: all 0.3s ease` | explicit | `transition: box-shadow var(--transition-base), transform var(--transition-base), border-color var(--transition-base);` | AP:118 |
| `.card:hover` | `box-shadow: 0 4px 12px rgba(0,0,0,0.15)` | token | `var(--shadow-card-hover)` | AP:124 |
| `.card:hover` | `border-top-color: #d4af37` | logical+token | `border-block-start-color: var(--color-gold);` | AP:125 |
| `.cardHeader` | `gap: 12px` | token | `var(--space-3)` | AP:131 |
| `.cardHeader` | `padding: 16px 24px` | token | `var(--space-4) var(--space-6)` | AP:132 |
| `.cardHeader` | `border-bottom: 1px solid #f0f0f0` | logical+token | `border-block-end: 1px solid var(--color-cream-dark);` | AP:133 |
| `.cardHeader` | `background: #fafafa` | token | `var(--color-cream)` | AP:134 |
| `.cardTitle` | `font-size: 16px` | token | `var(--font-size-md)` (admin uses md per AP:164; SM was 16px which is `--font-size-lg` — choose `--font-size-md` to mirror admin exactly) | AP:164 |
| `.cardTitle` | `font-weight: 600` | token | `var(--font-weight-bold)` | AP:165 |
| `.cardTitle` | `color: #1a1a1a` | token | `var(--color-navy)` | AP:166 |
| `.cardBody` | `padding: 24px` | token | `var(--space-6)` | AP:171 |
| `.cardBody` | `gap: 24px` | token | `var(--space-5)` (admin) | AP:174 |
| `.cardFooter` | `padding-top: 8px` | logical+token | `padding-block-start: var(--space-1);` (admin uses `--space-1`) | AP:180 |
| `.formGrid` | `gap: 16px` | token | `var(--space-4)` | AP:186 |
| `.uploadAvatar` | `gap: 16px` | token | `var(--space-4)` | AP:193 |
| `.uploadAvatar` | `padding: 16px` | token | `var(--space-4)` | AP:194 |
| `.uploadAvatar` | `border: 1.5px dashed #e0e0e0` | token | `1.5px dashed var(--color-cream-dark)` | AP:195 |
| `.uploadAvatar` | `border-radius: 8px` | token | `var(--radius-md)` | AP:196 |
| `.uploadAvatar` | `transition: border-color 0.3s ease` | token | `transition: border-color var(--transition-base);` | AP:197 |
| `.uploadAvatar:hover` | `border-color: #d4af37` | token | `border-color: var(--color-gold);` (audit explicitly says gold; admin uses `--color-gold-light` AP:201 — audit overrides admin here) | — |
| `.avatarSmall` | `border-radius: 50%` | token | `var(--radius-full)` | AP:207 |
| `.avatarSmall` | `background: #f5e6d3` | token | `var(--color-gold-bg)` | AP:208 |
| `.avatarSmall` | `color: #8b7355` | token | `var(--color-gold-dark)` | AP:209 |
| `.avatarSmall` | `font-size: 14px` | token | `var(--font-size-md)` | — |
| `.avatarSmall` | `font-weight: 600` | token | `var(--font-weight-medium)` | — |
| `.avatarSmall` | `border: 2px solid #e0e0e0` | token | `2px solid var(--glass-border)` | AP:216 |
| `.uploadInfo` | `gap: 4px` | token | `var(--space-1)` | AP:222 |
| `.uploadLabel` | `font-size: 14px` | token | `var(--font-size-sm)` | AP:226 |
| `.uploadLabel` | `font-weight: 600` | token | `var(--font-weight-medium)` | AP:227 |
| `.uploadLabel` | `color: #1a1a1a` | token | `var(--color-navy)` | AP:228 |
| `.uploadHint` | `font-size: 12px` | token | `var(--font-size-tiny)` if defined else `--font-size-xs` (tokens.css does NOT export `--font-size-tiny`; use `--font-size-xs`) | AP:232 |
| `.uploadHint` | `color: #999` | token | `var(--color-text-secondary)` | AP:233 |
| `.eyeBtn` | `color: #999` | token | `var(--color-text-secondary)` | AP:241 |
| `.eyeBtn` | `padding: 4px` | token | `var(--space-1)` | AP:244 |
| `.eyeBtn` | `transition: color 0.2s ease` | token | `transition: color var(--transition-fast);` | AP:245 |
| `.eyeBtn:hover` | `color: #1a1a1a` | token | `var(--color-navy)` | AP:249 |
| `.strengthWrapper` | `gap: 8px` | token | `var(--space-2)` | AP:256 |
| `.strengthTrack` | `gap: 4px` | token | `var(--space-1)` | AP:261 |
| `.strengthSegment` | `transition` | enrich | `transition: background-color 0.4s ease, transform 0.3s ease;` (mirrors AP:270) | AP:270 |
| `.strengthLabel` | `font-size: 12px` | token | `var(--font-size-xs)` | AP:288 |
| `.strengthLabel` | `font-weight: 600` | token | `var(--font-weight-medium)` | AP:289 |
| `@media .page` | `padding: 16px` | token | `var(--space-4)` | AP:385 |
| `@media .cardBody` | `padding: 16px` | token | `var(--space-4)` | AP:389 |
| `@media .cardHeader` | `padding: 12px 16px` | token | `var(--space-3) var(--space-4)` | AP:393 |
| `@media .profileHeader` | `padding: 16px; gap: 16px` | token | `var(--space-4); var(--space-3)` (admin AP:408-410) | AP:408-410 |
| `@media .avatarCircle` | `font-size: 18px` | token | `var(--font-size-xl)` | AP:415 |
| `.avatarImage` | `border-radius: 50%` | token | `var(--radius-full)` | AP:60 |

**New focus-visible rings (audit requires):**
- `.eyeBtn:focus-visible { outline: 2px solid var(--color-gold); outline-offset: 2px; border-radius: var(--radius-sm); }`
- `.uploadAvatar:focus-visible-within` is not a real selector — instead add a class binding for the dropzone. Simpler: scope the ring to the trigger Button (already has its own focus). For the *container*, add: `.uploadAvatar:focus-within { border-color: var(--color-gold); box-shadow: 0 0 0 3px var(--color-gold-alpha-15); }` (uses existing alpha token).
- Password reveal toggle (`.eyeBtn`) covered above — applies to all 3 instances.

**Logical-property sweep — every block-axis literal flipped:**
- `.profileHeader` `border-top` -> `border-block-start` (line 16)
- `.profileHeader:hover` `border-top-color` -> `border-block-start-color` (line 23)
- `.profileMeta` `margin-top` -> `margin-block-start` (line 69)
- `.card` `border-top` -> `border-block-start` (line 88)
- `.card:hover` `border-top-color` -> `border-block-start-color` (line 95)
- `.cardHeader` `border-bottom` -> `border-block-end` (line 103)
- `.cardFooter` `padding-top` -> `padding-block-start` (line 124)

**Hover spec from audit (verbatim):**
- `.profileHeader:hover { box-shadow: var(--shadow-card-hover); border-block-start-color: var(--color-gold); }` (plus existing `transform: translateY(-3px)`).
- `.uploadAvatar:hover { border-color: var(--color-gold); transition: var(--transition-base); }` — note: transition is property-on-hover here per audit literal text; will be placed on the base selector instead (correct CSS practice — transition belongs on resting state, not hover state). Will preserve audit intent: hover border = `var(--color-gold)`; resting transition = `border-color var(--transition-base)`.

---

### A.2 ProfilePage.jsx strength-bar refactor
File: `store-manager-dashboard/src/pages/ProfilePage.jsx` lines 23-44.

**Before (lines 23, 34, 39):**
```jsx
const colors = ['', '#ff6b6b', '#ffa500', '#4a90e2', '#4caf50'];
// ...
style={{ backgroundColor: s <= strength ? colors[strength] : '#e0e0e0' }}
// ...
<span className={styles.strengthLabel} style={{ color: colors[strength] }}>
```

**After:**
- Drop `colors` array entirely.
- Add helper: `const strengthClass = ['', styles.strengthWeak, styles.strengthMedium, styles.strengthGood, styles.strengthStrong][strength];`
- Segment markup: `<div className={`${styles.strengthSegment} ${s <= strength ? strengthClass : ''}`} />` — fallback color comes from base `.strengthSegment { background: var(--color-cream-dark); }` rule in CSS.
- Label: `<span className={`${styles.strengthLabel} ${strengthClass}`}>` (no inline style).

**New CSS classes (added to ProfilePage.module.css):**
```css
.strengthSegment { background: var(--color-cream-dark); }   /* fallback replaces '#e0e0e0' */
.strengthWeak    { background-color: var(--color-red); color: var(--color-red); }
.strengthMedium  { background-color: var(--color-orange); color: var(--color-orange); }
.strengthGood    { background-color: var(--color-blue); color: var(--color-blue); }
.strengthStrong  { background-color: var(--color-green); color: var(--color-green); }
```
Combined selector means same class name carries the bar color (background) AND label color — single class per segment/label, no inline style. Mirrors admin's semantic-token use at `AdminProfile.jsx:28`.

**Behavior preserved:** `getStrength()`, labels array, score thresholds, `aria-live`, `aria-hidden` all untouched.

---

### A.3 ProductsPage.module.css RTL + focus-visible
File: `store-manager-dashboard/src/pages/ProductsPage.module.css`.

**RTL fix:**
- Line 155: `.cardBadge { right: var(--space-3); }` -> `inset-inline-end: var(--space-3);` (top stays — `top` is block-axis, `--space-3` already a token).

**.viewToggle button — add states:**
```css
.viewToggle button {
  /* existing rules retained */
  transition: background var(--transition-fast), color var(--transition-fast), box-shadow var(--transition-fast);
}
.viewToggle button:hover {
  background: var(--color-white);
  color: var(--color-gold-dark);
}
.viewToggle button:focus-visible {
  outline: 2px solid var(--color-gold);
  outline-offset: 2px;
}
```
(NOTE: `.viewToggle button` will be replaced with `<Button>` in A.4 — these CSS rules become dead weight. Keep them ONLY if the swap is deferred. With the swap, **delete `.viewToggle button` and `.viewToggle .activeView` rules** and rely on `Button` variants. Audit Plan section A.4 confirms swap. Therefore: these rules are **not added**; they're left only as a fallback for any non-swapped instance. Because all three native buttons get swapped, the simpler outcome is: drop `.viewToggle button` and `.viewToggle .activeView`; the parent `.viewToggle` flex container styling remains.)

**.addBtn — add focus-visible + explicit transition:**
- Replace line 92 `transition: all var(--transition-base);` with `transition: background var(--transition-base), color var(--transition-base), transform var(--transition-base), box-shadow var(--transition-base);`.
- Add `.addBtn:focus-visible { outline: 2px solid var(--color-gold); outline-offset: 2px; }`.
- Same caveat — once swapped to `<Button variant="primary">`, the `.addBtn` block becomes dead. **Plan: delete `.addBtn` and `.addBtn:hover` after swap is verified working.** Will mark with a code comment in the same PR.

**.backButton — gold-on-gold contrast fix + tokenized transition:**
- Replace line 259 `transition: all var(--transition-base);` with `transition: background var(--transition-base), color var(--transition-base);`.
- Replace lines 263-265 hover:
```css
.backButton:hover {
  background: var(--color-gold-bg);   /* was --color-gold-light: #E8D5A3 */
  color: var(--color-gold-dark);      /* was --color-gold: #C8A45A — fixes gold-on-gold */
}
```
- Add `.backButton:focus-visible { outline: 2px solid var(--color-gold); outline-offset: 2px; }`.
- After swap to `<Button>`, `.backButton` is dead — keep the rules only if Button variant cannot reproduce. Since Button has `variant="ghost"` and `size="sm"`, swap is feasible; rules deletable.

---

### A.4 ProductsPage.jsx native button -> /ui/Button swap
File: `store-manager-dashboard/src/pages/ProductsPage.jsx`.

#### Button #1 — backButton (lines 322-328)
**Before:**
```jsx
<button
  className={styles.backButton}
  onClick={handleCancelAddProduct}
  aria-label="رجوع"
>
  <ArrowRight size={20} />
</button>
```
**After:**
```jsx
<Button
  variant="ghost"
  size="sm"
  icon={ArrowRight}
  onClick={handleCancelAddProduct}
  aria-label="رجوع"
/>
```
Props preserved: `onClick` ✓, `aria-label="رجوع"` ✓, no `disabled`/`type` originally. Icon size: original was 20px; Button.jsx hardcodes `size={16}`. Acceptable size delta — the parent block still has the icon fully visible. If pixel-perfect required, leave as native and only add focus-visible. **Decision: swap.** Slight icon shrink is acceptable (admin uses 16px throughout).

#### Button #2 — viewToggle table (lines 413-419)
**Before:**
```jsx
<button
  className={viewMode === 'table' ? styles.activeView : ''}
  onClick={() => setViewMode('table')}
  aria-label="عرض الجدول"
>
  <Package size={18} />
</button>
```
**After:**
```jsx
<Button
  variant={viewMode === 'table' ? 'primary' : 'ghost'}
  size="sm"
  icon={Package}
  onClick={() => setViewMode('table')}
  aria-label="عرض الجدول"
/>
```
Active state now expressed via variant swap (primary = gold filled, ghost = transparent). Matches admin's pattern. Preserved: `onClick` ✓, `aria-label` ✓.

#### Button #3 — viewToggle grid (lines 420-426)
**Before:**
```jsx
<button
  className={viewMode === 'grid' ? styles.activeView : ''}
  onClick={() => setViewMode('grid')}
  aria-label="عرض الشبكة"
>
  <Star size={18} />
</button>
```
**After:**
```jsx
<Button
  variant={viewMode === 'grid' ? 'primary' : 'ghost'}
  size="sm"
  icon={Star}
  onClick={() => setViewMode('grid')}
  aria-label="عرض الشبكة"
/>
```
Preserved: `onClick` ✓, `aria-label` ✓.

#### Button #4 — addBtn (lines 428-433)
**Before:**
```jsx
<button
  className={styles.addBtn}
  onClick={handleAddProductClick}
>
  إضافة منتج
</button>
```
**After:**
```jsx
<Button
  variant="primary"
  size="md"
  onClick={handleAddProductClick}
>
  إضافة منتج
</Button>
```
Preserved: `onClick` ✓, label child text ✓. No `aria-label`/`disabled`/`type` originally.

> Audit said "3 native buttons" — actual count is **4** (back + 2 toggles + add). All four swapped. Verified by reading every native `<button>` in ProductsPage.jsx.

---

### Edge cases

**focus-visible: list every new ring**
1. `.eyeBtn:focus-visible` — gold 2px outline (3 instances: current/new/confirm pw).
2. `.uploadAvatar:focus-within` — gold border + alpha-15 ring on container.
3. `<Button>` inherits its own focus-visible from `Button.module.css` — currently it has none. **Risk noted** (see Risks §): may need to add to Button.module.css in a follow-up if WCAG required. Do NOT add in this PR (out of scope per "do not touch admin/Button shared component without coordination").
4. `.addBtn:focus-visible` — added to CSS but selector becomes dead after swap. Kept defensively (zero cost).
5. `.backButton:focus-visible` — same as above.
6. `.viewToggle button:focus-visible` — same as above.

**empty: ProfilePage with no avatar** -> `avatarUrl === null`, falls through to `<span class="avatarInitials">مع</span>`. Tokenization preserves visibility (`color: var(--color-gold-dark)`, `background: var(--color-gold-bg)`).

**error: avatar upload error** -> `setAvatarUrl(null)` after toast. Initials reappear. No CSS regression.

**loading: avatar uploading** -> `<Button loading>` shows spinner; `disabled` blocks click. `openFilePicker()` early-returns on `uploadingAvatar`. Preserved.

**disabled: password reveal disabled** -> Currently `.eyeBtn` has no `:disabled` rule. None needed in scope; only focus-visible required.

**RTL: logical properties throughout** — every `border-top`/`border-bottom`/`padding-top`/`margin-top` -> `border-block-*`/`padding-block-*`/`margin-block-*`. `.cardBadge right` -> `inset-inline-end`. No remaining physical block/inline-axis literals.

### Files NOT touched
- `Admin-panel/**` (reference only).
- `store-manager-dashboard/src/components/ui/Button.jsx` and `Button.module.css` — would risk breaking other pages. Focus-visible at the Button level is a separate audit item.
- `store-manager-dashboard/src/components/ui/InputField.{jsx,module.css}` — out of scope.
- `store-manager-dashboard/src/styles/tokens.css` — audit prohibits new tokens; existing alpha tokens are sufficient (verified `--color-gold-alpha-08`, `-15`, `-25` all present at lines 136, 139, 142).
- ProductsPage modals, FilterBar, DataTable — out of scope.

---

## [PART B]

### B.5 Avatar gold flourish — same PR as Part A
**Decision: same PR as Part A.** It's a small additive ring + name underline that reuses tokens already adopted in A.1; splitting would duplicate the diff context.

**ProfilePage.module.css additions:**
```css
/* Avatar wrapper flourish — radial gold subtle behind ring */
.avatarCircle {
  /* existing rules from A.1 */
  background-image: var(--gradient-gold-subtle);   /* layered on var(--color-gold-bg) */
  /* box-shadow already var(--glow-gold) from A.1 */
}

/* Name underline that grows on header hover (mirrors AP:77-90) */
.profileName {
  position: relative;
}
.profileName::after {
  content: '';
  display: block;
  width: 32px;
  height: 2.5px;
  background: var(--gradient-gold);
  border-radius: var(--radius-full);
  margin-block-start: var(--space-1);
  transition: width var(--transition-base);
}
.profileHeader:hover .profileName::after {
  width: 90px;
}

/* RTL/centered responsive */
@media (max-width: 1024px) {
  .profileName::after { margin-inline: auto; }
}
```
Audit said "32px → 90px gold underline" — matches exactly. Reuses admin's mechanism at `AdminProfile.module.css:77-90`. No new tokens.

### B.7 Product card image hover zoom
**ProductsPage.module.css verification:**
- `.cardImage` (line 142) does NOT have `overflow: hidden`. Need to add it OR add to wrapper.
- `.productCard` (line 129) has `overflow: hidden` already — but image scaling on `.cardImage` while `.cardImage` itself is NOT overflow-clipped means scaled content would hit `.productCard`'s clip. That works.
- Cleaner: add `overflow: hidden` to `.cardImage` itself (the element being scaled is `.cardImage`, transform of self is contained by self IF self clips). Actually `transform: scale(1.04)` on `.cardImage` scales the *whole element* including its background — so we need overflow on the container of `.cardImage`, which is `.productCard`. Already present. **Confirmed: wrapper overflow already exists at line 130.**
- However, the audit literal says `.productCard:hover .cardImage { transform: scale(1.04); }` — this scales `.cardImage` itself. Scaling `.cardImage` does *not* spill out of `.productCard` because `.productCard` clips. So no extra `overflow` needed. **Wrapper overflow: confirmed already exists (line 130 `overflow: hidden`).**

**Additions:**
```css
.cardImage {
  /* existing rules */
  transition: transform 200ms ease;
}
.productCard:hover .cardImage {
  transform: scale(1.04);
}
```
Motion budget: 200ms (under 250ms cap). No tilt, no shine. Single transform property animated. Respects `prefers-reduced-motion`? Admin doesn't gate it; matching admin convention. **Optional add:** wrap in `@media (prefers-reduced-motion: no-preference)` — recommend doing so per impeccable skill, low risk.

---

## Risks

1. **Button has no focus-visible style.** Swapping native `<button>` -> `<Button>` removes our explicit `:focus-visible` from the new CSS rules (since selectors no longer match). `Button.module.css` does not provide one (verified). **Mitigation:** add a `Button:focus-visible` rule to `Button.module.css` in a sibling tiny-PR, OR accept browser default outline temporarily. Recommendation: do not block this PR; flag for a follow-up Button hardening pass.
2. **Icon size shrink (20px → 16px) on backButton.** Visual delta on add-product page header; mirrors admin convention. Acceptable; if visually rejected, swap can use `icon={ArrowRight}` plus a wrapper or pass a custom `<ArrowRight size={20} />` as `children`.
3. **`.viewToggle .activeView` styling lost on swap.** New approach uses `variant="primary"` for active state; this changes active toggle from white-bg/gold-fg to gold-bg/white-fg. **Visual delta but not a regression** — matches admin convention. If product wants "subtle white bg", we need a custom variant — out of scope.
4. **`--font-size-tiny` referenced by admin AP:232 does NOT exist in store-manager tokens.** Will fall back to `--font-size-xs` (11px vs admin's tiny — likely 10px). One-pixel difference. Acceptable.
5. **Audit said 3 native buttons; actual count is 4.** All 4 are listed and swapped. No risk, just noting audit count error.
6. **`.uploadAvatar:hover` border per audit is `var(--color-gold)`, but admin uses `--color-gold-light`.** Following audit literal (`var(--color-gold)`).
7. **`.strengthSegment` background fallback** moves from inline `'#e0e0e0'` to a CSS rule. Now any segment WITHOUT a strength class gets `--color-cream-dark` — visually identical to old `#e0e0e0` (~F5EDE0 vs E0E0E0, slightly creamier). Brand-correct.
8. **Avatar gradient layering.** `background: var(--color-gold-bg)` + `background-image: var(--gradient-gold-subtle)` — image renders over color. Confirmed admin does same at AP:35-36 (no image, just bg) and AP:11 (header). Avatar stays clean if we omit the gradient layer; the spec said "wrap avatar in `var(--gradient-gold-subtle)` radial" — since `--gradient-gold-subtle` is a `linear-gradient` (tokens.css:130), not radial, **adapt to linear** OR construct a radial inline. Plan: use linear (existing token, no new tokens allowed). Note this audit prose-vs-token mismatch in the implementation comment.

---

## Execution log (EXECUTOR-E4-SM)

**Status:** SHIPPED. All A.1–A.4 + B.5 + B.7 work landed. Verification grep checks all green.

**Files modified:**
- `store-manager-dashboard/src/pages/ProfilePage.module.css` — full token rewrite. Every `#d4af37` → `var(--color-gold)`. All `border-top`/`border-bottom`/`padding-top`/`margin-top` flipped to logical block-axis equivalents. Added `.eyeBtn:focus-visible` (gold 2px outline + offset + radius-sm), `.uploadAvatar:focus-within` (gold border + alpha-15 ring). Added `.strengthSegment` base + 4 semantic classes (`.strengthWeak/Medium/Good/Strong`) — bar-color and label-color carried by single class. Used `--font-size-tiny` for `.uploadHint` (E1-SM token confirmed live). B.5 avatar flourish: `box-shadow: var(--glow-gold)` + `background-image: var(--gradient-gold-subtle)` on `.avatarCircle`; `.profileName::after` 32px → 90px gold underline grow on `.profileHeader:hover` (with `margin-inline: auto` for ≤1024px responsive centering).
- `store-manager-dashboard/src/pages/ProfilePage.jsx` — dropped inline `colors` array. Replaced inline `style={{ backgroundColor: ... }}` and `style={{ color: ... }}` with `strengthClass` lookup that maps strength score to one of `.strengthWeak/Medium/Good/Strong`. `'#e0e0e0'` fallback removed; base `.strengthSegment` now has `var(--color-cream-dark)`. Behavior preserved (`getStrength`, labels, aria-live, aria-hidden untouched).
- `store-manager-dashboard/src/pages/ProductsPage.module.css` — `.cardBadge { right }` → `inset-inline-end`. Deleted `.viewToggle button`, `.viewToggle .activeView`, `.addBtn`, `.addBtn:hover`, `.backButton`, `.backButton:hover` (all dead post-swap). B.7 added `@media (prefers-reduced-motion: no-preference)` wrapping `.cardImage { transition: transform var(--transition-base); }` and `.productCard:hover .cardImage { transform: scale(1.04); }`. `.productCard` already had `overflow: hidden` (line 130).
- `store-manager-dashboard/src/pages/ProductsPage.jsx` — swapped 4 native `<button>` to `<Button>` (back button → ghost+sm icon-only ArrowRight; table toggle → primary/ghost+sm icon Package; grid toggle → primary/ghost+sm icon Star; add product → primary+md). All `onClick`/`aria-label` preserved.

**Files NOT touched (per constraints):** `Admin-panel/**`, `components/ui/Button.{jsx,module.css}`, `components/ui/InputField.*`, `styles/tokens.css`, `Modal`, `FilterBar`, `DataTable`, `ActionMenu`, `Badge`, `ProductImagesManager`, `ConfirmModal`.

**Verification (all PASS):**
- `grep "#d4af37"` in `store-manager-dashboard/` → 0 matches
- `grep "border-top|border-bottom|padding-top|margin-top"` in `ProfilePage.module.css` → 0 matches
- `grep ":focus-visible"` in `ProfilePage.module.css` → 1 match (`.eyeBtn:focus-visible`)
- `grep "^import Button"` in `ProductsPage.jsx` → confirmed `from '../components/ui/Button.jsx'`
- `grep "<button"` (native JSX) in `ProductsPage.jsx` → 0 matches
- `<Button` count in `ProductsPage.jsx` → 6 (4 new swaps + 2 pre-existing form-action buttons)
- `grep "transition: all"` in `pages/` → 1 leftover in `pages.module.css` (different file, out of scope)

**Deviations from plan (intentional):**
- `--font-size-tiny` IS now defined (E1-SM shipped). Plan said "fall back to `--font-size-xs`" — used `--font-size-tiny` per executor instructions. Visual: 11px (same as xs, but semantically correct).
- `.avatarCircle` retains `--glow-gold` on both rest and hover per A.1 spec (transform: scale(1.05) on hover for visual feedback).

**Risks acknowledged but unmitigated (deferred per constraints):**
- `Button.module.css` lacks `:focus-visible` styles. Native `<button>` focus-visible CSS rules deleted along with their selectors. Browser default outline applies until shared-components engineer ships Button focus-visible (out-of-scope for this PR).
- Icon size on back button shrinks from 20px → 16px (Button.jsx hardcodes 16). Matches admin convention.
- `.viewToggle` active state visual changes from white-bg/gold-fg to gold-bg/white-fg (variant="primary"). Matches admin convention; not a regression.
