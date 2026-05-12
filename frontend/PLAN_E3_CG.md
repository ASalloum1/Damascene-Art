# Plan: E3-CG (Account / Transactional)

PLAN-ONLY. No edits.

## Skills consulted

- `frontend/.agents/skills/impeccable/SKILL.md` — register-fit (these are *transactional* surfaces inside a brand-leaning storefront, so the **product** register applies: clarity > flair, no side-stripes, no glassmorphism, no bouncy easing, no `#000`/`#fff`, no em dashes, motion ≤250ms). The audit's category-reflex test ("don't reflex into ecom = cream + gold") applies; quietness wins over decoration.
- `frontend/.agents/skills/impeccable/reference/audit.md` — drove §2.8/§2.9/§2.10 fix grammar and the P0–P3 severity scale used here.
- `frontend/.agents/skills/impeccable/reference/polish.md` — drift taxonomy `[T] / [O] / [C]`. Used to classify each delta below: hex blocks = `[T]`, bespoke loading text = `[O]`, side-stripe = `[C]`.
- `frontend/.agents/skills/frontend-design/SKILL.md` — quiet-luxury commitment; the selected radio "lit" state and ConfirmModal adoption follow the "implementation-complexity matches vision" rule.
- `vercel-react-best-practices` — consulted only on the Stripe runtime-token read (A.1.c). Conclusion: read inside `useEffect` after first paint, memoize `elementsOptions` against the read value (already memoized; we just swap the literal). No `useMemo`/`useCallback` premature optimization elsewhere.

Source of truth for "admin quality bar" is the Admin-panel codebase plus the impeccable laws. Six admin reference patterns this plan relies on (mirrored from `AUDIT_CUSTOMER_GUEST.md` §0):

| Ref | Path | What it teaches this plan |
|-----|------|---------------------------|
| R1 | `Admin-panel/src/components/ui/Button.module.css:11-18` | Explicit transition list + `:active` press feedback (already adopted by E1-CG). |
| R2 | `Admin-panel/src/components/ui/StatCard.module.css:9-18` | Card hover signature: `translateY(-3px)` + reveal-on-hover `border-block-start: 3px solid var(--color-gold)`. Drives A.3 statCard fix. |
| R3 | `Admin-panel/src/components/ui/InputField.module.css:1-99` | Label → input → errorMsg → hint anatomy with `aria-invalid` shake; required asterisk. The upgraded customer-guest InputField (E1-CG A.5) implements this; A.1/A.8 migrate Checkout + CustomOrder fields onto the new API. |
| R4 | `Admin-panel/src/components/ui/EmptyState.module.css:1-55` | Floating icon + fadeInUp staggered title/desc. Customer-guest port lives in `customer-guest/src/components/EmptyState.{jsx,module.css}` after E1-CG B.2. |
| R5 | `Admin-panel/src/components/ui/DataTable.module.css:84-108` | Row hover = gold-bg + `border-inline-start: 3px solid var(--color-gold)`. Drives A.3 orderRow + A.5 MyOrders + A.6 reviews list hover. |
| R7 | `Admin-panel/src/components/ui/Modal.module.css` + `ConfirmModal.jsx` | ConfirmModal contract for destructive actions. Drives A.4. |

---

## Dependencies on E1-CG

E3-CG cannot start until E1-CG ships. Concrete contracts E3-CG consumes:

