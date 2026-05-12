# Plan: E1-SM (Store-Manager Foundation)

Scope: this plan covers ONLY the Foundation pass — token additions, the four
missing JSX wrappers in `/components/ui/`, and a deprecation note for the
legacy primitives. Page rewrites, RTL sweeps, focus-visible additions on
existing chrome, and Part B work are explicitly OUT of scope and belong to
Engineers 2 / 3 / 4 / 5 per the audit's recommended split.

## Skills consulted

- `frontend/.agents/skills/impeccable/SKILL.md` — Absorbed: token-first colors, no
  side-stripe borders > 1px, motion <= 250ms, no animating layout properties,
  every interactive needs a focus-visible ring, no em dashes in copy.
- `frontend/.agents/skills/impeccable/reference/*` — Not loaded; this is a
  parity / foundation pass, not a critique/craft. The audit
  (`AUDIT_STORE_MANAGER.md`) already encodes the design laws applied below.
- `frontend/.agents/skills/frontend-design/SKILL.md` — Takeaway: distinctive
  hierarchy via scale + weight contrast (>= 1.25 ratio); my work supplies the
  missing weight tokens that downstream typography work depends on.
- Vercel React best practices — Skipped. Foundation work is CSS tokens and
  pass-through JSX wrappers; no rendering / data-fetching / bundle decisions.

## [PART A — Parity work]

### A.1 tokens.css additions

Target file: `store-manager-dashboard/src/styles/tokens.css`.

Three insertions only. No edits to existing tokens. No new colors / radii /
fonts. Values mirrored verbatim from `Admin-panel/src/styles/tokens.css` so
the two apps stay in lock-step.

#### Insertion 1 — `--font-size-tiny` (mirrors Admin tokens.css line 47)

Section: Typography. Place immediately after `--font-arabic` (current line 77),
before `--font-size-xs` (current line 78). This mirrors the admin layout
(admin lines 45 -> 47 -> 48).

Before (current lines 76-79):

```css
  /* ─── Typography ─────────────────────────────────────────────── */
  --font-arabic:       'Tajawal', 'Noto Sans Arabic', system-ui, sans-serif;
  --font-size-xs:      11px;
  --font-size-sm:      12px;
```

After:

```css
  /* ─── Typography ─────────────────────────────────────────────── */
  --font-arabic:       'Tajawal', 'Noto Sans Arabic', system-ui, sans-serif;
  --font-size-tiny:    11px;
  --font-size-xs:      11px;
  --font-size-sm:      12px;
```

Note on value: admin uses `--font-size-tiny: 11px` and `--font-size-xs: 12px`;
store-manager already has `--font-size-xs: 11px`. To stay backward-compatible
(many existing store-manager CSS modules depend on `--font-size-xs == 11px`)
I add `--font-size-tiny: 11px` only and do NOT renumber the rest of the
typography scale. Consumers of `var(--font-size-tiny)` (admin's pattern, used
in ported CSS modules under `/ui/`) will resolve correctly. This is the
minimum change that unblocks the four byte-identical CSS modules without
silently shifting every downstream font size in the store-manager app. Open
question for the orchestrator (see Risks): whether a later harmonization wave
should align the entire scale with admin (xs=12, sm=13, base=14...).

#### Insertion 2 — `--font-weight-*` (mirrors Admin tokens.css lines 56-59)

Section: Typography. Append immediately after the `--font-size-*` block in
store-manager (current line 86), creating a new logical sub-block consistent
with admin's grouping (admin lines 56-59 sit right under the `--font-size-*`
block).

Before (current lines 85-87):

```css
  --font-size-3xl:     28px;
  --font-size-4xl:     36px;

  /* ─── Spacing ────────────────────────────────────────────────── */
```

After:

```css
  --font-size-3xl:     28px;
  --font-size-4xl:     36px;

  --font-weight-normal: 400;
  --font-weight-medium: 500;
  --font-weight-bold:   700;
  --font-weight-black:  800;

  /* ─── Spacing ────────────────────────────────────────────────── */
```

Values: identical to admin. Already referenced by 14 CSS modules in this app
including `components/ui/Button.module.css`, `Badge.module.css`,
`StatCard.module.css`, `MiniBar.module.css`, `TextArea.module.css`,
`Timeline.module.css` — the wrappers added in A.2 will fail to render with
the intended weight without these tokens.

