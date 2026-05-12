# Legacy Component Deprecation Notice

The legacy primitives under `src/components/{Button,StatCard,Badge,MiniBar,ActionBtn,Table,PageCard}.jsx` are deprecated. No new code should import them. The `/components/ui/` design-system equivalents are the only sanctioned API for store-manager going forward; they ship token-driven styling, focus-visible rings, RTL-correct logical properties, and ARIA affordances that the legacy versions lack.

## Mapping table

| Legacy file | Replacement | Notes |
|---|---|---|
| `components/Button.jsx` | `components/ui/Button.jsx` | Use `variant`, `size`, `icon`, `iconPosition`, `loading` props. Focus-visible / disabled / RTL all handled. |
| `components/StatCard.jsx` | `components/ui/StatCard.jsx` | Pass Lucide component as `icon` prop (NOT a string name). Accepts `trend` / `trendUp` for delta chips. |
| `components/Badge.jsx` | `components/ui/Badge.jsx` | Use `variant` prop (`success` / `warning` / `danger` / `info` / `neutral` / `gold`). The legacy `currentColor`-bordered variant is replaced by token-driven backgrounds. |
| `components/MiniBar.jsx` | `components/ui/MiniBar.jsx` | Pass `percentage` (0-100) plus optional `label` / `value` / `color` / `height`. Replaces hardcoded `100px` width. |
| `components/ActionBtn.jsx` | `components/ui/Button.jsx` | Use `variant="ghost"` + `icon` for the icon-only / compact case. Adds focus-visible. |
| `components/Table.jsx` | `components/ui/DataTable.jsx` | Adopt the `columns` / `data` / `selectable` API. Drops the side-stripe `border-inline-start` hover accent (impeccable side-stripe ban). |
| `components/PageCard.jsx` | (no direct replacement) | Admin has no `PageCard` wrapper. Pages own their wrapper div + per-page CSS. Migration recipe: replace `<PageCard>` with `<div className={styles.section}>` and lift the card chrome (border-block-start: 3px solid transparent reveal-on-hover) into per-page module CSS. |

## Migration recipe (per legacy primitive)

1. Search consumers: `Grep` for `from '../components/<Legacy>'` and `from '../../components/<Legacy>'` across `src/pages/` and any nested `components/`.
2. Swap import to `from '../components/ui/<Replacement>'`.
3. Adapt the call site to the new prop API (Lucide icon component not string; variant enum not className override).
4. Verify focus-visible — tab through the converted element; the `/ui/` primitives ship focus rings via CSS; legacy did not.
5. Verify hover and active states still trigger; remove any inline overrides that the new variant already covers.
6. Remove unused legacy imports.

## Removal policy

Legacy files stay on disk during the migration waves. Once a legacy file has zero consumers (verified by the migrating engineer), they MAY delete the file. Do not delete legacy files speculatively in the foundation pass — that breaks any in-flight branches.

## Anti-pattern callouts

- Do NOT introduce new `border-inline-start: <gold> 3px` accents on cards or list items (impeccable side-stripe ban).
- Always-visible heavy gold top-borders (legacy `PageCard`, legacy `StatCard`) read as monotonous; the standard is `border-block-start: 3px solid transparent` revealed on hover, matching `/ui/StatCard.module.css:11-18`.
- Custom `Icon name="..."` API (legacy) is banned — Lucide components only.