| Contract from E1-CG | Where it lands | E3-CG consumer |
|---|---|---|
| Token rename `--color-red` → `--color-error`, `--color-green` → `--color-success`, `--color-orange` → `--color-warning` (and `-bg` variants) | `tokens.css` aliases already exist; consumer renames done in PLAN_E1_CG.md A.2 | Already applied to ConfirmationPage.module.css:12 (`--color-green`→`--color-success`) and TrackingStep.module.css:27/49/63 by E1. **Verification step here, not duplication**. |
| `--color-cream-light` references → `var(--color-cream-dark)` (no new token) | E1 A.1.a; consumer = `AddressesPage.module.css:43` | E3-CG verifies in A.4. |
| `--color-gold-alpha-20` references → `var(--color-gold-alpha-25)` (no new token) | E1 A.1.c; consumer = `CustomOrderPage.module.css:77` | E3-CG verifies in A.8. |
| `--color-white-alpha-70` token added | E1 A.1.b in `tokens.css` | Not directly consumed by E3-CG pages, but unblocks global.css (E4 territory). E3-CG verifies token presence only. |
| Button parity (`loading` prop, explicit transition list, `:active scale(0.97)`, `aria-busy`) | E1 A.4 | Not migrated by E3-CG in this round (existing `disabled={isLoading}` pattern keeps working — additive API). Optional: switch `Button` consumers from `disabled={isLoading}` text-swap to `loading={isLoading}` prop. **Decision: defer to a polish pass to keep E3 diff minimal.** |
| InputField parity (`error`, `hint`, `required`, `suffix`, `aria-invalid`, `aria-describedby`, `.inputError` shake) | E1 A.5 | E3-CG migrates Checkout (A.1) and CustomOrder (A.8) field consumers. Login/Register `.errorMessage` block stays as-is for non-field errors but adopts the new keyframe (already shipped in module via E1 A.3.a/b). |
| Skeleton primitive (`<Skeleton variant="row|card|image" count={n} />`) | E1 B.1 | E3-CG uses in MyOrders (A.5), MyReviews (A.6), Wishlist (A.7), Addresses (A.4), Checkout addresses-load (A.1). |
| EmptyState primitive (`<EmptyState icon title description actionLabel onAction />`) | E1 B.2 | E3-CG uses in Wishlist (A.7); audit candidates for MyOrders/MyReviews (Part B #5). |

If E1-CG ships partially (atoms but no Skeleton/EmptyState), E3-CG defers A.5/A.6/A.7 loading/empty refactors and leaves the existing inline blocks. Stop-gap only.

---

## [PART A]

### A.1 CheckoutPage

Targets: `customer-guest/src/pages/CheckoutPage.{jsx,module.css}`.

#### A.1.a `.radioCard` selected/hover/focus state — audit Part B #7 lit state

Before (`CheckoutPage.module.css:54-71`):

```css
.radioCard {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-sm);
  margin-block-end: var(--space-2);
  border: 1px solid var(--color-cream-mid);
  cursor: pointer;
  font-size: var(--font-size-sm);
  font-family: var(--font-arabic);
  color: var(--color-navy-light);
}

.radioCard input { accent-color: var(--color-gold); cursor: pointer; }
```

After:

```css
.radioCard {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-sm);
  margin-block-end: var(--space-2);
  border: 1px solid var(--color-cream-mid);
  background: var(--color-white);
  cursor: pointer;
  font-size: var(--font-size-sm);
  font-family: var(--font-arabic);
  color: var(--color-navy-light);
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast),
    color var(--transition-fast);
  position: relative;
}

.radioCard:hover {
  background: var(--color-gold-alpha-08);
  border-color: var(--color-gold-light);
}

.radioCard:focus-within {
  border-color: var(--color-gold);
  box-shadow: var(--glow-gold);
  outline: none;
}

/* Selected state — admin DataTable selected-row pattern (R5) */
.radioCard:has(input:checked) {
  border-inline-start: 3px solid var(--color-gold);
  background: var(--color-gold-bg);
  color: var(--color-navy);
}

.radioCard:has(input:checked)::after {
  content: '';
  position: absolute;
  top: var(--space-3);
  inset-inline-end: var(--space-3);
  width: 18px;
  height: 18px;
  background: var(--color-gold);
  border-radius: var(--radius-full);
  /* Lucide Check glyph rendered via the JSX layer for icon parity — see jsx note */
}

.radioCard input { accent-color: var(--color-gold); cursor: pointer; }

@media (prefers-reduced-motion: reduce) {
  .radioCard { transition: none; }
}
```

Note on `:has(input:checked)`: modern (Chromium 105 / Safari 15.4 / Firefox 121). The graceful degradation is the visible `accent-color: var(--color-gold)` on the radio dot itself, which still renders pre-`:has()` so the user sees *something*. Acceptable per audit's browser-support stance.

JSX side (`CheckoutPage.jsx:352-372`): keep the existing `<label className={styles.radioCard}>` shape but add a Lucide `Check` glyph (admin's selected-row signifier). Two changes:

```diff
-import { MapPin, Truck, CreditCard, Plus } from 'lucide-react';
+import { MapPin, Truck, CreditCard, Plus, Check } from 'lucide-react';
```

```diff
-<label className={styles.radioCard}>
+<label className={`${styles.radioCard} ${shippingSpeed === 'normal' ? styles.radioCardChecked : ''}`}>
   <input
     type="radio"
     name="shipping"
     value="normal"
     checked={shippingSpeed === 'normal'}
     onChange={() => setShippingSpeed('normal')}
   />
-  شحن عادي — ٣٥$ (٧-١٢ يوم)
+  <span className={styles.radioCardLabel}>شحن عادي — ٣٥$ (٧-١٢ يوم)</span>
+  {shippingSpeed === 'normal' ? (
+    <Check size={14} className={styles.radioCheckGlyph} aria-hidden="true" />
+  ) : null}
 </label>
```

(Same for the `'fast'` radio.) The `radioCardChecked` modifier is redundant with `:has(input:checked)` but provides the IE-style fallback path for older browsers. The Lucide `Check` glyph sits in the top-end corner of the gold dot — admin's exact sensibility.

CSS additions for the glyph (replace the `::after` pseudo-block above with a real SVG positioning rule):

```css
.radioCheckGlyph {
  position: absolute;
  top: var(--space-3);
  inset-inline-end: var(--space-3);
  color: var(--color-gold);
  flex-shrink: 0;
}

.radioCardLabel {
  flex: 1;
}
```

Severity addressed: P2 (audit §2.8 — "selecting a shipping option *looks the same as not selecting*").

#### A.1.b `.inlineForm` border re-shape

Before (`CheckoutPage.module.css:73-79`):

```css
.inlineForm {
  margin-block-start: var(--space-4);
  padding: var(--space-4);
  border: 1px dashed var(--color-cream-mid);
  border-radius: var(--radius-md);
  background: var(--color-cream);
}
```

After:

```css
.inlineForm {
  margin-block-start: var(--space-4);
  padding: var(--space-4);
  border: 1px solid var(--color-cream-mid);
  border-radius: var(--radius-md);
  background: var(--color-cream-dark);
}
```

Justification: dashed border reads utilitarian (audit §2.8 P3); solid + tinted-bg sits inside quiet-luxury vocabulary. Tint shifts from `--color-cream` (matches page bg, low contrast against the card) to `--color-cream-dark` (subtle elevation cue, mirrors the AddressesPage card-on-card sensibility from E1 A.1.a).

#### A.1.c Stripe `colorPrimary` literal hex → token runtime read

Before (`CheckoutPage.jsx:90-100`):

```jsx
const elementsOptions = useMemo(() => ({
  clientSecret,
  locale: 'ar',
  appearance: {
    theme: 'stripe',
    variables: {
      colorPrimary: '#C8A45A',
      fontFamily: 'Tajawal, system-ui, sans-serif',
    },
  },
}), [clientSecret]);
```

After:

```jsx
const [goldHex, setGoldHex] = useState('#C8A45A'); // SSR-safe literal fallback (matches token value)

useEffect(() => {
  // Wait for :root to render (works post-mount; CSS vars resolve at this point).
  if (typeof window === 'undefined') return;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue('--color-gold')
    .trim();
  if (value) setGoldHex(value);
}, []);

const elementsOptions = useMemo(() => ({
  clientSecret,
  locale: 'ar',
  appearance: {
    theme: 'stripe',
    variables: {
      colorPrimary: goldHex,
      fontFamily: 'Tajawal, system-ui, sans-serif',
    },
  },
}), [clientSecret, goldHex]);
```

**Timing risk and mitigation** (orchestrator constraint): the existing `requestClientSecret` is user-triggered and runs *after* the page has painted, so `:root` is guaranteed to have rendered the token by the time `<Elements>` mounts. The `useEffect` reads on mount; the literal `#C8A45A` matches `tokens.css:8` so even if the runtime read fails (e.g. shadow DOM, headless), Stripe still renders gold-correct. The stale-read window (between mount and the effect firing) is the literal hex — same value, same render result. Net: no flicker.

**Why not read inline in `useMemo`**: SSR/test environments where `document` is undefined would throw. The hook pattern guards that and lets us fall back cleanly.

Cite the existing init pattern: customer-guest does not have a global theme runtime read today; this is a new pattern. The sibling pattern in admin (`Admin-panel/src/utils/theme.ts` if any) is not consumed here. Net: this is the first runtime-token read in customer-guest. **Document with a comment so the next engineer knows the fallback value tracks `tokens.css:8`**:

```jsx
// Keep this fallback in sync with --color-gold in tokens.css.
const [goldHex, setGoldHex] = useState('#C8A45A');
```

#### A.1.d Address-form fields → upgraded `<InputField>` with required/error/hint

The four address fields (`street`, `city`, `zip_code`, `country`) plus the secondary phone all currently render via the upgraded InputField but **without** the `required`, `error`, or `hint` props. The page-level `formError` state (`CheckoutPage.jsx:76, 319-321`) is rendered as a separate `<p className={styles.errorMsg}>` below all four fields — this is the inline-error pattern the audit calls out as `[O]`.

Migration: split the single page-level error into per-field errors when the validation triggers it.

Before (`CheckoutPage.jsx:156-163`):

```jsx
const handleAddAddress = async (e) => {
  e.preventDefault?.();
  setFormError('');
  const { street, city, zip_code, country } = addressForm;
  if (!street.trim() || !city.trim() || !zip_code.trim() || !country.trim()) {
    setFormError('جميع الحقول مطلوبة');
    return;
  }
```

After:

```jsx
const [fieldErrors, setFieldErrors] = useState({});

const handleAddAddress = async (e) => {
  e.preventDefault?.();
  setFormError('');
  const { street, city, zip_code, country } = addressForm;
  const next = {};
  if (!street.trim()) next.street = 'مطلوب';
  if (!city.trim()) next.city = 'مطلوب';
  if (!zip_code.trim()) next.zip_code = 'مطلوب';
  if (!country.trim()) next.country = 'مطلوب';
  if (Object.keys(next).length) {
    setFieldErrors(next);
    setFormError('يرجى تعبئة الحقول المطلوبة');
    return;
  }
  setFieldErrors({});
```

InputField call site (lines 277-308) gains `required` + `error`:

```diff
 <InputField
   label="الشارع"
   name="street"
   placeholder="Al Hamra Street"
   value={addressForm.street}
   onChange={handleFieldChange}
   disabled={isSubmittingAddress}
+  required
+  error={fieldErrors.street}
 />
```

(Same for `city`, `zip_code`, `country`.) Page-level `formError` block at line 319-321 stays — it's the *form-level* "couldn't submit" message, not a field error. After this change the page has zero one-off inline error styles for *fields*; the page-level summary message is still a single `<p className={styles.errorMsg}>`, which is fine — it's a form-level submission error, not a field-shape error, and the InputField anatomy doesn't replace that role.

Address-list states:
- Loading state at line 259-260: `<p className={styles.stateMsg}>جاري تحميل العناوين...</p>` → `<Skeleton variant="row" count={3} />` (E1-CG B.1).
- Load error state at line 261-262: stays as `<p className={styles.errorMsg}>` — it's a page-level fetch error with retry semantics. Fine.

#### A.1.e Edge cases for CheckoutPage

- **focus-visible**: `:focus-within` on `.radioCard` covers the radio inside; existing `.field:focus-visible` on InputField (E1) covers form inputs.
- **empty**: zero addresses → `setShowAddForm(true)` flow already handles it (jsx:127-133).
- **error**: address-load 4xx/5xx → `loadError` banner. Field validation errors → per-field `aria-invalid` via upgraded InputField.
- **loading**: addresses fetch → Skeleton; payment intent prep → `isPreparingPayment` already disables button.
- **disabled**: `isSubmittingAddress` already wired across all four fields; `isPaying` disables Stripe submit.
- **RTL**: `border-inline-start` (selected radio); `inset-inline-end` (Check glyph). All logical.

---

### A.2 LoginPage + RegisterPage

Targets: `customer-guest/src/pages/LoginPage.{jsx,module.css}`, `customer-guest/src/pages/RegisterPage.{jsx,module.css}`.

#### A.2.a Hex error blocks → token-driven via E1-CG migration

E1-CG A.3.a/b *already* migrated `LoginPage.module.css:117-128` and `RegisterPage.module.css:57-66` from `#fee/#f99/#c33` to `var(--color-error-bg) / var(--color-error)`, and replaced the local 3-stop `@keyframes shake` with the admin 6-stop curve. **E3-CG verifies** these rename diffs landed.

The `.errorMessage` block in both files is a **form-level** banner (e.g. "يرجى ملء جميع الحقول"). It's not a field-level error, so it doesn't migrate to `<InputField error="…" />` — that's a different shape (the field knows about the field's own error, not a multi-field validation summary). Verdict: keep `.errorMessage` block as-is post-E1; do not duplicate.

For **field-level errors** (e.g. invalid email format, password too short): these don't exist in LoginPage/RegisterPage today. The validation pattern is "check all fields, set one form-level error." This plan **does not** introduce per-field validation in Login/Register — it would require new logic and is out of E3-CG scope. Field-level error API is wired in InputField for consumers that want it; Login/Register stay as form-summary-only.

#### A.2.b `:focus-visible` on auxiliary buttons

Before (`LoginPage.module.css:50-57, 96-103, 72-84`):

```css
.forgotLink {
  color: var(--color-gold);
  cursor: pointer;
  background: none;
  border: none;
  font-size: var(--font-size-xs);
  font-family: var(--font-arabic);
}

.registerBtn {
  background: transparent;
  border: none;
  color: var(--color-gold);
  font-weight: 700;
  cursor: pointer;
  font-family: var(--font-arabic);
}

.socialBtn {
  flex: 1;
  padding: var(--space-3);
  border: 1px solid var(--color-cream-mid);
  border-radius: var(--radius-md);
  background: var(--color-white);
  cursor: pointer;
  font-size: var(--font-size-sm);
  font-family: var(--font-arabic);
  text-align: center;
  color: var(--color-navy-light);
  transition: background var(--transition-fast);
}
```

After (additions only):

```css
.forgotLink {
  /* …existing… */
  border-radius: var(--radius-sm);
  padding: var(--space-1) var(--space-2);
  margin: calc(-1 * var(--space-1)) calc(-1 * var(--space-2));
  transition: color var(--transition-fast), background-color var(--transition-fast);
}

.forgotLink:hover {
  color: var(--color-gold-dark);
}

.forgotLink:focus-visible {
  outline: none;
  box-shadow: var(--glow-gold);
}

.registerBtn {
  /* …existing… */
  border-radius: var(--radius-sm);
  padding: var(--space-1) var(--space-2);
  margin: calc(-1 * var(--space-1)) calc(-1 * var(--space-2));
  transition: color var(--transition-fast);
}

.registerBtn:hover {
  color: var(--color-gold-dark);
}

.registerBtn:focus-visible {
  outline: none;
  box-shadow: var(--glow-gold);
}

.socialBtn {
  /* …existing… */
  transition: background var(--transition-fast), border-color var(--transition-fast),
    box-shadow var(--transition-fast);
}

.socialBtn:focus-visible {
  outline: none;
  border-color: var(--color-gold);
  box-shadow: var(--glow-gold);
}
```

(Same `loginBtn` treatment in `RegisterPage.module.css:48-55`.)

The negative-margin trick around `padding` keeps the focus ring's outer footprint identical to the un-padded baseline so layout doesn't shift on focus. Admin uses this trick on inline action links.

#### A.2.c `.rememberLabel` touch target

Before (`LoginPage.module.css:37-43`):

```css
.rememberLabel {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  cursor: pointer;
  color: var(--color-navy-light);
}
```

After:

```css
.rememberLabel {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  cursor: pointer;
  color: var(--color-navy-light);
  min-height: 44px;
}
```

WCAG 2.5.5 (target size, AA). Touch-target P2 from audit §2.9.

#### A.2.d Edge cases for Login/Register

- **focus-visible**: covered for `.forgotLink`, `.registerBtn`, `.loginBtn`, `.socialBtn`. `Button` (primary) already has it via E1-CG.
- **empty**: form starts empty; first submit triggers form-level "fill all fields" message.
- **error**: post-E1, `.errorMessage` uses tokens + 6-stop shake. Reduced-motion guard already added globally in E1 A.5.b's InputField CSS, but the page-level `.errorMessage` shake is a *separate* keyframe in the page module CSS — verify E1 A.3.a includes a `prefers-reduced-motion` guard around the local shake. **If it does not, E3-CG adds the guard** (small follow-up).
- **loading**: `disabled={isLoading}` on the Button changes the children to "جاري…". Optional E1-Button `loading` prop migration deferred.
- **disabled**: existing `disabled` flows through.
- **RTL**: all spacing logical.

---

### A.3 AccountPage

Target: `customer-guest/src/pages/AccountPage.{jsx,module.css}`.

#### A.3.a `.statCard` admin-signature hover (R2)

Before (`AccountPage.module.css:28-40`):

```css
.statCard {
  background: var(--color-white);
  border-radius: var(--radius-lg);
  padding: var(--space-5);
  text-align: center;
  box-shadow: var(--shadow-xs);
  cursor: pointer;
  transition: box-shadow var(--transition-fast);
}

.statCard:hover {
  box-shadow: var(--shadow-sm);
}
```

After:

```css
.statCard {
  background: var(--color-white);
  border-radius: var(--radius-lg);
  padding: var(--space-5);
  text-align: center;
  box-shadow: var(--shadow-xs);
  cursor: pointer;
  border-block-start: 3px solid transparent;
  transition:
    box-shadow var(--transition-fast),
    transform var(--transition-fast),
    border-block-start-color var(--transition-fast);
}

.statCard:hover {
  box-shadow: var(--shadow-card-hover);
  transform: translateY(-3px);
  border-block-start-color: var(--color-gold);
}

.statCard:focus-visible {
  outline: none;
  box-shadow: var(--glow-gold);
  border-block-start-color: var(--color-gold);
}

@media (prefers-reduced-motion: reduce) {
  .statCard,
  .statCard:hover { transform: none; transition: none; }
}
```

Mirrors admin StatCard (R2). The `border-block-start: 3px solid transparent` reserves the 3px gutter so the `translateY(-3px)` doesn't visually clip into the card above. Reduced-motion guard.

#### A.3.b `.orderRow` hover + `.trackBtn` polish

Before (`AccountPage.module.css:79-119`):

```css
.orderRow {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-block: var(--space-3);
  border-block-end: 1px solid var(--color-cream-mid);
  font-size: var(--font-size-sm);
  gap: var(--space-3);
}

.trackBtn {
  background: transparent;
  border: none;
  color: var(--color-gold);
  cursor: pointer;
  font-weight: 600;
  font-family: var(--font-arabic);
  font-size: var(--font-size-sm);
  white-space: nowrap;
}
```

After:

```css
.orderRow {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-block: var(--space-3);
  padding-inline: var(--space-3);
  margin-inline: calc(-1 * var(--space-3));
  border-block-end: 1px solid var(--color-cream-mid);
  border-inline-start: 3px solid transparent;
  font-size: var(--font-size-sm);
  gap: var(--space-3);
  transition:
    background-color var(--transition-fast),
    border-inline-start-color var(--transition-fast);
}

.orderRow:hover {
  background: var(--color-gold-bg);
  border-inline-start-color: var(--color-gold);
}

.trackBtn {
  background: transparent;
  border: none;
  color: var(--color-gold);
  cursor: pointer;
  font-weight: 600;
  font-family: var(--font-arabic);
  font-size: var(--font-size-sm);
  white-space: nowrap;
  border-radius: var(--radius-sm);
  padding: var(--space-1) var(--space-2);
  transition:
    color var(--transition-fast),
    background-color var(--transition-fast);
}

.trackBtn:hover {
  background: var(--color-gold-alpha-08);
  color: var(--color-gold-dark);
}

.trackBtn:focus-visible {
  outline: none;
  box-shadow: var(--glow-gold);
}
```

The negative `margin-inline` lets the row's hover bg paint flush to the card's edges (admin DataTable trick R5) without changing the card's outer padding. `border-inline-start: 3px solid transparent` reserves the gutter so the hover accent doesn't shift the row.

Note: `.trackBtn` text "تتبع ←" bakes a literal arrow. Audit §2.7 flagged this for CartPage (different file). Out of E3-CG scope to wholesale icon-migrate — keeping the text-arrow here for brevity, but flagged as a polish follow-up. The Lucide icon migration would change the line to `<button>تتبع <ChevronLeft size={14} /></button>` (RTL: ChevronLeft points "next" in RTL contexts).

#### A.3.c `console.log` in JSX

`AccountPage.jsx` has no `console.log` — clean. (`MyOrdersPage.jsx:139` and `MyReviewsPage.jsx:133, 142` do; addressed in A.5/A.6.)

#### A.3.d Edge cases for AccountPage

- **focus-visible**: added on `.statCard`, `.trackBtn`. `.statCard` already has `tabIndex={0}` + Enter/Space handlers (jsx:99-104).
- **empty**: stat counts have a `…` skeleton placeholder (jsx:111-115) — keeping. `loadingCounts` resolves from `Promise.allSettled`.
- **error**: per-stat errors map to `null` displayed as `—` (formatCount line 25). Graceful.
- **loading**: skeleton already wired for stat counts. Profile-form section is pure form (no async state).
- **disabled**: form fields don't currently wire `disabled` because there's no async submit — keeping.
- **RTL**: `border-inline-start` (orderRow), `inset-inline-end` (none here). Logical.

---

### A.4 AddressesPage (incl. ConfirmModal)

Target: `customer-guest/src/pages/AddressesPage.{jsx,module.css}`.

#### A.4.a Verify E1-CG drift fixes landed

E1-CG A.1.a fixes:
- Line 43: `var(--color-cream-light, #faf7f0)` → `var(--color-cream-dark)`.
- Lines 85, 92, 94, 123: drop the `(--color-error, #c0392b)` dead hex fallbacks.

E3-CG verifies these are present before adding hover/focus on top.

#### A.4.b `.deleteBtn` `:focus-visible`

Before (`AddressesPage.module.css:76-100`):

```css
.deleteBtn {
  /* …existing… */
  transition: background-color var(--transition-fast), border-color var(--transition-fast);
}

.deleteBtn:hover:not(:disabled) {
  background-color: var(--color-error);
  color: var(--color-white);
  border-color: var(--color-error);
}

.deleteBtn:disabled { opacity: 0.5; cursor: not-allowed; }
```

After (additions):

```css
.deleteBtn {
  /* …existing post-E1… */
  transition: background-color var(--transition-fast), border-color var(--transition-fast),
    color var(--transition-fast), box-shadow var(--transition-fast);
}

.deleteBtn:focus-visible {
  outline: none;
  box-shadow: var(--glow-error);
  border-color: var(--color-error);
}
```

#### A.4.c ConfirmModal for delete

Audit §2.10 flags this P1: `handleDelete` (jsx:90-111) issues an immediate destructive `POST /api/customers/addresses/delete` with no confirmation. Since address deletion is *one-shot, irreversible, canonical data* (per orchestrator's guidance — distinct from cart-remove which gets the undo-toast pattern), ConfirmModal is the right craft choice.

**Dependency check**: `customer-guest/src/components` has no `ConfirmModal.jsx` today. Admin has it at `Admin-panel/src/components/ui/ConfirmModal.jsx`. The orchestrator constraint says "verify presence; if absent, request from foundation."

Decision: ConfirmModal is **NOT** in E1-CG's scope (E1-CG B.1 is Skeleton; B.2 is EmptyState; ConfirmModal is not enumerated). Therefore E3-CG **requests** that E1-CG add a ConfirmModal port (admin-parity) before E3-CG starts. **Risk logged in §Risks below**.

If E1-CG ships ConfirmModal, the AddressesPage migration is:

JSX changes (`AddressesPage.jsx`):

```diff
+import { useState, useEffect } from 'react';
+import { ConfirmModal } from '../components/ConfirmModal.jsx';
 // …existing imports…

 export function AddressesPage() {
   /* …existing state… */
+  const [pendingDeleteId, setPendingDeleteId] = useState(null);

-  const handleDelete = async (addressId) => {
-    setDeletingId(addressId);
+  const requestDelete = (addressId) => setPendingDeleteId(addressId);
+
+  const confirmDelete = async () => {
+    if (!pendingDeleteId) return;
+    setDeletingId(pendingDeleteId);
     try {
       const response = await fetch(
         `${baseUrl}/api/customers/addresses/delete`,
         buildRequestInit({
           method: 'POST',
           includeAuth: true,
-          body: JSON.stringify({ address_id: addressId }),
+          body: JSON.stringify({ address_id: pendingDeleteId }),
         }),
       );
       const data = await response.json().catch(() => ({}));
       if (!response.ok) throw new Error(data.message || `خطأ: ${response.status}`);
-      setAddresses((prev) => prev.filter((a) => a.id !== addressId));
+      setAddresses((prev) => prev.filter((a) => a.id !== pendingDeleteId));
     } catch (err) {
       setError(err.message || 'فشل حذف العنوان');
     } finally {
       setDeletingId(null);
+      setPendingDeleteId(null);
     }
   };
```

Render block changes:

```diff
 <button
   type="button"
   className={styles.deleteBtn}
-  onClick={() => handleDelete(address.id)}
+  onClick={() => requestDelete(address.id)}
   disabled={deletingId === address.id}
   aria-label="حذف العنوان"
 >
   <Trash2 size={18} />
 </button>
```

Add at the bottom of the component:

```jsx
<ConfirmModal
  isOpen={pendingDeleteId !== null}
  onClose={() => setPendingDeleteId(null)}
  onConfirm={confirmDelete}
  title="حذف العنوان"
  message="هل أنت متأكد من حذف هذا العنوان؟ لا يمكن التراجع عن هذا الإجراء."
  confirmLabel="حذف"
  cancelLabel="إلغاء"
  danger
  loading={deletingId !== null}
/>
```

Mirrors `Admin-panel/src/components/ui/ConfirmModal.jsx` exactly (same prop API). The Arabic copy follows the impeccable shared laws (no em dashes, calm tone).

#### A.4.d Loading + empty states

Before (`AddressesPage.jsx:124-129`):

```jsx
{isLoading ? (
  <p className={styles.stateMsg}>جاري تحميل العناوين...</p>
) : error ? (
  <p className={styles.errorMsg}>{error}</p>
) : addresses.length === 0 ? (
  <p className={styles.stateMsg}>لا توجد عناوين محفوظة بعد.</p>
) : (
```

After:

```jsx
{isLoading ? (
  <Skeleton variant="row" count={3} />
) : error ? (
  <p className={styles.errorMsg}>{error}</p>
) : addresses.length === 0 ? (
  <EmptyState
    icon={MapPin}
    title="لا توجد عناوين محفوظة"
    description="أضف عنوان توصيل لتسهيل عمليات الشراء القادمة."
  />
) : (
```

Required imports added: `Skeleton`, `EmptyState`. Loads from E1 B.1/B.2.

#### A.4.e Edge cases for AddressesPage

- **focus-visible**: `.deleteBtn`. ConfirmModal handles its own focus trap.
- **empty**: covered with EmptyState.
- **error**: `.errorMsg` in card body (page-level fetch failure).
- **loading**: Skeleton.
- **disabled**: `disabled={isSubmitting}` on form fields, `disabled={deletingId === address.id}` on per-row delete buttons.
- **RTL**: deleteBtn placement `align-items: flex-start` + `justify-content: space-between` is direction-neutral. ConfirmModal inherits `[dir]`.

---

### A.5 MyOrdersPage

Target: `customer-guest/src/pages/MyOrdersPage.{jsx,module.css}`.

#### A.5.a Loading skeleton

Before (`MyOrdersPage.jsx:100-101`):

```jsx
{isLoading ? (
  <p className={styles.stateMsg}>جاري تحميل طلباتك...</p>
```

After:

```jsx
{isLoading ? (
  <Skeleton variant="row" count={3} />
```

(Each row of an order has roughly 3 lines of layout — order number/badge, date, total — three skeleton bars approximate the visual footprint.)

Add import: `import { Skeleton } from '../components/Skeleton.jsx';`.

#### A.5.b `.item` row hover + selected accent

Before (`MyOrdersPage.module.css:35-44`):

```css
.item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-4);
  border: 1px solid var(--color-cream-mid);
  border-radius: var(--radius-md);
  background: var(--color-cream);
}
```

After:

```css
.item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-4);
  border: 1px solid var(--color-cream-mid);
  border-inline-start: 3px solid transparent;
  border-radius: var(--radius-md);
  background: var(--color-cream);
  transition:
    background-color var(--transition-fast),
    border-inline-start-color var(--transition-fast),
    box-shadow var(--transition-fast);
}

.item:hover {
  background: var(--color-gold-bg);
  border-inline-start-color: var(--color-gold);
  box-shadow: var(--shadow-xs);
}

.item:focus-within {
  border-inline-start-color: var(--color-gold);
  box-shadow: var(--glow-gold);
}

@media (prefers-reduced-motion: reduce) {
  .item { transition: none; }
}
```

Audit §2.10 P3 hit. Note: The "selected" pseudo-state isn't a real concept on MyOrdersPage today (no selection model), so the `border-inline-start` accent reveals on hover/focus only. If a future "view details" expansion ships, the `.itemSelected` modifier slots into the same border-inline-start gutter — pre-reserved.

#### A.5.c `console.log` in jsx:139

```diff
-              console.log('View order details for', order.id);
+              // TODO: navigate to order details once backend lands.
```

Drop the console.log; replace with a comment documenting the TODO contract.

#### A.5.d Edge cases for MyOrdersPage

- **focus-visible**: `:focus-within` on `.item`, button atom already has `:focus-visible`.
- **empty**: existing `.emptyState` block (jsx:105-111) is well-shaped. **Optional Part B #5** migration to `<EmptyState />` — see Part B.
- **error**: rare path (only `setError('تعذّر الاتصال بالخادم...')` in catch); treats 4xx/5xx as empty. Keep `.errorMsg`.
- **loading**: Skeleton.
- **disabled**: not applicable.
- **RTL**: `border-inline-start` (logical).

---

### A.6 MyReviewsPage

Target: `customer-guest/src/pages/MyReviewsPage.{jsx,module.css}`.

#### A.6.a Loading skeleton

Before (`MyReviewsPage.jsx:101-102`):

```jsx
{isLoading ? (
  <p className={styles.stateMsg}>جاري تحميل التقييمات...</p>
```

After:

```jsx
{isLoading ? (
  <Skeleton variant="card" count={3} />
```

(Reviews are taller than orders — `card` variant approximates the product-name + star-row + body footprint.)

Add import: `import { Skeleton } from '../components/Skeleton.jsx';`.

#### A.6.b `console.log` cleanup

Lines 133 and 142 ship `console.log` in production:

```diff
-                  console.log('TODO: edit review', review.id);
+                  // TODO: open edit-review modal once review-edit endpoint exists.
-                  console.log('TODO: delete review', review.id);
+                  // TODO: ConfirmModal + delete-review endpoint.
```

(Delete review confirms via the same `ConfirmModal` once the backend endpoint exists. Out of E3-CG scope — log only.)

#### A.6.c `.actionBtn` `:focus-visible`

Before (`MyReviewsPage.module.css:107-127`):

```css
.actionBtn {
  /* …existing… */
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast),
    color var(--transition-fast);
}

.actionBtn:hover {
  background: var(--color-gold-bg);
  border-color: var(--color-gold);
  color: var(--color-gold-dark);
}

.actionBtnDanger:hover {
  background: var(--color-error);
  color: var(--color-white);
  border-color: var(--color-error);
}
```

After (additions):

```css
.actionBtn:focus-visible {
  outline: none;
  border-color: var(--color-gold);
  box-shadow: var(--glow-gold);
}

.actionBtnDanger:focus-visible {
  outline: none;
  border-color: var(--color-error);
  box-shadow: var(--glow-error);
}
```

#### A.6.d Edge cases for MyReviewsPage

- **focus-visible**: covered for `.actionBtn` / `.actionBtnDanger`.
- **empty**: existing `.emptyState` (jsx:105-114). **Part B #5** migration candidate.
- **error**: rare path; `.errorMsg` block fine.
- **loading**: Skeleton card.
- **disabled**: not applicable in current state shape.
- **RTL**: footer "border-block-start: 1px dashed" — fine; rest is logical or direction-neutral.

---

### A.7 WishlistPage

Target: `customer-guest/src/pages/WishlistPage.{jsx,module.css}`.

#### A.7.a Replace `<div style>` loading + error blocks

Before (`WishlistPage.jsx:64-78`):

```jsx
if (isLoading) {
  return (
    <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--color-stone)' }}>
      جاري تحميل قائمة المفضلة...
    </div>
  );
}

if (error) {
  return (
    <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--color-red)' }}>
      {error}
    </div>
  );
}
```

After:

```jsx
if (isLoading) {
  return (
    <div className={styles.container}>
      <SectionHeader title="قائمة المفضلة" subtitle="المنتجات التي نالت إعجابكم" />
      <div className={styles.grid}>
        <Skeleton variant="card" count={4} />
      </div>
    </div>
  );
}

if (error) {
  return (
    <div className={styles.container}>
      <SectionHeader title="قائمة المفضلة" subtitle="المنتجات التي نالت إعجابكم" />
      <EmptyState
        icon={Heart}
        title="تعذّر تحميل قائمة المفضلة"
        description={error}
        actionLabel="إعادة المحاولة"
        onAction={fetchWishlist}
      />
    </div>
  );
}
```

Imports added: `Skeleton`, `EmptyState`, `Heart` (from lucide-react).

The `var(--color-red)` reference (line 74) is also eliminated by this refactor — E1-CG A.2 flagged it for rename to `var(--color-error)`, but since the entire `<div style>` block disappears, no rename needed. **Verify with E1-CG: their plan replaces line 74; this plan deletes the line. Same outcome — token drift gone.**

#### A.7.b `console.log` cleanup

Line 39: `console.log('Wishlist retrieved:', data);` and line 57: `console.error('Error fetching wishlist:', err);` — drop both (production).

```diff
-      console.log('Wishlist retrieved:', data);
+      // Wishlist payload available in `data.data.wish_lists`.
-      console.error('Error fetching wishlist:', err);
```

The `setError(err.message || …)` already surfaces the error to the user.

#### A.7.c Heart-filled toggle action on cards

Audit §2.10 P2: cards have no "remove from wishlist" affordance; the API exists (`wishlistId` is preserved per jsx:51).

Two design options:
- **Option A**: Add a Lucide `Heart` (filled) overlay button on the ProductCard for wishlist contexts. Touching it toggles off + DELETE call. Requires modifying `ProductCard.jsx` to accept a `wishlistId` + `onRemoveWishlist` callback. Cross-cuts E2 (ProductCard owner).
- **Option B**: Add a thin action row beneath each card on the WishlistPage only — a `<Button variant="ghost" size="sm" icon={<Heart />} onClick={…}>إزالة من المفضلة</Button>` that calls the DELETE wishlist endpoint.

**Decision**: Option B for this round. Rationale:
1. ProductCard belongs to E2 — modifying it cross-engineer. Option B keeps WishlistPage self-contained.
2. The audit's Part B #1 (ProductCard quick-actions reveal — heart + eye on hover) is the *long-term* answer; that's an E2 story, not E3.
3. Option B is the "minimum viable affordance" so the wishlistId isn't dead state.

Implementation sketch (additive to WishlistPage.jsx + WishlistPage.module.css):

```jsx
// New state
const [removingId, setRemovingId] = useState(null);

const handleRemove = async (wishlistId) => {
  setRemovingId(wishlistId);
  try {
    const response = await fetch(`${baseUrl}/api/customers/wish-lists/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'ngrok-skip-browser-warning': 'true',
        'Authorization': `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({ wish_list_id: wishlistId }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    setWishlistItems((prev) => prev.filter((p) => p.wishlistId !== wishlistId));
  } catch (err) {
    setError(err.message || 'فشل إزالة المنتج من المفضلة');
  } finally {
    setRemovingId(null);
  }
};

// Render block
{wishlistItems.map((product) => (
  <div key={product.id} className={styles.cardWrap}>
    <ProductCard product={product} onNavigate={() => onNavigate?.('product')} />
    <Button
      variant="ghost"
      size="sm"
      icon={<Heart size={14} fill="currentColor" />}
      onClick={() => handleRemove(product.wishlistId)}
      disabled={removingId === product.wishlistId}
      ariaLabel="إزالة من المفضلة"
      full
    >
      {removingId === product.wishlistId ? 'جاري الإزالة…' : 'إزالة من المفضلة'}
    </Button>
  </div>
))}
```

CSS addition (`WishlistPage.module.css`):

```css
.cardWrap {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
```

**Backend dependency**: the audit doesn't enumerate `/api/customers/wish-lists/delete`. The DELETE-via-POST pattern matches `/api/customers/addresses/delete` and `/api/customers/product-carts/delete` — so following the existing house style. **Logged as backend follow-up if endpoint shape differs.**

**ConfirmModal for wishlist remove?** No — wishlist is non-destructive (item still exists in shop, can be re-added with one click). Inline action without confirmation matches the cart-remove "undo-toast" register, but undo-toast is E2's CartPage scope. Wishlist gets the inline action and inline error feedback. If product reappears trivially, no undo needed.

#### A.7.d Edge cases for WishlistPage

- **focus-visible**: Button atom already has it.
- **empty**: `.emptyState` block (jsx:84-91) is well-shaped — Part B #5 migration candidate.
- **error**: EmptyState with retry CTA.
- **loading**: Skeleton card grid (4 placeholders).
- **disabled**: per-card `disabled={removingId === product.wishlistId}`.
- **RTL**: grid + card stack are direction-neutral.

---

### A.8 CustomOrderPage (incl. side-stripe removal)

Target: `customer-guest/src/pages/CustomOrderPage.{jsx,module.css}`.

#### A.8.a Verify E1-CG drift fixes landed

E1-CG A.3.f fix: `.messageBox` line 41 `border-left: 4px solid` → `border: 1px solid`. Side-stripe ban eliminated. **E3-CG verifies**.

E1-CG A.1.c fix: `.sceneNotice` lines 75-77 — drop hex fallbacks, switch `--color-gold-alpha-20` → `--color-gold-alpha-25`, drop `(#8a6d1a)` wrong-hex fallback on `--color-gold-dark`. **E3-CG verifies**.

#### A.8.b Side-stripe removal — full 1px border + leading icon column

Audit §2.1 (P1) + audit suggestion: "Re-shape to a tinted-background message card using --color-error-bg / --color-success-bg with full 1px border."

Post E1-CG, the `.messageBox` already has `border: 1px solid` + `--color-error-bg` / `--color-success-bg`. The "leading icon column" requirement maps to the existing JSX (`<AlertCircle size={20} />` + text in flex row). Visual result post-E1: a tinted card with a leading icon column and a full thin border. Exact admin pattern. No further change needed — E1-CG already nailed it.

E3-CG explicit check: confirm `.messageBox` icons (`AlertCircle`, `CheckCircle`) sit at `flex-shrink: 0` (jsx already has them at `gap: var(--space-3)` in the messageBox class). Add explicit `.messageBox svg { flex-shrink: 0; }` if not present (defensive — protects against icon collapsing on long error strings).

#### A.8.c Migrate fields to upgraded `<InputField>` with required/error/hint

Before (`CustomOrderPage.jsx:238-293`): six fields rendered without `required`, `error`, or `hint`. Validation happens in `validateForm` (jsx:134-148) and surfaces a single `errorMessage` page banner.

Migration: per-field `errorMessage` map.

```diff
+const [fieldErrors, setFieldErrors] = useState({});

 const validateForm = () => {
+  const next = {};
   if (!formData.category) {
-    setErrorMessage('يرجى اختيار نوع المنتج');
-    return false;
+    next.category = 'مطلوب';
   }
   if (!formData.budget.trim()) {
-    setErrorMessage('يرجى إدخال الميزانية التقريبية');
-    return false;
+    next.budget = 'مطلوب';
   }
   if (!formData.description.trim()) {
-    setErrorMessage('يرجى إدخال وصف القطعة المطلوبة');
-    return false;
+    next.description = 'مطلوب';
   }
+  if (Object.keys(next).length) {
+    setFieldErrors(next);
+    setErrorMessage('يرجى تعبئة الحقول المطلوبة');
+    return false;
+  }
+  setFieldErrors({});
   return true;
 };

 const handleInputChange = (e) => {
   const { name, value } = e.target;
   setFormData((prev) => ({ ...prev, [name]: value }));
+  setFieldErrors((prev) => {
+    if (!prev[name]) return prev;
+    const next = { ...prev };
+    delete next[name];
+    return next;
+  });
   setErrorMessage('');
   setSuccessMessage('');
 };
```

InputField props on the three required fields:

```diff
 <InputField
   label="نوع المنتج"
   select
   options={[…]}
   placeholder="اختر نوع المنتج"
   name="category"
   value={formData.category}
   onChange={handleInputChange}
   disabled={isLoading}
+  required
+  error={fieldErrors.category}
 />

 <InputField
   label="الميزانية التقريبية ($)"
   placeholder="مثلاً: ٥٠٠"
   name="budget"
   value={formData.budget}
   onChange={handleInputChange}
   disabled={isLoading}
+  required
+  error={fieldErrors.budget}
+  hint="أدخل المبلغ بالدولار الأمريكي"
+  type="number"
 />

 <InputField
   label="وصف القطعة المطلوبة"
   textarea
   placeholder="صف لنا بالتفصيل ما تريده: التصميم، الألوان، الاستخدام..."
   rows={5}
   name="description"
   value={formData.description}
   onChange={handleInputChange}
   disabled={isLoading}
+  required
+  error={fieldErrors.description}
 />
```

Optional fields (`dimensions`, `variants`) get `hint` only if helpful; this plan leaves them as-is.

Note on `type="number"` for budget: mild UX upgrade — surfaces numeric keypad on mobile. Backwards-compat (`parseInt(formData.budget, 10)` at line 166 still works). Pure-Latin number entry might conflict with Arabic-locale users — keeping plain `text` is also fine. **Decision: keep as `text` (no change) to avoid changing browser input mode for Arabic-keyboard users.** The audit didn't flag this.

#### A.8.d `console.error` cleanup

Line 206: `console.error('API Error:', error);` — drop. The `setErrorMessage(error.message || …)` surfaces it.

```diff
-      console.error('API Error:', error);
       setErrorMessage(error.message || 'فشل في إرسال الطلب. يرجى المحاولة مجددًا.');
```

#### A.8.e Edge cases for CustomOrderPage

- **focus-visible**: InputField has it (E1-CG). The `.uploadZone` is `role="button" tabIndex={0}` (jsx:301) but lacks `onKeyDown`, lacks `:focus-visible`. Add both:
  ```diff
  -          <div className={styles.uploadZone} onClick={handleUploadClick} role="button" tabIndex={0}>
  +          <div className={styles.uploadZone} onClick={handleUploadClick} role="button" tabIndex={0}
  +               onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleUploadClick(); } }}>
  ```
  CSS:
  ```css
  .uploadZone:focus-visible {
    outline: none;
    border-color: var(--color-gold);
    box-shadow: var(--glow-gold);
  }
  ```
- **empty**: form starts empty.
- **error**: `.messageError` block (post-E1) handles form-level fetch error; per-field `error` props handle validation.
- **loading**: `disabled={isLoading}` flows through all fields and the submit button.
- **disabled**: covered.
- **RTL**: `direction: rtl` on InputField fields; `.messageBox` flex-row is direction-neutral.

---

### A.9 ConfirmationPage / TrackingPage / TrackingStep

Targets: `customer-guest/src/pages/ConfirmationPage.{jsx,module.css}`, `customer-guest/src/pages/TrackingPage.{jsx,module.css}`, `customer-guest/src/components/TrackingStep.{jsx,module.css}`.

#### A.9.a Verify E1-CG `--color-green` → `--color-success` rename

E1-CG A.2 fixes:
- `ConfirmationPage.module.css:12` — `--color-green` → `--color-success`. **E3-CG verifies the gold checkmark icon now reads correctly.**
- `TrackingStep.module.css:27, 49, 63` — three `--color-green` references → `--color-success`. **E3-CG verifies completed-step circle, line, and label all render in semantic green.**

If E1 ships, no further work in this section.

#### A.9.b Visual hierarchy check on completed-state indicator

Audit notes the completed-state indicator currently inherits `currentColor` because `--color-green` is undefined (pre-E1). Post-E1, the circle background switches to a real green. Verify the contrast:

| Element | bg | fg | Contrast vs WCAG AA |
|---|---|---|---|
| `.circle.done` | `--color-success` (#27AE60) | `--color-white` | `#27AE60` vs `#FFFFFF` checkmark ≈ 3.4:1 — borderline (3.0 AA for graphical, ✓; 4.5 AA for text — checkmark is a graphical glyph, treat as graphical). |
| `.label_done` | white card | `--color-success` (#27AE60) | `#27AE60` vs `#FFFFFF` ≈ 3.4:1 — borderline for AA text. |

The label color (`.label_done`) is the borderline one. If the orchestrator or a11y review flags it post-E1, the fix is to swap to a darker variant or use `--color-stone-dark` for the label and only use `--color-success` for the circle bg. **Logged as a follow-up — not blocking E3-CG**, since the audit didn't flag it.

#### A.9.c TrackingPage card refinement

Optional polish: `.card` (`TrackingPage.module.css:7-12`) uses `padding: var(--space-10)` which is generous — fine, matches museum-quiet register. Step circles `width: 28px; height: 28px;` (TrackingStep.module.css:14-15) are below 44px touch target but they're not interactive (just visual indicators), so the touch-target law doesn't apply. Fine.

#### A.9.d Edge cases

- **focus-visible**: ConfirmationPage `.ctaRow` uses `<Button>` atoms — already covered. TrackingPage has no interactive elements.
- **empty**: ConfirmationPage uses static mock data (`orderDetails` literal). Backend integration is a separate stream. TrackingPage uses `trackingSteps` from `data/index.js` (mock). **Logged: real data integration is a backend follow-up.**
- **error**: not applicable on these display-only pages.
- **loading**: not applicable.
- **disabled**: not applicable.
- **RTL**: TrackingStep uses `flex` row — verify `direction: rtl` propagates from page wrapper. The `leftCol`/`rightCol` class names are literal-left, but visually the layout is logical because flex-direction is `row` and reading direction is RTL on the parent. **Optional: rename `leftCol`/`rightCol` → `iconCol`/`textCol` in TrackingStep — purely semantic, not load-bearing.** Out of scope unless orchestrator wants the cleanup.

---

### Edge cases per page (checklist summary)

| Page | focus-visible | empty | error | loading | disabled | RTL |
|---|---|---|---|---|---|---|
| CheckoutPage | radio (`:focus-within`), InputField, button atom | new-address-only flow handled | `.errorMsg` page-level + per-field `<InputField error>` | `<Skeleton variant="row" />` for addresses | `isSubmittingAddress`, `isPaying`, `isPreparingPayment` | `border-inline-start`, `inset-inline-end` |
| LoginPage | `.forgotLink`, `.registerBtn`, `.socialBtn`, button atom | first-submit form-fill prompt | `.errorMessage` (post-E1 token-driven) | `disabled={isLoading}` text-swap | covered | logical |
| RegisterPage | `.loginBtn`, button atom | first-submit form-fill prompt | `.errorMessage` (post-E1) | `disabled={isLoading}` text-swap | covered | logical |
| AccountPage | `.statCard`, `.trackBtn`, button atom | stat counts `…` skeleton + `—` for null | per-stat null fallback | `.skeleton` for stat counts | not applicable | `border-inline-start` |
| AddressesPage | `.deleteBtn`, ConfirmModal focus-trap | `<EmptyState>` | `.errorMsg` + `<EmptyState>` if catastrophic | `<Skeleton variant="row" count={3} />` | per-row `disabled={deletingId === id}` | logical |
| MyOrdersPage | `:focus-within` on `.item`, button atom | existing `.emptyState` (Part B candidate) | `.errorMsg` | `<Skeleton variant="row" count={3} />` | not applicable | `border-inline-start` |
| MyReviewsPage | `.actionBtn`, `.actionBtnDanger` | existing `.emptyState` (Part B candidate) | `.errorMsg` | `<Skeleton variant="card" count={3} />` | not applicable | logical |
| WishlistPage | button atom | existing `.emptyState` (Part B candidate) | `<EmptyState>` with retry | `<Skeleton variant="card" count={4} />` | per-card `disabled={removingId === id}` | grid direction-neutral |
| CustomOrderPage | InputField, `.uploadZone` (new), button atom | first-submit form-fill prompt | `.messageError` + per-field `<InputField error>` | `disabled={isLoading}` flows through | covered | logical |
| ConfirmationPage | button atom | static; not applicable | not applicable | not applicable | not applicable | logical |
| TrackingPage / TrackingStep | static; no interactive elements | static | static | static | static | logical |

### Files NOT touched

E3-CG owns Account/Transactional only. Out of scope:

- `src/components/Button.{jsx,module.css}` — E1-CG.
- `src/components/InputField.{jsx,module.css}` — E1-CG.
- `src/components/Skeleton.{jsx,module.css}` — E1-CG (B.1).
- `src/components/EmptyState.{jsx,module.css}` — E1-CG (B.2).
- `src/components/ConfirmModal.{jsx,module.css}` — **REQUEST FROM E1-CG** (see §Risks).
- `src/components/ProductCard.{jsx,module.css}` — E2-CG. WishlistPage's heart-toggle action is added at the page level (Option B), not via ProductCard mods.
- `src/components/Navbar.*`, `src/components/Footer.*`, `src/components/PageHero.module.css`, `src/components/SectionHeader.module.css`, `src/components/FAQItem.module.css` — E4-CG.
- `src/components/Badge.{jsx,module.css}` — E1-CG token rename. E3 consumes `<Badge variant="warning|success|error">` as-is.
- `src/components/OrderSummary.{jsx,module.css}` — E2-CG (cart/checkout summary atom; E1-CG handles the line-77 token rename).
- `src/components/QuantitySelector.*`, `src/components/Breadcrumb.*` — out of E3 scope.
- `src/pages/CartPage.*`, `src/pages/ProductPage.*`, `src/pages/ShopPage.*`, `src/pages/CategoryPage.*`, `src/pages/SearchPage.*`, `src/pages/HomePage.*` — E2-CG (catalog/cart/product surfaces).
- `src/pages/About*`, `FAQ*`, `Privacy*`, `ReturnPolicy*`, `Contact*`, `NotFound*` — E4-CG (content surfaces).
- `src/pages/SceneEditor/*`, `src/pages/VisualSearch*` — E4-CG.
- `src/styles/tokens.css`, `src/styles/global.css` — E1-CG (tokens) / E4-CG (global polish).
- `Admin-panel/*` — read-only reference, never modified.
- `customer-guest/.env` — flagged in git status; untouched.

---

## [PART B]

### B.5 EmptyState adoption (audit Part B #5)

**Adoption, not invention.** The shared `<EmptyState>` primitive lands via E1-CG B.2. E3-CG migrates four bespoke empty states in this cluster to consume it.

| Page | Current empty pattern | Migrate to |
|---|---|---|
| MyOrdersPage | jsx:104-111 — bespoke `.emptyState` div w/ title + desc + Button | `<EmptyState icon={Package} title="لم تقم بأي طلب بعد" description="اكتشف مجموعتنا وابدأ تجربتك الأولى." actionLabel="تصفّح المتجر" onAction={() => onNavigate?.('shop')} />` |
| MyReviewsPage | jsx:106-114 — same pattern | `<EmptyState icon={Star} title="لم تقم بتقييم أي منتج بعد" description="شاركنا انطباعك عن قطعك المقتناة لإلهام الآخرين." actionLabel="تصفّح المتجر" onAction={() => onNavigate?.('shop')} />` |
| WishlistPage | jsx:84-91 — same pattern | `<EmptyState icon={Heart} title="معرض تفضيلاتكم فارغ حالياً" description="قد تجدون ضالتكم في مجموعتنا المختارة من الموزاييك والصدف. احفظوا القطع التي تلامس ذوقكم لتجدوها هنا دائماً." actionLabel="استكشاف المجموعة" onAction={() => onNavigate?.('shop')} />` |
| AddressesPage | already migrated in A.4.d | — |

After migration, the bespoke `.emptyState`/`.emptyTitle`/`.emptyDesc` CSS classes in MyOrders/MyReviews/Wishlist module CSS files become dead. **Delete them** in the same pass.

Total: 4 bespoke empty states → 1 shared component. Single source of Arabic empty-state copy. Mirrors admin sensibility.

### B.7 Checkout "lit" radio state

Already enumerated in A.1.a. Calling it out here for Part B traceability per the orchestrator's prompt.

---

## Risks

1. **ConfirmModal availability** (P0 blocker for A.4.c). Customer-guest has no `ConfirmModal.jsx` today. The orchestrator's instruction says "verify presence; if absent, request from foundation." E1-CG's documented Part B work is Skeleton (B.1) + EmptyState (B.2) — ConfirmModal is **not** in E1-CG's plan. **Mitigation**: request E1-CG to add a third Part B item — `ConfirmModal` port from `Admin-panel/src/components/ui/ConfirmModal.jsx` (≈60 LOC component + CSS, depends on `Modal.jsx` which would also need to land). If E1-CG declines or defers, E3-CG falls back to `window.confirm()` (degraded but non-blocking) on AddressesPage delete and logs a P1 follow-up. **Preferred outcome**: E1-CG ships ConfirmModal + Modal as B.3.

2. **Stripe `colorPrimary` runtime-read timing** (A.1.c). The `useEffect` reads `getComputedStyle(:root)` after mount; this works once `tokens.css` has loaded (always true with the existing module-CSS / Vite import order). The literal `#C8A45A` fallback exactly matches the token value, so the worst case (effect skipped, e.g. SSR hydration) renders the same hex Stripe is using today. **Failure mode**: if a future engineer changes `--color-gold` in tokens.css but forgets to update the SSR fallback in CheckoutPage.jsx, Stripe will momentarily render the stale gold until the effect fires. Mitigation: an inline comment on the fallback declaration links to `tokens.css:8` (described in A.1.c).

3. **Form migration: `error`/`required`/`hint` consumer compatibility** (A.1.d, A.8.c). The upgraded InputField (E1-CG A.5) is documented as additive-only. E3-CG passes new props (`required`, `error`, `hint`) on top of the existing prop set. **Risk**: if E1-CG's InputField.module.css breaks an existing layout assumption (e.g. the `.inputWrapper` div introduces an unwanted descendant selector), Checkout/CustomOrder fields could render with off-by-one spacing. **Mitigation**: visual smoke-check against pre-E1 baseline on Login, Register, Checkout, CustomOrder, AccountPage, and AddressesPage in both LTR and RTL post-E1, before E3 starts.

4. **`:has(input:checked)` browser support** (A.1.a). Modern browsers only — Chrome 105+, Safari 15.4+, Firefox 121+ (released Dec 2023). For older Firefox, the selector is silently ignored and the radio shows only its native gold accent-color. The `radioCardChecked` modifier in JSX is the explicit fallback path that mirrors what `:has()` would do, so even on Firefox <121 the checked state is fully styled. **Risk: minor on global support stats; mitigated.**

5. **`var(--color-red)` rename collision** (A.7.a). E1-CG A.2 plans to rename `var(--color-red)` on `WishlistPage.jsx:74`. E3-CG A.7.a deletes that line entirely. If E1-CG's rename runs before E3-CG's deletion, the rename is harmless; if E3-CG's deletion runs first and E1's tooling assumes the line still exists, E1's rename is a no-op. **No real risk** — both directions converge on "line is gone."

6. **WishlistPage `/api/customers/wish-lists/delete` endpoint shape** (A.7.c). Inferred from sibling endpoints. **Logged as backend follow-up** if the actual endpoint differs (e.g. `DELETE /api/customers/wish-lists/:id`).

7. **Reduced-motion guard on LoginPage/RegisterPage `@keyframes shake`** (A.2.a). E1-CG A.3.a/b replace the keyframe but the plan didn't explicitly mention a `prefers-reduced-motion: reduce` guard around the `.errorMessage` `animation: shake 0.3s ease-in-out;` declaration. **Mitigation**: E3-CG verifies; if absent, adds the guard locally:
   ```css
   @media (prefers-reduced-motion: reduce) {
     .errorMessage { animation: none; }
   }
   ```

8. **AccountPage profile-form persistence**: the four `<InputField>` elements in jsx:152-155 have no `value`/`onChange` — they're decorative placeholders with no state. The "حفظ التغييرات" Button (jsx:157) doesn't wire `onClick`. **Logged**: backend integration for profile update is out of E3-CG scope; the form is a placeholder. The audit did not flag this as a P1 because the page is in pre-integration state.

9. **MyOrdersPage console.log stays as a TODO comment** (A.5.c) — the navigation target ("View order details for X") is unimplemented. **Logged**: order-details route + page is a backend + new-page deliverable, not E3-CG.

10. **Token verification step** is procedural (E3-CG verifies E1-CG renames landed before adding new rules on top). If the team runs E1-CG and E3-CG in parallel branches, the verification becomes a rebase step, not a runtime check. **Mitigation**: orchestrator-enforced sequence (E1 ships first; E3 rebases on E1 head).

---

## Execution log

Status: SHIPPED. Build clean (`vite build` 449ms, 0 errors). ESLint clean on all pages touched by E3-CG (no new warnings/errors introduced).

### Orchestrator deviations applied
- **AddressesPage destructive-confirm DROPPED** (no Modal/ConfirmModal/window.confirm). Instant delete kept; A.4.c skipped.
- **WishlistPage heart-toggle**: no `wishlistApi` delete endpoint exists in customer-guest. Implemented as optimistic UI-only filter, with TODO comment + backend follow-up flagged.
- **AccountPage profile form**: visual polish only. No form-submission logic added.
- **Stripe `colorPrimary`**: runtime `getComputedStyle(:root).getPropertyValue('--color-gold')` read in `useEffect`; SSR-safe `'#C8A45A'` literal fallback synced with `tokens.css:8`.
- **`:has(input:checked)` + `.radioCardChecked` JSX-applied fallback class**: both ship; selector group `.radioCard:has(input:checked), .radioCardChecked { … }` covers modern + older browsers.

### Files modified (18)
JSX (9): `CheckoutPage.jsx`, `LoginPage.jsx`, `RegisterPage.jsx`, `AccountPage.jsx` (none — only CSS), `AddressesPage.jsx`, `MyOrdersPage.jsx`, `MyReviewsPage.jsx`, `WishlistPage.jsx`, `CustomOrderPage.jsx`.
CSS (9): `CheckoutPage.module.css`, `LoginPage.module.css`, `RegisterPage.module.css`, `AccountPage.module.css`, `AddressesPage.module.css`, `MyOrdersPage.module.css`, `MyReviewsPage.module.css`, `WishlistPage.module.css`, `CustomOrderPage.module.css`.

### Per-section delta

#### A.1 CheckoutPage — DONE
- `.radioCard` ships hover (gold-bg-08 + gold-light border), `:focus-within` (glow-gold), selected via `:has(input:checked)` AND `.radioCardChecked` JSX fallback (border-inline-start gold + gold-bg + navy text).
- Lucide `Check` glyph rendered conditionally in JSX, positioned via `.radioCheckGlyph` (top + inset-inline-end). `.radioCardLabel` flex:1.
- `.inlineForm`: dashed → solid 1px solid `--color-cream-mid` + `--color-cream-dark` bg.
- Stripe `colorPrimary`: state `goldHex`, useEffect reads `--color-gold`, memoized `elementsOptions` depends on `goldHex`.
- Address fields `street/city/zip_code/country` carry `required` + `error={fieldErrors.X}`; per-field `fieldErrors` state with on-change clearing; `formError` page-level summary kept for "fill required fields" message.
- Loading state: `<p>` → `<Skeleton variant="row" count={3} />`.
- `prefers-reduced-motion` guard added.

#### A.2 LoginPage / RegisterPage — DONE
- `.forgotLink` / `.registerBtn` / `.loginBtn` / `.socialBtn`: `:hover` + `:focus-visible` (`var(--glow-gold)`) added with negative-margin layout-preserving padding.
- `.rememberLabel` `min-height: 44px` for WCAG 2.5.5.
- `prefers-reduced-motion: reduce` guard around `.errorMessage` shake animation in both pages.
- `console.error` removed from both pages (production hygiene).

#### A.3 AccountPage — DONE
- `.statCard`: `border-block-start: 3px solid transparent` reserved gutter; hover reveals gold border + `translateY(-3px)` + `--shadow-card-hover`. `:focus-visible` mirrors hover. Reduced-motion guard.
- `.orderRow`: padding-inline + negative margin-inline trick (admin DataTable R5); hover shows `--color-gold-bg` + `border-inline-start: 3px solid var(--color-gold)`.
- `.trackBtn`: `:hover` (gold-alpha-08 bg + gold-dark text), `:focus-visible` (glow-gold).
- Profile form NOT wired (visual polish only per orchestrator).

#### A.4 AddressesPage — DONE
- Verified: `--color-cream-light` consumer fix (line 43 reads `--color-cream-dark`), dead `, #c0392b` hex fallbacks gone (E1-CG handled).
- `.deleteBtn:focus-visible` ships `var(--glow-error)` + error border.
- Skeleton loading + EmptyState empty state (icon=MapPin) wired.
- Field errors: `country/city/street/zip_code` now `required` + `error={fieldErrors.X}` with on-change clearing.
- DESTRUCTIVE-CONFIRM SKIPPED per orchestrator. No Modal, no `window.confirm()`.

#### A.5 MyOrdersPage — DONE
- Loading: `<Skeleton variant="row" count={4} />`.
- Empty case: `<EmptyState icon={Package} actionLabel="تصفّح المتجر" onAction={…} />` (Part B.5).
- `.item` hover: `--color-gold-bg` + `border-inline-start` accent + xs shadow; `:focus-within` parity.
- Dead `.emptyState/.emptyTitle/.emptyDesc` CSS removed.
- `console.log` replaced with TODO comment.
- Reduced-motion guard.

#### A.6 MyReviewsPage — DONE
- Loading: `<Skeleton variant="card" count={3} />`.
- Empty case: `<EmptyState icon={Star} actionLabel="تصفّح المتجر" />` (Part B.5).
- `.actionBtn:focus-visible` (glow-gold + gold border) and `.actionBtnDanger:focus-visible` (glow-error + error border).
- Dead `.emptyState/.emptyTitle/.emptyDesc` CSS removed.
- Two `console.log` calls replaced with TODO comments. Removed `Button` import (unused after EmptyState migration).

#### A.7 WishlistPage — DONE
- All `<div style>` raw inline blocks gone. Loading: 6-card skeleton grid; error: `<EmptyState>` with retry CTA.
- Empty: `<EmptyState icon={Heart} actionLabel="استكشاف المجموعة" />`.
- Heart-toggle remove button under each card (Option B per plan): optimistic UI-only filter; backend follow-up flagged in source comment (`TODO(backend follow-up)`).
- Two `console.*` calls removed; `var(--color-red)` reference (in deleted inline-style block) gone.
- `.cardWrap` flex column added to module.css.

#### A.8 CustomOrderPage — DONE
- Verified: `.messageBox` border-left side-stripe gone, `--color-gold-alpha-25` token in use (E1-CG drift fixes confirmed).
- Per-field validation: `category/budget/description` carry `required` + `error={fieldErrors.X}`; `hint` on budget. `validateForm` builds map; `handleInputChange` clears per-field error.
- `.uploadZone` keyboard a11y: `onKeyDown` Enter/Space; CSS `:focus-visible` (glow-gold).
- `.messageBox svg { flex-shrink: 0; }` defensive rule added.
- `prefers-reduced-motion` guard on `.messageBox` slide-in animation.
- `console.error('API Error:', error)` removed.

#### A.9 ConfirmationPage / TrackingPage / TrackingStep — VERIFIED ONLY
- `--color-success` rename present in `ConfirmationPage.module.css:12`, `TrackingStep.module.css:27/49/63`. No further work needed.

### Verification grep results
- `\bconfirm\(` in customer-guest pages: **0 matches** (clean).
- `<Skeleton` in MyOrdersPage / MyReviewsPage / WishlistPage / AddressesPage / CheckoutPage: **5/5 present**.
- `<EmptyState` in MyReviewsPage / WishlistPage / MyOrdersPage / AddressesPage: **4/4 present**.
- `error=` / `required` props in InputField consumers: present in CheckoutPage, CustomOrderPage, AddressesPage. Login/Register intentionally retain page-level `.errorMessage` banner (not field-level errors per plan A.2.a decision).
- Raw hex `#[0-9A-Fa-f]{3,6}` in pages in scope: only legitimate non-color matches (order numbers `#1084` etc) and the documented Stripe fallback `'#C8A45A'` (synced to `tokens.css:8`).
- `console.*` in pages in scope: **0 matches**.

### Backend follow-ups logged
1. `/api/customers/wish-lists/delete` (or DELETE /api/customers/wish-lists/:id) — Wishlist remove currently UI-only optimistic.
2. Order-details route (MyOrdersPage "view details" button) — TODO in source.
3. Review edit + delete endpoints — TODO comments retained on `MyReviewsPage` action buttons.
4. AccountPage profile form persistence — pre-existing, not in E3-CG scope (placeholder).

### Out-of-scope items left intact
- ConfirmModal / Modal port — not added (orchestrator dropped destructive-confirm).
- ProductCard heart overlay (audit Part B #1) — E2-CG scope.
- Order details page + route — backend stream, not E3-CG.
- AccountPage form submission logic — explicitly excluded.
