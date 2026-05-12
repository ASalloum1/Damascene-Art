# Shared Components Verification Report

Scope: confirm Button / Input / Card / Modal / Badge parity across the two non-admin apps
(`store-manager-dashboard`, `customer-guest`) using `Admin-panel` as a READ-ONLY reference.

Files compared:
- `frontend/Admin-panel/src/components/ui/{Button,Badge,InputField,Modal}.{jsx,module.css}` (read-only)
- `frontend/store-manager-dashboard/src/components/ui/{Button,Badge,InputField,Modal}.{jsx,module.css}`
- `frontend/customer-guest/src/components/{Button,Badge,InputField}.{jsx,module.css}` (no Modal)

Method: byte-level read of every file plus a `Grep` sweep for stale class consumers (e.g. `activeView`).

---

## Button parity (Store-Manager vs Admin)

`store-manager-dashboard/src/components/ui/Button.module.css` is **byte-for-byte identical** to
`Admin-panel/src/components/ui/Button.module.css` (both 148 lines, same content). Same for `Button.jsx`
(both 64 lines).

Checks against Admin reference:

| Check                | Admin (reference)                                         | Store-Manager           |
| -------------------- | --------------------------------------------------------- | ----------------------- |
| `:focus-visible`     | **NOT present** (no rule in admin file)                   | NOT present (mirrors admin) |
| `:active` press      | Present — `.variant-primary:active` L66, `.variant-danger:active` L93, `.variant-success:active` L119 (`transform: scale(0.97)`) | Present (identical)         |
| `loading` state      | Present — `.btn.loading` L26 (opacity 0.7, pointer-events: none) + `<Loader2>` spinner | Present (identical)         |
| Explicit transition  | Present — L12-14 (`background-color`, `color`, `border-color`, `opacity`, `box-shadow`, `transform` × `--transition-fast`) | Present (identical)         |
| `aria-busy={loading}`| Present — Button.jsx L55                                  | Present (identical)         |
| `disabled` handling  | Present — `.btn:disabled` L20                             | Present (identical)         |

**Resolution of the contradictory audit claims:**
- Auditor A claim ("Button.module.css byte-identical with admin"): **TRUE**.
- E4-SM Risk #1 ("Button has no focus-visible style"): **TRUE in absolute terms**, but
  the gap is inherited from admin, not introduced by store-manager.

Both audit notes are individually correct. Reconciling them: the missing `:focus-visible` is a
**parent-level gap in the admin reference**, not a store-manager deviation. Adding the rule to
store-manager only would violate the "byte-identical with admin" parity contract that Auditor A
verified.

**Action:** report-only (not edited). Per the task constraints we cannot modify admin, and a
unilateral SM edit would intentionally diverge SM from its reference. Recommend a follow-up to
add `:focus-visible` to admin first, then re-mirror to store-manager.

---

## Button parity (Customer-Guest vs Admin)

Customer-Guest's Button is intentionally a **separate implementation** (different class API:
`primary/outline/ghost/danger` vs admin's `variant-primary/...`; different size system; different
default `font-weight`, `border` style; no `success` variant). It is not expected to be
byte-identical with admin.

| Check                | Admin                       | Customer-Guest                                        |
| -------------------- | --------------------------- | ----------------------------------------------------- |
| `:focus-visible`     | NOT present                 | **Present** — `Button.module.css` L22-25 (`box-shadow: var(--glow-gold)`) |
| `:active` press      | Present (variant-scoped)    | Present — `.primary:active` L43, `.danger:active` L76 (`transform: scale(0.97)`) |
| `loading` state      | Present                     | Present — `.btn.loading` L108 + `<Loader2>` spinner   |
| Explicit transition  | Present (6 properties)      | Present — L11-16 (same 6 properties)                  |
| `aria-busy={loading}`| Present                     | Present — Button.jsx L47                              |
| `aria-label` prop    | via `...rest` only          | First-class prop — Button.jsx L14, L46                |

