# MarketingScene + ThemeStrip Tokenization Log

**Date:** 2026-05-09
**Scope:** Admin-panel `MarketingScenePage.module.css` + `ThemeStrip.module.css` (then mirrored to store-manager-dashboard).
**Task:** Replace raw literals with design-system tokens while preserving byte-parity between admin and SM copies.

---

## Constraint analysis

The two files are required to remain byte-identical between `Admin-panel/` and `store-manager-dashboard/`. This forces tokenization to use only tokens whose name AND value match in both apps' `tokens.css`. Specifically:

- **Admin tokens.css** does NOT define any `--color-*-alpha-*` tokens. SM does.
- **`--radius-md`** differs: admin = 8px, SM = 10px. Tokenizing `8px` → `--radius-md` would shift SM by +2px (and `10px` → `--radius-md` would shift admin by +2px). **Both kept raw.**
- **No semibold (`600`) token** exists in either app. All `font-weight: 600` declarations kept raw.
- **Dark-semantic colors** (`#8B2A1F`, `#1F7C46`, `#1F5F8F`) have no token in either app. Kept raw (audit also lists these as "missing semantic token", out of scope).
- **Raw `rgba(...)` literals** (gold-alpha, navy-alpha, black-alpha, error-alpha): admin lacks all alpha tokens, so substituting them would break admin runtime. Per "no new tokens" rule, all rgba literals were preserved.

This constraint reduces the achievable surface to: `--color-white`, `--color-text-*`, brand hex tokens (already in `var(--token, #fallback)` form pre-existing), `--font-weight-{normal|medium|bold|black}`, `--radius-sm` (6), `--radius-lg` (14).

---

## Per-file replacement counts

### `Admin-panel/src/pages/MarketingScenePage.module.css`

| Category | Replacements |
| --- | --- |
| Hex (raw `#FFF` / `#FFFFFF` → `var(--color-white, #FFF)`) | 12 |
| Font-weight literals → token (`800` → `--font-weight-black` ×1, `700` → `--font-weight-bold` ×6) | 7 |
| Radius literals (`14px` → `var(--radius-lg, 14px)`) | 4 |
| RGBA literals → token | 0 (no shared alpha tokens) |
| **Total replacements** | **23** |

**Remaining raw values (intentional):**
- `#8B2A1F` ×3 (dark error red — no token in either app)
- `#1F7C46`, `#1F5F8F` ×1 each (dark success / info — no token)
- `font-weight: 600` ×5 (no semibold token in either app)
- 19 raw radii: `8px`, `10px`, `12px`, `16px`, `50%`, `999px` (no shared tokens; `8`/`10` mismatch between apps)
- 43 raw `rgba(...)` literals (gold/navy/black/error/success/info-alpha — admin has no alpha tokens)

### `Admin-panel/src/components/scene/ThemeStrip.module.css`

| Category | Replacements |
| --- | --- |
| Hex (raw `#FFFFFF` → `var(--color-white, #FFFFFF)`) | 2 |
| Font-weight literals (`700` → bold, `500` → medium) | 2 |
| Radius literals (`14px` → `--radius-lg` ×2; `6px` → `--radius-sm` ×1) | 3 |
| RGBA literals → token | 0 (no shared alpha tokens) |
| **Total replacements** | **7** |

**Remaining raw values (intentional):**
- `#8B2A1F` ×2 (errorBox + retryButton — no dark-error token)
- `font-weight: 600` ×1 (`.retryButton` — no semibold token)
- 6 raw radii (1× `999px`, 1× `8px`, 4× `10px` / shared with no exact token)
- 23 raw `rgba(...)` literals (cardLabel gradient, skeleton shimmer, error-bg, gold-on-hover ring, etc.)

---

## "Closest-token substitutions" with no exact match

None applied. Every substitution was an exact-value match between source raw value and resolved token (e.g., `14px` ↔ `--radius-lg = 14px` in both apps; `#FFF` ↔ `--color-white = #FFFFFF`). When an exact-value token was unavailable in BOTH apps, the raw value was preserved rather than risking a sub-pixel/visual drift.

