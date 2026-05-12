# POLISH — Icon-Tile + Grow-on-Hover-Underline Page Header Pattern

Pattern propagated to remaining dashboard pages in `store-manager-dashboard` and
`Admin-panel`. The pattern is:

```jsx
<header className={styles.pageHeader}>
  <div className={styles.headerIcon}>
    <Icon size={32} strokeWidth={2} />
  </div>
  <h1 className={styles.pageTitle}>...</h1>
</header>
```

CSS:
- `.pageHeader { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; }`
- `.headerIcon { 60x60, gold-bg tile, lifts on `.pageHeader:hover` }`
- `.pageTitle::after { transition: width var(--transition-base); }`
- `.pageHeader:hover .pageTitle::after { width: 155px; }`

---

## Per-page results

### Store-Manager Dashboard

| Page | Status | Icon | Files modified |
|---|---|---|---|
| `DashboardPage.jsx` | applied | `LayoutDashboard` | `pages/DashboardPage.jsx` (L1 import, L65–70 JSX); `pages/Dashboard.module.css` (L9–58 CSS rules added) |
| `ProductsPage.jsx` | applied | `Package` | `pages/ProductsPage.jsx` (L405–415 wrapped in `<header>`, added headerIcon + headerTitleBlock; L441 closing tag swapped to `</header>`); `pages/ProductsPage.module.css` (L31–53 added `.headerTitleBlock`, `.headerIcon`, `.pageHeader:hover .headerIcon` rules) |
| `OrdersPage.jsx` | applied | `ShoppingCart` | `pages/OrdersPage.jsx` (L9 import added, L191–199 swapped `<div>` to `<header>` with icon tile + title block); `pages/OrdersPage.module.css` (L7–37 reshaped `.pageHeader` to row+gap, added `.headerIcon`, `.headerTitleBlock`, `.pageHeader:hover .headerIcon`) |
| `ReportsPage.jsx` | applied | `BarChart3` | `pages/ReportsPage.jsx` (L29 import added, L460–462 added headerIcon inside `.titleRow`); `pages/ReportsPage.module.css` (L38–55 added `.headerIcon` + `.topBar:hover .headerIcon` because the parent here is `.topBar`, not `.pageHeader`) |
| `ProfilePage.jsx` | skipped | n/a | Custom AdminProfile-style header — out of scope per spec. |

### Admin Panel

| Page | Status | Icon | Files modified |
|---|---|---|---|
| `Dashboard.jsx` | applied | `LayoutDashboard` | `pages/admin/Dashboard.jsx` (L9 import added, L84–89 inserted `<header>` block with icon + title before stats row); `pages/admin/Dashboard.module.css` (L7–55 added `.pageHeader`, `.headerIcon`, `.pageTitle`, `.pageTitle::after`, hover rules — page previously had no header section at all) |
| `Analytics.jsx` | applied | `TrendingUp` | `pages/admin/Analytics.jsx` (L287–296 wrapped existing title `<div>` in a `.headerTitleBlock` flex row containing the icon-tile + the original title/subtitle column; topBar layout stays intact, controls remain on the right and wrap as before); `pages/admin/Analytics.module.css` (L34–56 added `.headerTitleBlock`, `.headerIcon`, `.topBar:hover .headerIcon` — using `.topBar` since it is the parent that already owns the hover rule) |
| `AdminProfile.jsx` | skipped | n/a | Custom header (per spec). |
| `MarketingScenePage.jsx` | skipped | n/a | Promotional surface owned by another agent (per spec). |
| `FinancialManagement.jsx` | applied | `DollarSign` | `pages/admin/FinancialManagement.jsx` (L433–442 swapped bare `<div>` to `<header className={styles.pageHeader}>` with icon-tile + headerTitleBlock); `pages/admin/FinancialManagement.module.css` (L7–35 added `.pageHeader`, `.headerIcon`, `.headerTitleBlock`, `.pageHeader:hover .headerIcon`; migrated `.pageTitle:hover::after` rule to `.pageHeader:hover .pageTitle::after`) |

---

## Verification

- Grep `<header className={styles.pageHeader}>` — present on all applied pages ✅
- Grep `.headerIcon` — present in all applied module.css files ✅
- Grep `.pageHeader:hover .pageTitle::after` (or `.topBar:hover .pageTitle::after` for Reports/Analytics) — present in all applied module.css files ✅
- `npm run build` from `store-manager-dashboard` — clean ✅
- `npm run build` from `Admin-panel` — clean ✅

## Deviations

- **SM ReportsPage** and **Admin Analytics** are wrapped by `.topBar` (a top-bar
  container that already owned the hover-grow rule), not `.pageHeader`. The icon
  tile was placed inside the existing title row and the icon's hover-lift rule
  was hooked on `.topBar:hover .headerIcon` (not `.pageHeader:hover .headerIcon`)
  to match the existing scope.
- **SM ProductsPage** kept its existing `.pageHeader` (which is a card-like
  container with backdrop-blur) and gained a new `.headerTitleBlock` to group
  the icon-tile + title/subtitle. No semantic change beyond the title block.
- **Admin FinancialManagement** previously had a `.pageTitle:hover::after` rule
  scoped to the title itself (not the surrounding header). That was migrated to
  `.pageHeader:hover .pageTitle::after` so the underline grows when the user
  hovers anywhere on the new `<header>`.
- **SM OrdersPage** `.pageHeader` was previously `flex-direction: column` (title
  stacked over subtitle). Restructured to a row that places the icon-tile next
  to a `.headerTitleBlock` column. Visual hierarchy preserved.