Customer-Guest divergences vs admin (intentional, not gaps):
- Has `:focus-visible` glow that admin lacks (this is the better behavior).
- Variant token names: `primary/outline/ghost/danger` (no `success`).
- Uses `var(--color-navy)`, `var(--color-error-bg)`, `var(--color-cream-mid)` (CG token vocabulary).
- Default `font-weight: 700` (admin uses `var(--font-weight-medium)`).
- Adds explicit `aria-label` prop and `full` (not `fullWidth`) class.

All required behaviors (focus-visible, active press, loading state, transitions, aria-busy) ship.

---

## InputField parity (Store-Manager)

`store-manager-dashboard/src/components/ui/InputField.{jsx,module.css}` is **byte-for-byte
identical** to `Admin-panel/src/components/ui/InputField.{jsx,module.css}` (jsx 81 lines, css 100
lines). The full admin pattern is shipped:

- `label` rendering — InputField.jsx L40-44
- `required` asterisk — L42 (`<span className={styles.required} aria-hidden="true"> *</span>`)
- `error` message — L68-72 with `id={inputId}-error` and `role="alert"`
- `hint` text — L73-77 with `id={inputId}-hint`, suppressed when error present
- `aria-invalid={!!error}` — L55
- `aria-describedby` — L56-58 (error wins over hint, undefined when neither)
- `useId()` fallback for input id — L34-35
- Suffix slot, disabled, RTL `direction` (CSS L31), shake animation on error (CSS L73)

Verdict: pass.

---

## InputField parity (Customer-Guest)

Customer-Guest InputField is a superset of admin's pattern (it also handles `textarea` and `select`
in the same atom). All admin behaviors are present:

| Check                          | Admin                  | Customer-Guest                                      |
| ------------------------------ | ---------------------- | --------------------------------------------------- |
| `label` + `htmlFor`            | L40-44                 | InputField.jsx L31-36                               |
| `required` asterisk            | L42 (`aria-hidden`)    | L34 (`aria-hidden`)                                 |
| `error` message + `role=alert` | L69                    | L108 (`<span id={errorId} role="alert">`)           |
| `hint` text, suppressed on err | L73-77                 | L112-116 (`{hint && !error ? ...}`)                 |
| `aria-invalid={!!error}`       | L55                    | L53, L70, L100 (input/textarea/select all set it)   |
| `aria-describedby`             | L56-58                 | L27 + applied to all 3 control types                |
| `useId()` fallback             | L34-35                 | L23-24                                              |
| Suffix slot                    | L66                    | L105                                                |
| `required` on control          | L54                    | L52, L69, L99                                       |

Customer-Guest extension (not a gap): supports `textarea` (`rows` prop) and `select` (`options`
prop) inside the same component, gated by boolean props.

Verdict: pass — admin a11y / error / hint / aria-* contract fully ships.

---

## Badge parity

| App            | Variant API                                                     | Sizes  | Notes                            |
| -------------- | --------------------------------------------------------------- | ------ | -------------------------------- |
| Admin          | `success`, `danger`, `warning`, `info`, `default`, `purple`, `gold` | sm, md | Hover: `transform: scale(1.03)`  |
| Store-Manager  | **identical to admin** (byte-identical CSS, byte-identical JSX) | sm, md | Same hover, same border treatment |
| Customer-Guest | `primary`, `new`, `sale`, `success`, `warning`, `error`, `neutral` | n/a    | **Different API** (e-commerce-flavored) |

Store-Manager Badge: `Badge.jsx` (42 lines) and `Badge.module.css` (73 lines) are both
byte-for-byte identical to admin.

Customer-Guest Badge: intentionally a different atom — different variant vocabulary
(`primary/new/sale/...`), no size prop, no inline `color`/`bg` overrides, no hover transform.
Renders `<span class="badge variant">{text}</span>`. Token names align with the customer-guest
e-commerce surface (`new`, `sale`).

Status: **two distinct Badge atoms by design.** Customer-Guest does NOT match admin's variant
API — this is the known parity gap, deferred (see "Modal status" rationale). Store-Manager
matches admin perfectly.