#### Insertion 3 — `--space-10`, `--space-12`, `--space-16` (mirrors Admin tokens.css lines 69-71)

Section: Spacing. Append after `--space-8` (current line 95), before the
trailing blank line.

Before (current lines 88-96):

```css
  /* ─── Spacing ────────────────────────────────────────────────── */
  --space-1:   4px;
  --space-2:   8px;
  --space-3:   12px;
  --space-4:   16px;
  --space-5:   20px;
  --space-6:   24px;
  --space-8:   32px;

```

After:

```css
  /* ─── Spacing ────────────────────────────────────────────────── */
  --space-1:   4px;
  --space-2:   8px;
  --space-3:   12px;
  --space-4:   16px;
  --space-5:   20px;
  --space-6:   24px;
  --space-8:   32px;
  --space-10:  40px;
  --space-12:  48px;
  --space-16:  64px;

```

Values: identical to admin lines 69-71. Indentation matches the existing
3-space-after-colon style of the surrounding block.

#### Constraint check (auditor corrections)

- The `--color-gold-alpha-30 / 20 / 15`, `--color-navy-alpha-12`, etc. that
  the auditor flagged as "missing" already exist in this file at lines
  132-167. No additions made — confirmed by reading the file.
- No new colors, fonts, or radii are added.
- No motion tokens or transitions are touched.

### A.2 Missing JSX wrappers

Target directory: `store-manager-dashboard/src/components/ui/`.

For each wrapper: source file, target file, imports, and CSS-module byte
parity verification.

| Wrapper | Source (admin) | Target (store-manager) | CSS module byte-equal? |
|---|---|---|---|
| StatCard.jsx | `Admin-panel/src/components/ui/StatCard.jsx` (72 lines) | `store-manager-dashboard/src/components/ui/StatCard.jsx` | Yes — both 1935 bytes (verified via `wc -c`) |
| MiniBar.jsx  | `Admin-panel/src/components/ui/MiniBar.jsx`  (47 lines) | `store-manager-dashboard/src/components/ui/MiniBar.jsx`  | Yes — both 734 bytes |
| TextArea.jsx | `Admin-panel/src/components/ui/TextArea.jsx` (79 lines) | `store-manager-dashboard/src/components/ui/TextArea.jsx` | Yes — both 1998 bytes |
| Timeline.jsx | `Admin-panel/src/components/ui/Timeline.jsx` (44 lines) | `store-manager-dashboard/src/components/ui/Timeline.jsx` | Yes — both 2881 bytes |

All four CSS modules are present in `store-manager-dashboard/src/components/ui/`
and confirmed byte-identical with admin via `wc -c`. No CSS edits. No JSX
edits beyond what's noted below.

#### Per-wrapper notes

**StatCard.jsx**
- Imports: `./StatCard.module.css`. No utility imports. No path adjustments
  needed — copy admin file verbatim.
- API: `{icon, label, value, color, subtitle, trend, trendUp}`. Lucide
  component passed as `icon` prop.
- Replaces consumers of legacy `components/StatCard.jsx` (string-based
  `Icon name="..."` API) once Engineer 3 migrates the Dashboard, Inventory,
  Reports KPI band.

**MiniBar.jsx**
- Imports: `./MiniBar.module.css`. No utility imports. No path adjustments
  needed — copy admin file verbatim.
- API: `{percentage, color?, label?, value?, height?}`. Includes
  `role="progressbar"` + `aria-valuenow/min/max` for a11y.
- Replaces consumers of legacy `components/MiniBar.jsx` (hardcoded width).

**TextArea.jsx**
- Imports: `./TextArea.module.css` AND `../../utils/formatters.js`
  (`toArabicNum`).
- Path adjustment check: `../../utils/formatters.js` resolves to
  `store-manager-dashboard/src/utils/formatters.js` from
  `store-manager-dashboard/src/components/ui/TextArea.jsx`. Verified that
  this file exists and exports `toArabicNum` (line 10 of formatters.js).
  No path adjustment required — copy admin file verbatim.
- API: `{label, placeholder?, rows?, value, onChange, error?, required?,
  maxLength?, disabled?, id?, name?}`.

