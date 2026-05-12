# Plan: E1-CG (Customer-Guest Foundation)

## Skills consulted

- `frontend/.agents/skills/impeccable/SKILL.md` — register, drift taxonomy `[T]/[O]/[C]`, motion/border/glassmorphism laws, side-stripe ban, no `#000`/`#fff`, no bouncy >250ms.
- `frontend/.agents/skills/impeccable/reference/audit.md` — 5-dimension scoring; P1/P2/P3 grammar applied to every line below.
- `frontend/.agents/skills/impeccable/reference/polish.md` — drift = missing token / one-off / conceptual misalignment; fixing the symptom only is how drift compounds. Drives the rename-don't-add discipline below.
- `frontend/.agents/skills/frontend-design/SKILL.md` — quiet-luxury commitment; restraint over flair. Confirms additive-only API for atoms (no breaking changes to consumers in this round).
- `vercel-react-best-practices` — consulted for InputField. Decision: keep `useId`, no `useMemo`/`useCallback` premature optimization, no consumer migrations in this round, so re-render shape is unchanged.

---

## [PART A — Parity work]

### A.1 tokens.css fixes

Target: `customer-guest/src/styles/tokens.css`.

#### A.1.a `--color-cream-light` — DO NOT ADD; consumers migrate

Audit (§2.1) flagged `var(--color-cream-light, #faf7f0)` referenced in `AddressesPage.module.css:43`. The token does not exist; `#faf7f0` is a one-off hex. Existing ramp:

| Token | Hex |
|---|---|
| `--color-cream` | `#FFF8F0` |
| `--color-cream-dark` | `#F5EDE0` |
| `--color-cream-mid` | `#EDE3D4` |
| `--color-cream-deep` | `#DDD0BE` |

`#faf7f0` is between `--color-cream` (`#FFF8F0`) and `--color-cream-dark` (`#F5EDE0`), closer to `--color-cream-dark`. The address card uses it as a *card-on-page* surface where the page bg is already `--color-cream`. To keep the card visually distinct from the page (light contrast), the consumer should switch to `--color-cream-dark`.

Decision (visual intent: the address card is a soft-tinted secondary surface against the cream page): use `var(--color-cream-dark)`.

Diff (consumer only, in `AddressesPage.module.css:43`):

```diff
-  background: var(--color-cream-light, #faf7f0);
+  background: var(--color-cream-dark);
```

Also remove the dead hex fallbacks on lines 85, 92, 94, 123 (token `--color-error` exists, fallback hides bugs):

```diff
-  color: var(--color-error, #c0392b);
+  color: var(--color-error);
-  background-color: var(--color-error, #c0392b);
+  background-color: var(--color-error);
-  border-color: var(--color-error, #c0392b);
+  border-color: var(--color-error);
-  color: var(--color-error, #c0392b);
+  color: var(--color-error);
```

Justification: the audit's polish.md taxonomy treats hex fallbacks as drift signal — they hide the token failure and let bugs ship.

#### A.1.b `--color-white-alpha-70` — ADD (the one new token)

Target: `customer-guest/src/styles/tokens.css` after line 64 (between `-15` and `-85`, fitting the existing alpha ramp).

```diff
   --color-white-alpha-15: color-mix(in srgb, var(--color-white), transparent 85%);
+  --color-white-alpha-70: color-mix(in srgb, var(--color-white), transparent 30%);
   --color-white-alpha-85: color-mix(in srgb, var(--color-white), transparent 15%);
```

Justification (the orchestrator's one-token allowance):
1. `global.css:291` consumes `var(--color-white-alpha-70)` in the top-progress shimmer gradient (`linear-gradient(90deg, transparent, var(--color-white-alpha-70), transparent)`). The token is referenced but undefined; the highlight currently falls back to the `background: linear-gradient(...)` cascade, leaving the bar visually broken.
2. The 70 % opacity is the load-bearing visual: it's a translucent white sheen on a navy background. Lower (`-15`) is invisible against navy; higher (`-85`) is opaque. So the existing `-15` and `-85` rungs do not substitute.
3. Pattern mirrored exactly from lines 63 / 64 (same `color-mix(in srgb, var(--color-white), transparent <100-N>%)` construction). No new color, no new opacity philosophy — just the missing rung.

Admin patterns mirrored: admin's `Admin-panel/src/styles/tokens.css` uses the same `color-mix` alpha ramp construction; this rung exists in spirit (admin uses 70 %-ish whites in its glass surfaces).

#### A.1.c `--color-gold-alpha-20` — DO NOT ADD; consumer migrates

Existing gold-alpha ramp: `04, 08, 10, 12, 15, 25, 35`. There is no `20` rung, and inserting one would either (a) break the geometric-ish progression (`04/08/15/25/35` doubling-ish) or (b) make the ramp longer than admin's. The audit (§2.1) already proposed switching the consumer to `--color-gold-alpha-15` because the `0xE6D5A340` ≈ 25 %-tint surface that this border was emulating reads cleanly at `-15`.

Decision: switch `CustomOrderPage.module.css:77` from `var(--color-gold-alpha-20, rgba(212, 175, 55, 0.25))` to `var(--color-gold-alpha-25)` (closest existing rung, sits at the upper edge of the current visual). Same line: switch the bg fallback `rgba(212, 175, 55, 0.10)` to drop the fallback (token `--color-gold-alpha-08` exists). Same block: switch `var(--color-gold-dark, #8a6d1a)` to `var(--color-gold-dark)` (the hex `#8a6d1a` is wrong; real token value is `#A07830`).

Diff (consumer only):

```diff
-  background-color: var(--color-gold-alpha-08, rgba(212, 175, 55, 0.10));
-  color: var(--color-gold-dark, #8a6d1a);
-  border: 1px solid var(--color-gold-alpha-20, rgba(212, 175, 55, 0.25));
+  background-color: var(--color-gold-alpha-08);
+  color: var(--color-gold-dark);
+  border: 1px solid var(--color-gold-alpha-25);
```

Also drop the orphan fallback `var(--font-arabic, inherit)` on line 80 (token defined since line 70 of tokens.css).

#### A.1.d `--color-navy-deep` already exists

Verified: `tokens.css:16` declares `--color-navy-deep: #111528`. The audit's HomePage.module.css:123 fix is owned by E4 (per the orchestrator's split). E1 only verifies token presence — confirmed.