If unification is desired in a future pass:
- Option A: extend customer-guest Badge with admin variants (`info`, `default`, `purple`, `gold`,
  `danger`) and add the size system. Risk: minor — currently no consumer relies on the new
  variants.
- Option B: leave as-is and accept divergent Badge taxonomies for the two surfaces.

---

## Modal status

| App            | Modal atom present?                                             |
| -------------- | --------------------------------------------------------------- |
| Admin          | Yes — `Admin-panel/src/components/ui/Modal.jsx` (135 lines)     |
| Store-Manager  | Yes — **byte-for-byte identical** to admin (jsx 135 lines, css equivalent) |
| Customer-Guest | **No Modal atom** — confirmed via `Glob` of `customer-guest/src/components/**` (deferred per orchestrator decision) |

Store-Manager Modal ships the full admin contract: portal via `createPortal`, focus trap on Tab /
Shift+Tab (jsx L37-55), Escape-to-close (L77), scroll lock on `document.body` (L61, L68, L88),
`previousFocusRef` restore (L60, L69), `useId()` for `aria-labelledby`, `role="dialog"` +
`aria-modal="true"`, size map (`sm/md/lg/xl`), close button with `aria-label="إغلاق"`, optional
custom footer, `closeOnBackdrop` opt-out.

Customer-Guest Modal/ConfirmModal is **intentionally deferred** (out of scope per orchestrator).
No dependent components currently require a customer-guest Modal atom.

---

## Edits made

**None.** This is a report-only verification.

The only edit candidate was adding `:focus-visible` to store-manager's `Button.module.css` to
satisfy E4-SM Risk #1. We did not perform this edit because:

1. Admin's `Button.module.css` itself lacks `:focus-visible`, so adding it to store-manager would
   intentionally diverge from the byte-identical-with-admin parity that Auditor A verified, and
   admin is read-only by task contract — we cannot mirror the change upstream.
2. Customer-Guest already ships the rule independently, so the user-facing surfaces with the
   widest external audience already get focus-visible glow.
3. Per the task: light edits are allowed for "missing `:focus-visible` rule **that admin has**."
   Admin doesn't have it, so this case is explicitly out of the allowed-edit envelope.

Dead-CSS sweep: searched all three apps for `activeView` consumers. The class is used in
`Admin-panel/src/pages/admin/ProductsManagement.{jsx,module.css}` (admin-only, has live consumer)
and is **not present** anywhere in store-manager or customer-guest CSS modules. No dead rule to
remove.

Card atom: not a shared component in any of the three apps (admin has `StatCard`, customer-guest
has `CategoryCard`/`ProductCard`/`TestimonialCard`). N/A for this verification.

---

## Verdict

**pass-with-followups**

Strict pass items:
- Store-Manager Button / InputField / Badge / Modal: byte-for-byte identical with admin. Confirmed.
- Customer-Guest Button & InputField: ship all required admin behaviors (focus-visible, active
  press, loading, transitions, aria-busy, error/hint/required/aria-invalid/aria-describedby).
  Confirmed.
- No dead `activeView` rule in either non-admin app. Confirmed.

Recommended follow-ups (out of this verifier's scope):
1. **Add `:focus-visible` to admin `Button.module.css`** (e.g. `.btn:focus-visible { outline:
   none; box-shadow: var(--glow-gold); }`), then re-mirror byte-for-byte to store-manager. This
   resolves E4-SM Risk #1 the right way (without breaking admin parity). Customer-Guest already
   has the equivalent rule.
2. **Customer-Guest Badge variant unification** — decide whether to align CG Badge's API with
   admin's (`success/danger/warning/info/default/purple/gold` + `sm/md`) or formally accept the
   divergence as e-commerce-specific. Currently a soft gap, not blocking.
3. **Customer-Guest Modal/ConfirmModal** — remains deferred per orchestrator decision; revisit
   when a CG flow needs a dialog.