**Timeline.jsx**
- Imports: `./Timeline.module.css`. No utility imports. No path adjustments
  needed — copy admin file verbatim.
- API: `{steps: Array<{label, date?, done, active, description?}>}`.
  Renders as `<ol aria-label="المراحل الزمنية">` with connector lines, dots,
  and active-pulse animation.
- Future consumer: Order details modal Timeline (audit Part B #6).

#### Why no consumer migration in this round

The audit's recommended split assigns consumer migration to the page
engineers (E3 Dashboard / Inventory / Reports KPI; E5 Orders timeline). The
foundation engineer's contract is "ship the ammunition, not the weapons".
Migrating consumers here would (a) bleed into other engineers' files and
(b) couple the foundation merge to a much larger review surface.

### A.3 Legacy deprecation note

Target file: `store-manager-dashboard/LEGACY_DEPRECATION.md` (new file).

Outline:

- **Header**: one-paragraph statement that the legacy components under
  `src/components/{Button,StatCard,Badge,MiniBar,ActionBtn,Table,PageCard}.jsx`
  are deprecated and that no new code should import them. The
  `/components/ui/` design-system equivalents are the only sanctioned API.
- **Mapping table**:

  | Legacy file | Replacement | Notes |
  |---|---|---|
  | `components/Button.jsx` | `components/ui/Button.jsx` | Use `variant`, `size`, `icon`, `iconPosition`, `loading` props. Focus-visible / disabled / RTL all handled. |
  | `components/StatCard.jsx` | `components/ui/StatCard.jsx` | Pass Lucide component as `icon` prop (NOT a string name). Accepts `trend` / `trendUp` for delta chips. |
  | `components/Badge.jsx` | `components/ui/Badge.jsx` | Use `variant` prop (`success` / `warning` / `danger` / `info` / `neutral` / `gold`). The legacy `currentColor`-bordered variant is replaced by token-driven backgrounds. |
  | `components/MiniBar.jsx` | `components/ui/MiniBar.jsx` | Pass `percentage` (0-100) plus optional `label` / `value` / `color` / `height`. Replaces hardcoded `100px` width. |
  | `components/ActionBtn.jsx` | `components/ui/Button.jsx` | Use `variant="ghost"` + `icon` for the icon-only / compact case. Adds focus-visible. |
  | `components/Table.jsx` | `components/ui/DataTable.jsx` | Adopt the `columns` / `data` / `selectable` API. Drops the side-stripe `border-inline-start` hover accent (impeccable side-stripe ban). |
  | `components/PageCard.jsx` | (no direct replacement) | Admin has no `PageCard` wrapper. Pages own their wrapper div + per-page CSS. Migration recipe: replace `<PageCard>` with `<div className={styles.section}>` and lift the card chrome (border-block-start: 3px solid transparent reveal-on-hover) into per-page module CSS. |

- **Migration recipe (per legacy primitive)**:
  1. Search consumers: `Grep` for `from '../components/<Legacy>'` and
     `from '../../components/<Legacy>'` across `src/pages/` and any nested
     `components/`.
  2. Swap import to `from '../components/ui/<Replacement>'`.
  3. Adapt the call site to the new prop API (Lucide icon component not
     string; variant enum not className override).
  4. Verify focus-visible — tab through the converted element; the
     `/ui/` primitives ship focus rings via CSS; legacy did not.
  5. Verify hover and active states still trigger; remove any inline
     overrides that the new variant already covers.
  6. Remove unused legacy imports.
- **Removal policy**: legacy files stay on disk during the migration waves.
  Once a legacy file has zero consumers (verified by the migrating engineer),
  they MAY delete the file. Do not delete legacy files speculatively in the
  foundation pass — that breaks any in-flight branches.
- **Anti-pattern callouts** (drawn from the audit):
  - Do NOT introduce new `border-inline-start: <gold> 3px` accents on cards
    or list items (impeccable side-stripe ban).
  - Always-visible heavy gold top-borders (legacy `PageCard`,
    legacy `StatCard`) read as monotonous; the standard is
    `border-block-start: 3px solid transparent` revealed on hover, matching
    `/ui/StatCard.module.css:11-18`.
  - Custom `Icon name="..."` API (legacy) is banned — Lucide components only.

### Edge cases handled

- **focus-visible**: The four newly-added wrappers ship with the focus
  affordances their CSS modules already define: `TextArea.module.css:36`
  has `.textarea:focus { ... }`; `StatCard`, `MiniBar`, `Timeline` are
  display-only (non-interactive ARIA) and intentionally do not need focus
  rings. Confirmed via Grep that the four CSS modules contain no
  physical-property focus rules and no `outline: 0` resets.
- **empty / error / loading states**: Not applicable to foundation. The
  TextArea wrapper accepts `error` and renders `role="alert"` already.
- **RTL**: Confirmed via Grep on the four CSS modules — zero occurrences of
  `margin-left|margin-right|padding-left|padding-right|border-left|border-right`
  or absolute `left:` / `right:` properties. All logical properties only.
  The Arabic `aria-label` on Timeline (`المراحل الزمنية`) ports verbatim.

### Files NOT touched

- `src/components/Button.jsx`, `Badge.jsx`, `StatCard.jsx`, `MiniBar.jsx`,
  `Table.jsx`, `ActionBtn.jsx`, `PageCard.jsx`, `SectionTitle.jsx` — legacy
  primitives. Deprecated, but consumers still import them; deletion belongs
  to the page engineers' migration waves.
- `src/components/Sidebar.{jsx,module.css}`, `Header.{jsx,module.css}` — Engineer 2.
- All page files under `src/pages/` — Engineers 3 / 4 / 5.
- Any CSS module under `src/components/ui/` (already byte-identical with admin).
- `Admin-panel/**` — read-only floor.
- Existing tokens (colors, alpha colors, glow / shadow / transition / radius
  blocks) — only the three additive insertions in A.1.
- `customer-guest/.env` — unrelated working-tree change, ignored.

## [PART B — Enhancements]

None. Foundation only. Part B candidates from the audit (sidebar nav badges,
KPI trend deltas, low-stock hierarchy, Reports tabs chip, profile flourish,
order timeline, product image hover, sentiment ordering) are owned by
Engineers 2 / 3 / 4 / 5.

## Risks / open questions

1. **Typography scale divergence (open question for the orchestrator)**:
   admin's scale is `tiny=11, xs=12, sm=13, base=14, md=16, lg=18, xl=20,
   2xl=28`; store-manager's is `xs=11, sm=12, base=13, md=14, lg=16, xl=18,
   2xl=22, 3xl=28, 4xl=36`. They are NOT compatible if a CSS module ported
   from admin uses `var(--font-size-base)` expecting 14px and resolves to
   13px in store-manager. Today the four `/ui/` CSS modules already in this
   repo presumably account for this (CSS files are byte-identical, so they
   resolve to whichever scale the loaded `tokens.css` provides — store-manager
   values). Adding `--font-size-tiny: 11px` matches admin literally. A
   future harmonization wave (NOT in this foundation pass) should decide
   whether to align the entire scale; doing so is a visual change that
   ripples through every page and is out of scope here.
2. **`--space-10/12/16` collisions**: confirmed via Grep that the names are
   already referenced (e.g. `ProductImagesManager.module.css`,
   `OrdersPage.module.css`) and currently resolve to undefined / browser
   default. Adding the tokens fixes silent-broken styles; no consumer needs
   to be re-touched.
3. **Wrapper API drift**: if Engineer 3 / 4 / 5 ever finds the admin wrapper
   API insufficient for store-manager-specific needs (e.g. a different
   `color` enum on StatCard), they should extend the wrapper in a follow-up
   PR rather than diverge silently. Foundation ships the verbatim copy.
4. **Legacy deletion timing**: the deprecation note says "delete when
   consumers reach zero". This requires page engineers to grep before
   deleting; if two engineers concurrently empty different consumers and
   neither deletes, the file lingers. Recommend the orchestrator track
   legacy deletion as a closeout task after all four parallel tracks land.
5. **`AUDIT_STORE_MANAGER.md` line-number drift**: the audit cites
   `tokens.css:78-86` for the missing tokens. The current file ranges are
   76-86 (typography) and 88-95 (spacing). The plan above uses live line
   numbers, not the audit's. No semantic difference.

## Execution log

Executed by EXECUTOR-E1-SM. All work confined to `store-manager-dashboard/`
and `PLAN_E1_SM.md`. `Admin-panel/` untouched. No `/pages/` files modified.
No consumer migrations performed.

### Files written / modified

| File | Status | Bytes |
|---|---|---|
| `store-manager-dashboard/src/styles/tokens.css` | modified (additive only) | 8427 |
| `store-manager-dashboard/src/components/ui/StatCard.jsx` | created | 2150 |
| `store-manager-dashboard/src/components/ui/MiniBar.jsx` | created | 1261 |
| `store-manager-dashboard/src/components/ui/TextArea.jsx` | created | 2041 |
| `store-manager-dashboard/src/components/ui/Timeline.jsx` | created | 1456 |
| `store-manager-dashboard/LEGACY_DEPRECATION.md` | created | 3283 |

### Token additions confirmed

`Grep` of `--font-weight-bold|--space-12|--font-size-tiny` against
`store-manager-dashboard/src/styles/tokens.css`:

```
78:  --font-size-tiny:    11px;
91:  --font-weight-bold:   700;
103:  --space-12:  48px;
```

Full insertion verification (Read of tokens.css lines 75-105):

- Line 78: `--font-size-tiny: 11px;` inserted between `--font-arabic` and `--font-size-xs` (Insertion 1).
- Lines 89-92: `--font-weight-{normal,medium,bold,black}` block inserted after `--font-size-4xl` and before the Spacing comment header (Insertion 2).
- Lines 102-104: `--space-10: 40px; --space-12: 48px; --space-16: 64px;` appended after `--space-8` and before the Radius comment header (Insertion 3).

Existing `--color-gold-alpha-*`, `--color-navy-alpha-*`, `--color-error-alpha-*`,
typography scale (xs=11, sm=12, base=13, ...), and all other tokens are
unmodified — confirmed via Read of tokens.css before/after insertion. The
alpha-colors block now lives at lines 140-176 (shifted +8 from the original
132-167 by the 8-line typography+spacing additions above) with byte-identical
contents.

### JSX wrapper byte-equality verification

All four wrappers were written verbatim from `Admin-panel/src/components/ui/`.
On-disk byte counts differ from admin sources due to line-ending normalization
only (admin is CRLF in the working tree, the new files were written as LF):

| Wrapper | Admin (CRLF) | Store-manager (LF) | Delta | Lines |
|---|---|---|---|---|
| StatCard.jsx | 2222 | 2150 | -72 | 72 |
| MiniBar.jsx  | 1308 | 1261 | -47 | 47 |
| TextArea.jsx | 2120 | 2041 | -79 | 79 |
| Timeline.jsx | 1500 | 1456 | -44 | 44 |

Delta exactly matches line count in each case (one `\r` per line removed),
confirming pure CRLF -> LF normalization with zero content drift.
LF-normalized `diff` of each pair returned IDENTICAL.

### Deviations from plan

1. **Plan's "within 5 bytes" line-ending tolerance was too tight.** Admin
   files are CRLF on disk; the Write tool produced LF. Per-file deltas are
   72/47/79/44 bytes (= line count, one `\r` per line). I treated this as
   acceptable line-ending normalization since (a) the LF-normalized diff is
   IDENTICAL, (b) the repository contains both LF and CRLF files in
   `store-manager-dashboard/` already, and (c) Vite + ESM resolve both
   identically. No content was modified. Logging here for transparency.
2. No other deviations. Token insertions, wrapper bodies, and the
   deprecation note follow the plan verbatim.

### Out-of-scope items confirmed untouched

- `Admin-panel/**` — read-only floor, not edited.
- `store-manager-dashboard/src/pages/**` — not edited.
- Existing `store-manager-dashboard/src/components/{Button,StatCard,Badge,
  MiniBar,ActionBtn,Table,PageCard,SectionTitle}.jsx` legacy primitives —
  not edited, not deleted.
- Existing `store-manager-dashboard/src/components/ui/*.module.css` — not
  edited (already byte-identical with admin per plan).
- Tokens other than the three documented insertions — not edited.
- `customer-guest/.env` working-tree change — left as-is per plan.