#### Tokens NOT added

- `--color-cream-light`: rejected. Use `--color-cream-dark`.
- `--color-gold-alpha-20`: rejected. Use `--color-gold-alpha-25`.
- All others: not in scope.

---

### A.2 Token-name drift renames

These tokens already exist in `tokens.css` as semantic aliases; consumers are using the admin-style legacy names. No tokens added — only consumer references renamed.

| Token (consumer name) | Replace with | Defined at | Rationale |
|---|---|---|---|
| `--color-red` | `--color-error` | `tokens.css:50` | Consumer uses admin-vocabulary; customer-guest semantics are `error/success/warning/info`. |
| `--color-red-bg` (none referenced) | — | — | Already absent in customer-guest. |
| `--color-green` | `--color-success` | `tokens.css:46` | Same. |
| `--color-green-bg` | `--color-success-bg` | `tokens.css:47` | Same. |
| `--color-orange` | `--color-warning` | `tokens.css:48` | Same. |
| `--color-orange-bg` | `--color-warning-bg` | `tokens.css:49` | Same. |

#### Rename list (by file:line, before → after)

`customer-guest/src/components/Badge.module.css`:

```diff
@@ line 16
-  background-color: var(--color-green-bg);
+  background-color: var(--color-success-bg);
@@ line 17
-  color: var(--color-green);
+  color: var(--color-success);
@@ line 26
-  background-color: var(--color-green-bg);
+  background-color: var(--color-success-bg);
@@ line 27
-  color: var(--color-green);
+  color: var(--color-success);
@@ line 31
-  background-color: var(--color-orange-bg);
+  background-color: var(--color-warning-bg);
@@ line 32
-  color: var(--color-orange);
+  color: var(--color-warning);
```

`customer-guest/src/components/OrderSummary.module.css`:

```diff
@@ line 77
-  color: var(--color-green);
+  color: var(--color-success);
```

`customer-guest/src/components/OrderSummary.jsx`:

```diff
@@ line 99
-  color: couponMessage.includes('خطأ') ? 'var(--color-red)' : 'var(--color-green)',
+  color: couponMessage.includes('خطأ') ? 'var(--color-error)' : 'var(--color-success)',
```

`customer-guest/src/pages/ProductPage.jsx` (these inline-style lines also have hex bg — see A.3):

```diff
@@ line 388
-  color: addToCartMessage.includes('خطأ') ? 'var(--color-red)' : 'var(--color-green)',
+  color: addToCartMessage.includes('خطأ') ? 'var(--color-error)' : 'var(--color-success)',
@@ line 401
-  color: wishlistMessage.includes('خطأ') ? 'var(--color-red)' : 'var(--color-green)',
+  color: wishlistMessage.includes('خطأ') ? 'var(--color-error)' : 'var(--color-success)',
```

`customer-guest/src/pages/ProductPage.module.css`:

```diff
@@ line 150
-  color: var(--color-green);
+  color: var(--color-success);
```

`customer-guest/src/pages/ConfirmationPage.module.css`:

```diff
@@ line 12
-  color: var(--color-green);
+  color: var(--color-success);
```

`customer-guest/src/components/TrackingStep.module.css`:

```diff
@@ line 27
-  background-color: var(--color-green);
+  background-color: var(--color-success);
@@ line 49
-  background-color: var(--color-green);
+  background-color: var(--color-success);
@@ line 63
-  color: var(--color-green);
+  color: var(--color-success);
```

`customer-guest/src/pages/CartPage.jsx` (inline styles — also bg fixes in A.3):

```diff
@@ line 294
-  <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--color-red)' }}>
+  <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--color-error)' }}>
@@ line 338
-  color: 'var(--color-red)',
+  color: 'var(--color-error)',
```

`customer-guest/src/pages/WishlistPage.jsx`:

```diff
@@ line 74
-  <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--color-red)' }}>
+  <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--color-error)' }}>
```

Total renames: 14 lines across 8 files. All target tokens already exist in `tokens.css` (lines 46-51).

---

### A.3 Hardcoded hex error blocks → token-driven

This is the core anti-pattern fix. Side-stripe ban (`border-left: 4px solid …`) is removed in two locations.

#### A.3.a `LoginPage.module.css:117-128` — error block

Before:

```css
.errorMessage {
  background-color: #fee;
  border: 1px solid #f99;
  border-radius: var(--radius-md);
  padding: var(--space-3) var(--space-4);
  margin-block-end: var(--space-5);
  color: #c33;
  font-size: var(--font-size-sm);
  font-family: var(--font-arabic);
  text-align: center;
  animation: shake 0.5s ease-in-out;
}
```

After:

```css
.errorMessage {
  background-color: var(--color-error-bg);
  border: 1px solid var(--color-error);
  border-radius: var(--radius-md);
  padding: var(--space-3) var(--space-4);
  margin-block-end: var(--space-5);
  color: var(--color-error);
  font-size: var(--font-size-sm);
  font-family: var(--font-arabic);
  text-align: center;
  animation: shake 0.3s ease-in-out;
}
```

Also: replace the local 3-stop `@keyframes shake` block with the admin 6-stop curve (R3 in audit, `Admin-panel/src/components/ui/InputField.module.css:81-88`). The new keyframe is admin-parity:

```css
@keyframes shake {
  0%, 100% { transform: translateX(0); }
  16% { transform: translateX(-3px); }
  33% { transform: translateX(3px); }
  50% { transform: translateX(-3px); }
  66% { transform: translateX(3px); }
  83% { transform: translateX(-2px); }
}
```