The reason for the conservative approach: admin's `tokens.css` lacks the `--color-*-alpha-*` family entirely. The orchestrator brief referenced "existing alpha tokens (`--color-gold-alpha-04/08/15/25/35`, `--color-navy-alpha-12/60`, etc.)" — those exist only in SM. Per the "no new tokens" constraint, those substitutions were skipped.

---

## Byte-parity verification (admin ↔ SM)

After mirror (admin → SM, both files):

```
SHA-256 (MarketingScenePage.module.css):
  admin: 25aba2c8cbc690ed6f3dff9c216c5f4aa036ed46326c564731b92fbf581bd59e
  sm:    25aba2c8cbc690ed6f3dff9c216c5f4aa036ed46326c564731b92fbf581bd59e  ✅ identical

SHA-256 (ThemeStrip.module.css):
  admin: d65a04aa6e31186310e06f2465d1ff59aed1a3285c0570638cd07daac6f26670
  sm:    d65a04aa6e31186310e06f2465d1ff59aed1a3285c0570638cd07daac6f26670  ✅ identical
```

Byte counts:
- `MarketingScenePage.module.css`: 13,275 bytes (admin = SM)
- `ThemeStrip.module.css`: 5,134 bytes (admin = SM)

Pre-tokenization baseline (recorded at start of run):
- MarketingScenePage: `605683938672dc4b...` (admin = SM, byte-identical)
- ThemeStrip: `6719f0671b283597...` (admin = SM, byte-identical)

Parity contract maintained throughout.

---

## Build results

- **Admin-panel:** `npm run build` → ✅ clean (`vite v8.0.3`, 2,525 modules, built in 907 ms; 150.38 kB CSS bundle).
- **store-manager-dashboard:** `npm run build` → ✅ clean (`vite v8.0.3`, 2,517 modules, built in 825 ms; 128.67 kB main CSS bundle).

Both builds emit only the pre-existing chunk-size warning for `react-pdf.browser` (unrelated to this change).

---

## Files touched

- `frontend/Admin-panel/src/pages/MarketingScenePage.module.css`
- `frontend/Admin-panel/src/components/scene/ThemeStrip.module.css`
- `frontend/store-manager-dashboard/src/pages/MarketingScenePage.module.css` (mirrored)
- `frontend/store-manager-dashboard/src/components/scene/ThemeStrip.module.css` (mirrored)

No selectors, layout, animation, or media queries were modified. Pure literal-→-token substitution under the byte-parity contract.

---

## Follow-ups (not in scope)

To finish the audit's full remediation list, the design system would need:
1. Admin `tokens.css` to gain the `--color-*-alpha-*` family (mirror from SM).
2. Both apps to gain `--font-weight-semibold: 600`.
3. Both apps to align `--radius-md` (currently 8 admin / 10 SM) and add `--radius-sm-tight: 8px` + `--radius-md-lg: 16px`.
4. Both apps to gain dark-semantic tokens (`--color-error-dark`, `--color-success-dark`, `--color-info-dark`).

These are net-new tokens and were explicitly out of scope ("no new tokens").

---

## Step 5 — Alpha-token mirror to admin (ALPHA-TOKEN-MIRROR pass)

The previous follow-up #1 was authorized. Mirrored the full alpha-token block from
`store-manager-dashboard/src/styles/tokens.css` into
`Admin-panel/src/styles/tokens.css`, preserving exact rgba literal values (so
byte-parity of mirrored CSS modules can hold). Inserted between the `--color-text-on-gold`
block and `/* ── Typography ── */`, with the same `/* ── Alpha colors (Transparency) ── */`
and `/* ── Semantic Alpha Colors ── */` section headers SM uses.

### Tokens added to Admin (33 total)

**Gold-alpha (16):**
`--color-gold-alpha-04, -05, -06, -08, -10, -12, -15, -18, -20, -25, -30, -32, -35, -40, -45, -70`

**White-alpha (9):**
`--color-white-alpha-03, -07, -15, -25, -30, -35, -65, -70, -85`

**Navy-alpha (2):**
`--color-navy-alpha-12, -60`

**Black-alpha (2):**
`--color-black-alpha-15, -40`