(Duration also drops from 0.5s to 0.3s — in line with admin and the impeccable motion law of <250ms for utility motion. 300ms is the maximum we keep here because it's a discrete error notification, not a hover micro-interaction.)

#### A.3.b `RegisterPage.module.css:57-74` — same pattern

Identical replacement. Same hex → tokens. Same shake keyframe replacement (drops the local 3-stop, replaces with 6-stop). The shake `@keyframes` will be deduplicated visually (each module-CSS file scopes its own keyframes; we keep one in each for now since we are not migrating to a shared file in this round).

#### A.3.c `ShopPage.jsx:209-220` — side-stripe ban violation (P1)

Before:

```jsx
{error && (
  <div style={{
    padding: '16px',
    marginBottom: '16px',
    backgroundColor: '#FEE2E2',
    borderLeft: '4px solid #DC2626',
    borderRadius: '8px',
    color: '#991B1B',
  }}>
    {error}
  </div>
)}
```

After:

```jsx
{error && (
  <div style={{
    padding: 'var(--space-4)',
    marginBottom: 'var(--space-4)',
    backgroundColor: 'var(--color-error-bg)',
    border: '1px solid var(--color-error)',
    borderRadius: 'var(--radius-md)',
    color: 'var(--color-error)',
  }}>
    {error}
  </div>
)}
```

`borderLeft: 4px solid` removed. Replaced with full `1px solid` border. Side-stripe ban: ELIMINATED here.

#### A.3.d `ProductPage.jsx:382-393` and `ProductPage.jsx:395-406` — inline message blocks

Before (line 387):
`backgroundColor: addToCartMessage.includes('خطأ') ? '#fee' : '#f0fdf4',`

After:
`backgroundColor: addToCartMessage.includes('خطأ') ? 'var(--color-error-bg)' : 'var(--color-success-bg)',`

Identical change for `wishlistMessage` block at line 400. Combined with A.2 color renames, the `#fee` and `#f0fdf4` hex literals are removed from the file.

#### A.3.e `CartPage.jsx:333-345` — quantityError inline block

Before:

```jsx
<div style={{
  padding: 'var(--space-3)',
  marginBottom: 'var(--space-3)',
  backgroundColor: '#fee',
  color: 'var(--color-red)',
  borderRadius: 'var(--radius-md)',
  fontSize: 'var(--font-size-sm)',
  gridColumn: '1 / -1',
}}>
```

After:

```jsx
<div style={{
  padding: 'var(--space-3)',
  marginBottom: 'var(--space-3)',
  backgroundColor: 'var(--color-error-bg)',
  border: '1px solid var(--color-error)',
  color: 'var(--color-error)',
  borderRadius: 'var(--radius-md)',
  fontSize: 'var(--font-size-sm)',
  gridColumn: '1 / -1',
}}>
```

#### A.3.f `CustomOrderPage.module.css:36-44` — side-stripe ban violation (P1)

Before:

```css
.messageBox {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4);
  border-left: 4px solid;
  border-radius: var(--radius-md);
  margin-bottom: var(--space-4);
  animation: slideInDown 0.3s ease-out;
}
```

After:

```css
.messageBox {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4);
  border: 1px solid;
  border-radius: var(--radius-md);
  margin-bottom: var(--space-4);
  animation: slideInDown 0.3s ease-out;
}
```

`.messageError` and `.messageSuccess` already set `border-color`, `background-color`, and `color` via tokens — no further change needed; the full-bordered card now reads exactly as the admin pattern intends.

#### Side-stripe ban audit summary

After A.3.c and A.3.f, the customer-guest codebase has zero `border-left: 4px solid` rules in the files E1 owns. Remaining `border-block-start: 3px solid` accent lines (e.g. ProductCard accent in audit §2.4) are out of E1 scope; those are decorative top-borders, not side-stripes. `FAQItem.module.css:7` (`border-inline-start: 4px`) is owned by E4 and is the last side-stripe in the codebase per the audit.

---

### A.4 Button parity

Target: `customer-guest/src/components/Button.{jsx,module.css}`.

Reference: `Admin-panel/src/components/ui/Button.{jsx,module.css}` (R1 in audit).

**Prop signature is purely additive** — no breaking changes. Existing customer-guest call sites (e.g. `<Button variant="primary" onClick={…}>تصفّح المتجر</Button>`) keep working unchanged.

#### A.4.a Button.module.css

Diff:

```diff
 .btn {
   display: inline-flex;
   align-items: center;
   justify-content: center;
   gap: var(--space-2);
   border: none;
   border-radius: var(--radius-md);
   font-family: var(--font-arabic);
   font-weight: 700;
   cursor: pointer;
-  transition: all var(--transition-fast);
+  transition: background-color var(--transition-fast),
+    color var(--transition-fast),
+    border-color var(--transition-fast),
+    opacity var(--transition-fast),
+    box-shadow var(--transition-fast),
+    transform var(--transition-fast);
   text-decoration: none;
   white-space: nowrap;
+  user-select: none;
 }
```

Add `:active` press feedback to primary, danger, and (new) success-shaped variants. Customer-guest does not have `success` as a Button variant today — the audit doesn't require we add one — so we add `:active` only to the existing variants:

```diff
 .primary:hover:not(:disabled) {
   background-color: var(--color-gold-light);
 }
+
+.primary:active:not(:disabled) {
+  transform: scale(0.97);
+  box-shadow: 0 2px 8px rgba(200, 164, 90, 0.25);
+}
```

```diff
 .danger:hover:not(:disabled) {
   background-color: var(--color-error-bg);
   opacity: 0.8;
 }
+
+.danger:active:not(:disabled) {
+  transform: scale(0.97);
+}
```

Add `.loading` modifier:

```css
.btn.loading {
  opacity: 0.7;
  pointer-events: none;
}

.spinner {
  flex-shrink: 0;
  color: currentColor;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to   { transform: rotate(360deg); }
}
```

(Spinner color is `currentColor` rather than admin's hardcoded gold so the spinner reads correctly inside `.danger`/`.outline`/`.ghost`/`.primary` without per-variant overrides — a small improvement on admin's pattern, justified because customer-guest has fewer variants and the readability win is real.)

#### A.4.b Button.jsx

Diff:

```diff
+import { Loader2 } from 'lucide-react';
 import styles from './Button.module.css';

 export function Button({
   variant = 'primary',
   size = 'md',
-  icon,
+  icon: Icon,
+  iconPosition = 'start',
+  loading = false,
   full = false,
   onClick,
   type = 'button',
   disabled = false,
   ariaLabel,
   children,
+  className,
+  ...rest
 }) {
+  const isDisabled = disabled || loading;
+
   const classes = [
     styles.btn,
     styles[variant],
     styles[size],
     full ? styles.full : '',
+    loading ? styles.loading : '',
+    className || '',
   ]
     .filter(Boolean)
     .join(' ');

+  const iconEl = loading ? (
+    <Loader2 size={16} strokeWidth={1.8} className={styles.spinner} />
+  ) : Icon ? (
+    typeof Icon === 'function'
+      ? <Icon size={16} strokeWidth={1.8} className={styles.icon} />
+      : <span className={styles.icon}>{Icon}</span>
+  ) : null;
+
   return (
     <button
       type={type}
       className={classes}
       onClick={onClick}
-      disabled={disabled}
+      disabled={isDisabled}
       aria-label={ariaLabel}
+      aria-busy={loading}
+      {...rest}
     >
-      {icon ? <span className={styles.icon}>{icon}</span> : null}
-      {children}
+      {iconPosition === 'start' ? iconEl : null}
+      {children ? <span className={styles.label}>{children}</span> : null}
+      {iconPosition === 'end' ? iconEl : null}
     </button>
   );
 }
```

Note on backward compat: existing customer-guest call sites pass `icon` as a JSX node (e.g. `<Search />`). The new resolution branch handles both — if `icon` is a component (like admin's `icon: Icon` pattern), it instantiates with the admin-standard `size={16} strokeWidth={1.8}`; if it's already a JSX node, it wraps it as before. **No call site breaks.**

#### A.4.c Confirm prop signature is purely additive

| Existing prop | Behavior preserved? |
|---|---|
| `variant` (`primary`/`outline`/`ghost`/`danger`) | yes |
| `size` (`sm`/`md`/`lg`) | yes |
| `icon` (JSX node) | yes (auto-detected branch) |
| `full` | yes |
| `onClick` / `type` / `disabled` / `ariaLabel` / `children` | yes |
| **New:** `loading`, `iconPosition`, `className`, `...rest` | additive only |

Variants/sizes API unchanged. Admin has additional `success` variant + `iconPosition` that we adopt; customer-guest has no `success` Button consumer today, so adding the variant CSS is unnecessary and out of scope.

---

### A.5 InputField parity

Target: `customer-guest/src/components/InputField.{jsx,module.css}`.

Reference: `Admin-panel/src/components/ui/InputField.{jsx,module.css}` (R3 in audit).

**Prop signature is purely additive**. Existing call sites (Login, Register, Checkout, CustomOrder, ContactPage) keep their `<InputField label="..." type="..." value={x} onChange={...} placeholder={...} />` shape. New optional props: `error`, `hint`, `required`, `suffix`, plus pass-through `...rest` for native input attrs.

#### A.5.a InputField.jsx

Diff:

```diff
 import { useId } from 'react';
 import styles from './InputField.module.css';

 export function InputField({
   label,
   type = 'text',
   placeholder,
   textarea = false,
   rows = 4,
   select = false,
   options = [],
   id,
   name,
   value = '',
   onChange,
   disabled = false,
+  error,
+  hint,
+  required = false,
+  suffix,
+  ...rest
 }) {
   const generatedId = useId();
   const fieldId = id || generatedId;
+  const errorId = `${fieldId}-error`;
+  const hintId = `${fieldId}-hint`;
+  const describedBy = error ? errorId : hint ? hintId : undefined;

   return (
     <div className={styles.wrapper}>
       {label ? (
         <label htmlFor={fieldId} className={styles.label}>
           {label}
+          {required ? <span className={styles.required} aria-hidden="true"> *</span> : null}
         </label>
       ) : null}

-      {textarea ? (
-        <textarea
-          id={fieldId}
-          name={name}
-          placeholder={placeholder}
-          rows={rows}
-          className={styles.field}
-          value={value}
-          onChange={onChange}
-          disabled={disabled}
-        />
-      ) : select ? (
-        <select id={fieldId} name={name} className={`${styles.field} ${styles.select}`} value={value} onChange={onChange} disabled={disabled}>
-          {placeholder ? (
-            <option value="" disabled>{placeholder}</option>
-          ) : null}
-          {options.map((opt) => (<option key={opt} value={opt}>{opt}</option>))}
-        </select>
-      ) : (
-        <input
-          id={fieldId}
-          name={name}
-          type={type}
-          placeholder={placeholder}
-          className={styles.field}
-          value={value}
-          onChange={onChange}
-          disabled={disabled}
-        />
-      )}
+      <div className={styles.inputWrapper}>
+        {textarea ? (
+          <textarea
+            id={fieldId}
+            name={name}
+            placeholder={placeholder}
+            rows={rows}
+            className={[
+              styles.field,
+              error ? styles.inputError : '',
+            ].filter(Boolean).join(' ')}
+            value={value}
+            onChange={onChange}
+            disabled={disabled}
+            required={required}
+            aria-invalid={!!error}
+            aria-describedby={describedBy}
+            {...rest}
+          />
+        ) : select ? (
+          <select
+            id={fieldId}
+            name={name}
+            className={[
+              styles.field,
+              styles.select,
+              error ? styles.inputError : '',
+            ].filter(Boolean).join(' ')}
+            value={value}
+            onChange={onChange}
+            disabled={disabled}
+            required={required}
+            aria-invalid={!!error}
+            aria-describedby={describedBy}
+            {...rest}
+          >
+            {placeholder ? (<option value="" disabled>{placeholder}</option>) : null}
+            {options.map((opt) => (<option key={opt} value={opt}>{opt}</option>))}
+          </select>
+        ) : (
+          <input
+            id={fieldId}
+            name={name}
+            type={type}
+            placeholder={placeholder}
+            className={[
+              styles.field,
+              error ? styles.inputError : '',
+              suffix ? styles.hasSuffix : '',
+            ].filter(Boolean).join(' ')}
+            value={value}
+            onChange={onChange}
+            disabled={disabled}
+            required={required}
+            aria-invalid={!!error}
+            aria-describedby={describedBy}
+            {...rest}
+          />
+        )}
+        {suffix ? <div className={styles.suffix}>{suffix}</div> : null}
+      </div>
+      {error ? (
+        <span id={errorId} className={styles.errorMsg} role="alert">
+          {error}
+        </span>
+      ) : null}
+      {hint && !error ? (
+        <span id={hintId} className={styles.hint}>
+          {hint}
+        </span>
+      ) : null}
     </div>
   );
 }
```

Customer-guest preserves its `textarea`/`select` extensions (admin doesn't have them). Suffix slot is only wired for the `<input>` branch — admin's pattern. Required asterisk wires for all three branches. Aria wiring (`aria-invalid`, `aria-describedby`) wires for all three branches.

#### A.5.b InputField.module.css

Add: `inputWrapper` (for suffix positioning), `required` (asterisk), `inputError`, `errorMsg`, `hint`, `hasSuffix`, `suffix`, plus the shake keyframe.

```diff
 .wrapper {
   display: flex;
   flex-direction: column;
   width: 100%;
+  gap: var(--space-1);
 }

 .label {
   font-size: var(--font-size-xs);
   font-weight: 600;
   color: var(--color-navy-light);
   display: block;
-  margin-bottom: var(--space-2);
+  margin-bottom: 0;
+  transition: color var(--transition-fast);
+}
+
+.required {
+  color: var(--color-error);
+  font-weight: 700;
 }

+.inputWrapper {
+  position: relative;
+  width: 100%;
+}
+
 .field {
   width: 100%;
   padding: 10px 14px;
   border: 1px solid var(--color-cream-mid);
   border-radius: var(--radius-md);
   font-size: var(--font-size-sm);
   font-family: var(--font-arabic);
   direction: rtl;
   background-color: var(--color-cream);
   color: var(--color-navy-light);
   box-sizing: border-box;
   transition: border-color var(--transition-fast), box-shadow var(--transition-fast),
     background-color var(--transition-fast);
   outline: none;
 }

 .field:focus {
   border-color: var(--color-gold);
   box-shadow: var(--glow-gold);
   background-color: var(--color-white);
 }

+.field:focus-visible {
+  outline: none;
+  border-color: var(--color-gold);
+  box-shadow: var(--glow-gold);
+}
+
 .field:disabled {
   background-color: var(--color-cream-dark);
   color: var(--color-stone);
   cursor: not-allowed;
   border-color: var(--color-cream-mid);
   opacity: 0.6;
 }

 textarea.field {
   resize: vertical;
 }

 .select {
   appearance: none;
   cursor: pointer;
 }

+.hasSuffix {
+  padding-inline-end: var(--space-10);
+}
+
+.suffix {
+  position: absolute;
+  inset-inline-end: var(--space-3);
+  top: 50%;
+  transform: translateY(-50%);
+  display: flex;
+  align-items: center;
+  color: var(--color-stone-mid);
+  pointer-events: none;
+  z-index: 2;
+}
+
+.inputError {
+  border-color: var(--color-error);
+  animation: inputShake 0.3s ease-in-out;
+}
+
+.inputError:focus,
+.inputError:focus-visible {
+  border-color: var(--color-error);
+  box-shadow: var(--glow-error);
+}
+
+.errorMsg {
+  font-size: var(--font-size-xs);
+  color: var(--color-error);
+  font-weight: 600;
+  margin-block-start: var(--space-1);
+}
+
+.hint {
+  font-size: var(--font-size-xs);
+  color: var(--color-stone);
+  margin-block-start: var(--space-1);
+}
+
+@keyframes inputShake {
+  0%, 100% { transform: translateX(0); }
+  16% { transform: translateX(-3px); }
+  33% { transform: translateX(3px); }
+  50% { transform: translateX(-3px); }
+  66% { transform: translateX(3px); }
+  83% { transform: translateX(-2px); }
+}
+
+@media (prefers-reduced-motion: reduce) {
+  .inputError {
+    animation: none;
+  }
+}
```

Reduced-motion guard: respects `prefers-reduced-motion: reduce`. Audit explicitly flagged this as a craft signal in §2.11 (SceneEditor honors it; field-level shake should too).

#### A.5.c Confirm prop signature is purely additive

| Existing prop | Behavior preserved? |
|---|---|
| `label`, `type`, `placeholder`, `textarea`, `rows`, `select`, `options`, `id`, `name`, `value`, `onChange`, `disabled` | yes |
| **New:** `error`, `hint`, `required`, `suffix`, `...rest` | additive only |

No call site breaks. Login/Register/Checkout/CustomOrder consumers continue rendering identically until E3 migrates them.

---

### Edge cases handled

- **focus-visible on Button**: existing `:focus-visible` on `.btn` is preserved (`box-shadow: var(--glow-gold); outline: none;` from Button.module.css:16-19) — admin parity.
- **focus-visible on InputField**: added explicit `.field:focus-visible` rule (admin's pattern). Distinct from `:focus` so non-keyboard mouse-clicks don't trigger the gold ring.
- **error + hint mutual exclusion**: when both are set, only `error` renders (admin's pattern: hint is hidden when error is present). Wired via `hint && !error` JSX guard.
- **`aria-describedby`**: chains correctly to `errorId` (when error present) or `hintId` (when only hint present), matches admin.
- **`aria-invalid`**: bound to `!!error` so screen readers hear the error state immediately, not just the message.
- **`aria-busy` on loading Button**: signals async state to AT.
- **RTL**: all spacing uses logical properties (`padding-block`/`inline`, `inset-inline-end`, `margin-block-start`). The pre-existing `direction: rtl` on `.field` is preserved (audit §2.2 flagged this as P3 — keeping for now; the chatbot drawer uses `[dir]` inheritance — not in E1 scope to reconcile).
- **Reduced-motion**: error shake animation gated on `prefers-reduced-motion: reduce`. Spinner already implicitly respects it via the global pattern; if needed, a follow-up can wrap the spinner in the same media query, but it's already a calm 0.8s linear rotation — within laws.
- **className passthrough on Button**: `className` prop merges with internal classes so consumers can layer scoped CSS.
- **Spinner color**: `currentColor` so it reads correctly across all variants without per-variant overrides.
- **Empty/loading/error InputField copy**: this round adds the API; consumers stay on their existing inline blocks until E3/E4 migrate them. Once migrated, the inline blocks deleted in A.3 will not need a replacement — the InputField will own that pixel real estate.

### Files NOT touched (E1 scope discipline)

E1 owns atoms + tokens + drift renames only. The following are explicitly out of scope:

- `LoginPage.jsx`, `RegisterPage.jsx`, `CheckoutPage.jsx`, `CustomOrderPage.jsx`, `ContactPage.jsx` — InputField consumers; E3 migrates them to use the new `error`/`hint`/`required` props.
- `ProductPage.jsx` (beyond the inline color renames in A.2/A.3) — image discipline, hover affordance, console cleanup → E2.
- `CartPage.jsx` (beyond the inline color/bg renames in A.2/A.3) — skeleton, confirm-modal, console cleanup → E2.
- `ShopPage.jsx` (beyond the error block in A.3.c) — pagination, focus-visible, skeleton tiles → E2.
- `AddressesPage.module.css` (beyond the cream-light + dead-fallback fixes in A.1.a) — confirm modal, hover signature → E3.
- `Navbar.{jsx,module.css}`, `Footer.{jsx,module.css}`, `PageHero.module.css`, `SectionHeader.module.css`, `FAQItem.module.css`, `HomePage.module.css`, `NotFoundPage.module.css`, `SceneEditor/*` → E4.
- `QuantitySelector.{jsx,module.css}`, `Breadcrumb.module.css` — listed in audit §5 as E1 in spirit, but the orchestrator's E1-CG scope above explicitly does not include them this round. Touch-target fixes are deferred to a later atom polish pass.
- `Admin-panel/*` — read-only reference, never modified.
- `customer-guest/.env` — git-status shows it as M; not in E1 scope.

---

## [PART B — Enhancements]

Two enhancements, both flagged in audit §3 as foundation-grade (Part B candidates #4 and #5). Both are pure new-component additions consumed by every page engineer downstream — they belong with E1.

### B.1 Skeleton primitive (audit Part B #4)

**Files**:
- `customer-guest/src/components/Skeleton.jsx` (new)
- `customer-guest/src/components/Skeleton.module.css` (new)

**API** (additive only — no consumer required this round):

```jsx
<Skeleton variant="row" />            // single horizontal bar (text line)
<Skeleton variant="card" />           // square-ish block (product tile, address card)
<Skeleton variant="image" />          // image placeholder, 4:3 aspect-ratio
<Skeleton variant="row" width="60%" /> // optional override
<Skeleton variant="row" count={3} />  // render N stacked rows
```

Component (~50 LOC):

```jsx
import styles from './Skeleton.module.css';

export function Skeleton({ variant = 'row', width, height, count = 1, className }) {
  const items = Array.from({ length: count }, (_, i) => i);
  const style = { width, height };
  return (
    <>
      {items.map((i) => (
        <div
          key={i}
          className={[styles.skeleton, styles[variant], className].filter(Boolean).join(' ')}
          style={style}
          aria-hidden="true"
        />
      ))}
    </>
  );
}

export default Skeleton;
```

CSS (uses existing `skeletonShimmer` keyframe from `global.css:160-167` and `--color-cream-mid` from tokens):

```css
.skeleton {
  background: linear-gradient(
    90deg,
    var(--color-cream-mid) 25%,
    var(--color-cream-dark) 50%,
    var(--color-cream-mid) 75%
  );
  background-size: 200% 100%;
  animation: skeletonShimmer 1.4s ease-in-out infinite;
  border-radius: var(--radius-sm);
  display: block;
}

.row {
  height: 14px;
  width: 100%;
  margin-block: var(--space-1);
}

.card {
  height: 120px;
  width: 100%;
  border-radius: var(--radius-md);
}

.image {
  width: 100%;
  aspect-ratio: 4 / 3;
  border-radius: var(--radius-md);
}

@media (prefers-reduced-motion: reduce) {
  .skeleton {
    animation: none;
    opacity: 0.7;
  }
}
```

**Why brand-strengthening (criteria: clarity + rhythm)**

- *Clarity*: replaces seven plain-text "جاري التحميل…" `<div style>` blocks (CartPage, WishlistPage, MyOrdersPage, MyReviewsPage, AddressesPage, ProductPage, ShopPage per audit §2.14). Removes "is this empty or loading?" ambiguity.
- *Rhythm*: keeps the page's vertical layout intact during fetch. CLS during cart load is currently ~the entire viewport; skeleton replicates the expected layout footprint.
- Mirrors admin's `DataTable.skeletonCell` shimmer (audit R5).

**Why not decoration**: layout-shift mitigation is functional, not cosmetic. The current pattern actively breaks the page rhythm on every async surface.

### B.2 EmptyState primitive (audit Part B #5; port admin R4)

**Files**:
- `customer-guest/src/components/EmptyState.jsx` (new)
- `customer-guest/src/components/EmptyState.module.css` (new)

Direct port of `Admin-panel/src/components/ui/EmptyState.{jsx,module.css}` (R4) with three minor adaptations:

1. **Token names**: admin uses `--color-cream-dark` and `--color-text-secondary`; customer-guest uses `--color-cream-dark` (same) and `--color-stone` (instead of `--color-text-secondary` which doesn't exist here).
2. **Button import**: imports the customer-guest `Button` (`./Button.jsx`), not admin's. Same `variant="outline"` API.
3. **Font weight**: admin uses `var(--font-weight-bold)`; customer-guest uses literal `700` because `--font-weight-bold` isn't tokenized here. **Open question for orchestrator**: do we tokenize font weights in a follow-up? Logging only, not blocking.

JSX (~30 LOC), identical shape to admin:

```jsx
import Button from './Button.jsx';
import styles from './EmptyState.module.css';

export function EmptyState({ icon: Icon, title, description, actionLabel, onAction }) {
  return (
    <div className={styles.container}>
      {Icon ? (
        <div className={styles.iconWrapper}>
          <Icon size={64} strokeWidth={1.2} className={styles.icon} />
        </div>
      ) : null}
      <h3 className={styles.title}>{title}</h3>
      {description ? <p className={styles.description}>{description}</p> : null}
      {actionLabel && onAction ? (
        <Button variant="outline" onClick={onAction}>{actionLabel}</Button>
      ) : null}
    </div>
  );
}

export default EmptyState;
```

CSS (~55 LOC), mirrors admin exactly with token swaps:

```css
.container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-5);
  padding: var(--space-16);
  text-align: center;
}

.iconWrapper {
  color: var(--color-cream-dark);
  animation: emptyFloat 3s ease-in-out infinite;
}

@keyframes emptyFloat {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-6px); }
}

.icon {
  opacity: 0.6;
}

.title {
  font-size: var(--font-size-lg);
  font-weight: 700;
  color: var(--color-stone-dark);
  margin: 0;
  animation: emptyFadeInUp 0.4s ease-out 0.1s backwards;
}

.description {
  font-size: var(--font-size-sm);
  color: var(--color-stone);
  max-width: 320px;
  line-height: 1.7;
  margin: 0;
  animation: emptyFadeInUp 0.4s ease-out 0.2s backwards;
}

@keyframes emptyFadeInUp {
  from { opacity: 0; transform: translateY(10px); }
  to   { opacity: 1; transform: translateY(0); }
}

@media (prefers-reduced-motion: reduce) {
  .iconWrapper { animation: none; }
  .title, .description { animation: none; }
}
```

(Animation keyframe names are scoped uniquely — `emptyFloat`, `emptyFadeInUp` — to avoid collision with `global.css`'s existing `fadeInUp`/`float`-style keyframes if any are named identically by E2/E3 down the line.)

**Why brand-strengthening (criteria: clarity + hierarchy)**

- *Clarity*: every empty state today (Wishlist has bespoke, Cart has bespoke, MyOrders has plain text, MyReviews has plain text, search-no-results doesn't render at all) is a different micro-shape. One shared component → one tone.
- *Hierarchy*: the floating-icon → title → description → CTA pattern is admin's signature for "no data" surfaces. Cross-app coherence.

**Why not decoration**: reduces total UI surface area (fewer bespoke implementations → less drift), and gives the customer-guest team a single place to copy-edit Arabic empty-state strings consistently.

---

## Risks / open questions

1. **Spinner color in Button**: admin hardcodes `var(--color-gold)`; customer-guest plan uses `currentColor`. Justified above for variant compatibility, but flag for orchestrator if cross-app pixel-parity is preferred over readability across variants.
2. **Shake keyframe scope**: kept local to LoginPage / RegisterPage / InputField (each module-CSS file declares its own). Could be promoted to `global.css` in a later round to share the animation across modules. Out of scope this round.
3. **Font-weight tokens**: admin uses `--font-weight-bold` / `--font-weight-medium`. Customer-guest tokens.css doesn't define them. EmptyState plan uses literal `700` to ship. Defer to orchestrator: tokenize font weights in a follow-up?
4. **`direction: rtl` on InputField `.field`** (audit §2.2 P3): kept as-is. Inherits from `[dir]` on the chatbot drawer is the alternative; reconciling these two policies is out of E1 scope.
5. **Admin Button `success` variant**: admin has it; customer-guest does not. Plan does NOT add it because no consumer needs it. Flag in case the orchestrator wants symmetry.
6. **TextArea / Select in InputField**: customer-guest has these branches; admin's InputField does not. Plan preserves them as-is (and wires `aria-invalid` / `error` / `required` for all three branches). Pure additive on top of an already-divergent shape.
7. **Login/Register shake keyframe duplication**: each `module.css` file declares its own `@keyframes shake`. After A.3, both files have identical 6-stop keyframes. Could be promoted to `global.css` (one source of truth) — flagged as small follow-up.
8. **Deferred to orchestrator**: confirm that page-consumer migrations (Login, Register, Checkout, CustomOrder, Contact, AccountPage form fields) to the upgraded InputField are E3's responsibility, not E1's. If E1 is expected to migrate them, the scope is meaningfully larger.
9. **Skeleton + EmptyState bundle cost**: ~150 LOC across 4 files. Both consumed by E2/E3/E4. Net code reduction once consumers migrate (replaces 7+ inline loading blocks and 5+ bespoke empty states).

---

## Execution log (EXECUTOR-E1-CG)

### A.1 — tokens.css fixes

- `customer-guest/src/styles/tokens.css` line 64 (insertion):
  - before: ramp jumped `-15` → `-85`
  - after: added `--color-white-alpha-70: color-mix(in srgb, var(--color-white), transparent 30%);` between `-15` and `-85`
- `customer-guest/src/pages/AddressesPage.module.css`:
  - line 43: `var(--color-cream-light, #faf7f0)` → `var(--color-cream-dark)`
  - line 85: `var(--color-error, #c0392b)` → `var(--color-error)`
  - lines 92, 94: dead `, #c0392b` fallbacks removed
  - line 123: `var(--color-error, #c0392b)` → `var(--color-error)`
- `customer-guest/src/pages/CustomOrderPage.module.css`:
  - line 41: `border-left: 4px solid` → `border: 1px solid` (side-stripe ban removed)
  - line 75: dropped `, rgba(212, 175, 55, 0.10)` fallback
  - line 76: `var(--color-gold-dark, #8a6d1a)` → `var(--color-gold-dark)` (wrong-hex fallback removed)
  - line 77: `var(--color-gold-alpha-20, rgba(212, 175, 55, 0.25))` → `var(--color-gold-alpha-25)`
  - line 80: `var(--font-arabic, inherit)` → `var(--font-arabic)`

### A.2 — Token-name drift renames (8 files)

- `customer-guest/src/components/Badge.module.css` lines 16, 17, 26, 27, 31, 32: `--color-green*` → `--color-success*`, `--color-orange*` → `--color-warning*`
- `customer-guest/src/components/OrderSummary.module.css` line 77: `--color-green` → `--color-success`
- `customer-guest/src/components/OrderSummary.jsx` lines 98–99: bg `'#fee'/'#f0fdf4'` → token bgs (deviation; verification grep would have flagged), color `--color-red/--color-green` → `--color-error/--color-success`
- `customer-guest/src/pages/ProductPage.jsx` lines 387–388, 400–401: bg + color tokens
- `customer-guest/src/pages/ProductPage.module.css` line 150: `--color-green` → `--color-success`
- `customer-guest/src/pages/ConfirmationPage.module.css` line 12: `--color-green` → `--color-success`
- `customer-guest/src/components/TrackingStep.module.css` lines 27, 49, 63: `--color-green` → `--color-success`
- `customer-guest/src/pages/CartPage.jsx` lines 294, 338: `--color-red` → `--color-error`
- `customer-guest/src/pages/WishlistPage.jsx` line 74: `--color-red` → `--color-error`
- `customer-guest/src/pages/ProductPage.jsx` line 275 (deviation, see below): `--color-red` → `--color-error`

### A.3 — Hardcoded hex error blocks → token-driven

- `customer-guest/src/pages/LoginPage.module.css` lines 117–134: `.errorMessage` hex (`#fee/#f99/#c33`) → tokens; shake duration 0.5s → 0.3s; 3-stop keyframe → 6-stop admin-parity keyframe
- `customer-guest/src/pages/RegisterPage.module.css` lines 57–74: identical pattern
- `customer-guest/src/pages/ShopPage.jsx` lines 209–220: `#FEE2E2/#DC2626/#991B1B` → tokens; `borderLeft: 4px solid` → `border: 1px solid` (side-stripe ban removed); spacing/radius tokenized
- `customer-guest/src/pages/ProductPage.jsx` lines 387, 400: bg `'#fee'/'#f0fdf4'` → `var(--color-error-bg)/var(--color-success-bg)` (combined with A.2)
- `customer-guest/src/pages/CartPage.jsx` lines 333–345: `quantityError` block, hex `#fee` → `var(--color-error-bg)`, added `border: 1px solid var(--color-error)`
- `customer-guest/src/pages/CustomOrderPage.module.css` line 41: side-stripe ban (already covered in A.1)

### A.4 — Button parity (purely additive)

- `customer-guest/src/components/Button.module.css`:
  - lines 1–17: replaced `transition: all` with discrete property list; added `user-select: none`
  - new `.primary:active:not(:disabled)` (scale 0.97 + shadow)
  - new `.danger:active:not(:disabled)` (scale 0.97)
  - new `.btn.loading` opacity 0.7 + pointer-events none
  - new `.spinner` with `currentColor` + `@keyframes spin`
- `customer-guest/src/components/Button.jsx`:
  - imports `Loader2` from lucide-react
  - new props: `iconPosition`, `loading`, `className`, `...rest`
  - existing `icon` prop now accepts function-component or JSX node (auto-detected)
  - emits `aria-busy={loading}`, `aria-label`, supports `iconPosition` start/end
  - children wrap in `<span className={styles.label}>` (additive — no break)
  - skipped `success` variant per orchestrator

### A.5 — InputField parity (purely additive)

- `customer-guest/src/components/InputField.jsx`: full rewrite preserving textarea/select branches; new props `error`, `hint`, `required`, `suffix`, `...rest`; `aria-invalid` / `aria-describedby` / `role="alert"` wired across all three branches
- `customer-guest/src/components/InputField.module.css`: full rewrite — preserves `direction: rtl` on `.field`; adds `.required`, `.inputWrapper`, `.hasSuffix`, `.suffix`, `.inputError`, `.errorMsg`, `.hint`; adds `.field:focus-visible`; adds `@keyframes inputShake` (6-stop, 0.3s); reduced-motion guard on `.inputError`

### B.1 — Skeleton primitive (new files)

- `customer-guest/src/components/Skeleton.jsx`: 21 lines, `<Skeleton variant="row|card|image" width height count className />`
- `customer-guest/src/components/Skeleton.module.css`: 38 lines, three variants, uses existing `skeletonShimmer` keyframe from `global.css`, reduced-motion guard

### B.2 — EmptyState primitive (new files)

- `customer-guest/src/components/EmptyState.jsx`: 22 lines, mirrors admin shape, uses customer-guest Button via outline variant
- `customer-guest/src/components/EmptyState.module.css`: 45 lines, scoped `emptyFloat` and `emptyFadeInUp` keyframes, reduced-motion guard, literal `font-weight: 700` per orchestrator decision

### Verification grep results

- `--color-red\b|--color-green\b|--color-orange\b` in `customer-guest/src` → No matches (all consumer references migrated). tokens.css has no such tokens defined; only `*-success/-error/-warning/-info` exist.
- `border-left: 4px` in `customer-guest/src` → No matches.
- `#fee\b|#f99\b|#c33\b|#FEE2E2\b|#DC2626\b|#991B1B\b|#f0fdf4\b` in `customer-guest/src` → No matches.
- `--color-white-alpha-70` → confirmed defined in `tokens.css:64` and consumed in `global.css:291`.
- `Skeleton.{jsx,module.css}` and `EmptyState.{jsx,module.css}` exist in `customer-guest/src/components/`.

### Deviations from plan

1. **OrderSummary.jsx line 98 bg fix**: plan A.2 listed only line 99 (color) for OrderSummary.jsx, but verification grep `#fee\b|#f0fdf4\b` includes line 98. Applied the same A.3-style hex→token fix to keep the verification clean. Same expression, same file, no scope expansion.
2. **ProductPage.jsx line 275 `--color-red` rename**: plan A.2 listed lines 388 and 401 for ProductPage.jsx. A third occurrence was on line 275 (the top-level error fallback). Verification grep `--color-red\b` would have failed. Applied the same rename. Same file, same pattern, same vocabulary fix.

No other deviations. Login/Register/Checkout/etc. consumers untouched per scope discipline.