**Semantic alpha (4):**
`--color-success-alpha-25`
`--color-error-alpha-20, -25, -40`

All values mirrored byte-exact from SM (e.g., `rgba(200, 164, 90, 0.04)` not `color-mix`).

`--font-weight-semibold: 600` was already present in admin tokens.css (line 58)
prior to this pass — no addition needed; substitution proceeded directly.

---

## Step 6 — Re-tokenization of MarketingScene + ThemeStrip

With alpha tokens now defined in admin, replaced exact-match raw rgba literals
in both files. Mirrored to SM after.

### `Admin-panel/src/pages/MarketingScenePage.module.css`

| Replacement | Count |
| --- | --- |
| `rgba(200, 164, 90, 0.10)` → `var(--color-gold-alpha-10)` | 2 |
| `rgba(200, 164, 90, 0.30)` → `var(--color-gold-alpha-30)` | 2 |
| `rgba(200, 164, 90, 0.35)` → `var(--color-gold-alpha-35)` | 1 |
| `rgba(200, 164, 90, 0.18)` → `var(--color-gold-alpha-18)` | 2 |
| `rgba(200, 164, 90, 0.45)` → `var(--color-gold-alpha-45)` | 2 |
| `rgba(192, 57, 43, 0.4)`  → `var(--color-error-alpha-40)` | 1 |
| `rgba(192, 57, 43, 0.25)` → `var(--color-error-alpha-25)` | 1 |
| `rgba(39, 174, 96, 0.25)` → `var(--color-success-alpha-25)` | 1 |
| `rgba(0, 0, 0, 0.15)` → `var(--color-black-alpha-15)` | 1 |
| `font-weight: 600` → `var(--font-weight-semibold, 600)` | 5 |
| **Total** | **18** |

### `Admin-panel/src/components/scene/ThemeStrip.module.css`

| Replacement | Count |
| --- | --- |
| `rgba(200, 164, 90, 0.18)` → `var(--color-gold-alpha-18)` | 1 |
| `rgba(192, 57, 43, 0.25)` → `var(--color-error-alpha-25)` | 1 |
| `rgba(192, 57, 43, 0.4)`  → `var(--color-error-alpha-40)` | 1 |
| `font-weight: 600` → `var(--font-weight-semibold, 600)` | 1 |
| **Total** | **4** |

No "closest-rung" substitutions used — every replacement is value-exact (e.g.,
`0.30` ↔ `--color-gold-alpha-30 = rgba(200,164,90,0.30)`). Where SM's token
ramp lacks the exact rung, the raw value was preserved (see remaining counts).

---

## Step 7 — Byte-parity verification (admin ↔ SM)

After mirror (admin → SM, both files) post-Step 6 edits:

```
SHA-256 (MarketingScenePage.module.css):
  admin: 309d64d64066c78fcf7f58850908fe01f85d8378db8b0463073c40a2d77ab2b6
  sm:    309d64d64066c78fcf7f58850908fe01f85d8378db8b0463073c40a2d77ab2b6  ✅ identical

SHA-256 (ThemeStrip.module.css):
  admin: 431dcad54a1db13bede20c7072fcc0ca92c4d4a45b3e6f6f6705282394c5e2f3
  sm:    431dcad54a1db13bede20c7072fcc0ca92c4d4a45b3e6f6f6705282394c5e2f3  ✅ identical
```

Byte counts:
- `MarketingScenePage.module.css`: 13,461 bytes (admin = SM)
- `ThemeStrip.module.css`: 5,174 bytes (admin = SM)

Parity contract maintained.

---

## Step 8 — Final raw-value remaining counts

### `MarketingScenePage.module.css` — 30 raw `rgba(...)` remain

| Color family | Values w/o token rung | Reason |
| --- | --- | --- |
| `rgba(0, 0, 0, *)` | 0.02, 0.04, 0.06 (×4), 0.08 (×4), 0.10 (×3), 0.12, 0.30, 0.45 (×2) | Admin/SM only ship `--color-black-alpha-15` and `-40`; other rungs unused-by-design. |
| `rgba(26, 31, 58, *)` | 0.04 | Navy ramp ships only 12 and 60; 0.04 too sparse to add. |
| `rgba(192, 57, 43, *)` | 0.08 (×3), 0.35, 0.6 | Error ramp ships 20/25/40 only. |
| `rgba(39, 174, 96, *)` | 0.08, 0.35 | Success ramp ships 25 only. |
| `rgba(41, 128, 185, *)` | 0.08, 0.35 | No info-alpha ramp exists in either app. |

### `ThemeStrip.module.css` — 21 raw `rgba(...)` remain

| Color family | Values w/o token rung | Reason |
| --- | --- | --- |
| `rgba(0, 0, 0, *)` | 0.04, 0.06 (×4), 0.10 (×4), 0.18, 0.25, 0.5 (×2) | Same as above — only `-15`/`-40` defined. |
| `rgba(200, 164, 90, *)` | 0.55 | Gold ramp tops at 0.45 then jumps to 0.70; 0.55 not present. |
| `rgba(255, 248, 240, 0)`, `rgba(20, 20, 20, 0.55)`, `rgba(20, 20, 20, 0.85)` | gradient stops | Cream-with-zero-alpha and dark-gray ink — not part of the brand palette. |
| `rgba(192, 57, 43, *)` | 0.08, 0.10, 0.6 | Error ramp gaps. |

Hex literals outside `var(--token, #fallback)` fallback context: 5 dark-semantic
literals (`#8B2A1F` ×3 in MarketingScene + ×2 in ThemeStrip; `#1F7C46`, `#1F5F8F`
×1 each in MarketingScene). No tokens in either app for these dark-error /
dark-success / dark-info tones — flagged as Follow-up #4 in Step 4.

Raw radius literals (`8px`, `10px`, `12px`, `16px`, `50%`, `999px`) are also
preserved — admin and SM disagree on `--radius-md` (8 vs 10) so any radius token
substitution would break byte-parity. Flagged as Follow-up #3.

---

## Step 9 — Build results (post-mirror)

- **Admin-panel:** `npm run build` → ✅ clean (`vite v8.0.3`, 2,525 modules, built in 948 ms; CSS bundle 151.90 kB).
- **store-manager-dashboard:** `npm run build` → ✅ clean (`vite v8.0.3`, 2,517 modules, built in 818 ms; main CSS bundle 129.12 kB).

Both still emit only the pre-existing `react-pdf.browser` chunk-size advisory.
No new warnings, no token-resolution errors, no CSS-module load errors.

---

## Step 9 — Cumulative summary

| Wave | Replacements (admin) | Files (admin + SM) | rgba remaining (both files combined) |
| --- | --- | --- | --- |
| Wave 1 (initial polish) | 30 | 4 | 66 |
| Wave 2 (alpha-token mirror) | 22 | 4 + admin tokens.css | 51 |
| **Total** | **52** | — | **51** (down 22.7 % of pre-Wave-2) |

### Files touched in Wave 2

- `frontend/Admin-panel/src/styles/tokens.css` (+33 alpha tokens)
- `frontend/Admin-panel/src/pages/MarketingScenePage.module.css` (re-tokenized)
- `frontend/Admin-panel/src/components/scene/ThemeStrip.module.css` (re-tokenized)
- `frontend/store-manager-dashboard/src/pages/MarketingScenePage.module.css` (re-mirrored)
- `frontend/store-manager-dashboard/src/components/scene/ThemeStrip.module.css` (re-mirrored)

Customer-guest untouched. No other admin or SM files modified.

### Tokens that still don't have admin equivalents

None of the tokens used in this pass — admin now mirrors SM's full alpha ramp
exactly. Remaining gaps in BOTH apps' design systems (out of scope here):

1. Black-alpha rungs `02/04/06/08/10/12/18/25/30/45/50` — most-used family but
   only `-15` and `-40` exist.
2. Navy-alpha rungs at `04` (and below 12 generally).
3. Error-alpha at `08/10/35/60`.
4. Success-alpha at `08/35`.
5. Info-alpha — entire family absent.
6. Gold-alpha at `55`.
7. Dark-semantic flat colors (`#8B2A1F`, `#1F7C46`, `#1F5F8F`).
8. `--radius-md` agreement between admin (8 px) and SM (10 px).

