# MODAL-PORTER — Execution Log

Run date: 2026-05-09
Scope: customer-guest (Admin-panel and store-manager-dashboard untouched)

## 1. Atoms ported (verbatim + token reconciliation)

| File | Bytes |
| ---- | -----:|
| `customer-guest/src/components/Modal.jsx` | 3427 |
| `customer-guest/src/components/Modal.module.css` | 2321 |
| `customer-guest/src/components/ConfirmModal.jsx` | 1648 |
| `customer-guest/src/components/ConfirmModal.module.css` | 742 |
| `customer-guest/src/components/Toast.jsx` | 3720 |
| `customer-guest/src/components/Toast.module.css` | 2424 |

Pre-flight verified: none of these files existed before this run.

JSX ports are byte-equivalent to admin source (same imports — admin already used relative `./Modal.jsx` / `./Button.jsx`, which matches customer-guest's flat `/components/` layout).

## 2. Token renames applied (CSS only — "no new tokens")

Customer-guest uses semantic color names (`success/warning/error/info`) where admin uses hue names (`green/orange/red/blue`). Customer-guest also lacks several admin-only utility tokens; those were mapped to the closest existing customer-guest token rather than added.

### Modal.module.css
- `var(--overlay-bg)` -> `var(--color-navy-alpha-60)` (admin: `rgba(26,31,58,0.45)`; customer alpha-60 = `rgba(26,31,58,0.4)`)
- `var(--shadow-elevated)` -> `var(--shadow-xl)`
- `var(--gradient-gold)` -> inline `linear-gradient(135deg, var(--color-gold) 0%, var(--color-gold-light) 40%, var(--color-gold) 60%, var(--color-gold-dark) 100%)` (literal copy of the admin gradient definition using customer gold tokens)
- `var(--color-text-secondary)` -> `var(--color-stone-mid)` (closeBtn idle)
- `var(--color-text-primary)` -> `var(--color-navy)` (closeBtn hover, matches customer-guest body text convention)

### ConfirmModal.module.css
- `var(--color-red-bg)` -> `var(--color-error-bg)`
- `var(--color-red)` -> `var(--color-error)`
- `var(--color-orange-bg)` -> `var(--color-warning-bg)`
- `var(--color-orange)` -> `var(--color-warning)`
- `var(--color-text-secondary)` -> `var(--color-stone-mid)`
- Hardcoded `rgba(192, 57, 43, 0.08/0.12)` glow values left intact — they match `--color-error` (`#C0392B`) which is identical between admin and customer-guest.

### Toast.module.css
- `var(--shadow-dropdown)` -> `var(--shadow-md)` (used in `.toast` and all four `.type-*` variants, 5 occurrences)
- `var(--color-green)` / `--color-green-bg` -> `--color-success` / `--color-success-bg`
- `var(--color-red)` / `--color-red-bg` -> `--color-error` / `--color-error-bg`
- `var(--color-orange)` / `--color-orange-bg` -> `--color-warning` / `--color-warning-bg`
- `var(--color-blue)` / `--color-blue-bg` -> `--color-info` / `--color-info-bg`
- `var(--color-text-primary)` -> `var(--color-navy)` (toastMessage)
- `var(--color-text-secondary)` -> `var(--color-stone-mid)` (dismissBtn idle)

`--font-weight-bold` reference in `.title` already exists in customer-guest tokens.css (lines 83-86), so no rename was needed.

## 3. Files modified for adoption

### `customer-guest/src/main.jsx` (lines 1-15, was 1-9)
- Added `import { ToastProvider } from './components/Toast.jsx';`
- Wrapped `<App />` in `<ToastProvider>` inside `<StrictMode>`. Mirrors `Admin-panel/src/main.jsx`.

### `customer-guest/src/pages/CartPage.jsx`
- Line 10: added `import ConfirmModal from '../components/ConfirmModal.jsx';`
- Lines 23-24: added `pendingDeleteId` and `isDeletingItem` state
- Lines 208-262: split `handleDeleteItem` into `requestDeleteItem` / `cancelDeleteItem` / `confirmDeleteItem` (the existing remove-item fetch path is preserved verbatim inside `confirmDeleteItem`)
- Line ~404: delete button `onClick` now calls `requestDeleteItem(item.id)`
- Lines 433-442: rendered `<ConfirmModal>` ("إزالة هذه القطعة من السلة؟", confirmLabel "إزالة")

### `customer-guest/src/pages/AddressesPage.jsx`
- Line 9: added `import ConfirmModal from '../components/ConfirmModal.jsx';`
- Line 23: added `pendingDeleteId` state alongside existing `deletingId`
- Lines 106-138: split `handleDelete` into `requestDelete` / `cancelDelete` / `confirmDelete` (existing `POST /api/customers/addresses/delete` path preserved verbatim inside `confirmDelete`)
- Line ~187: delete button `onClick` now calls `requestDelete(address.id)`
- Lines 264-273: rendered `<ConfirmModal>` ("حذف هذا العنوان؟", confirmLabel "حذف")

### `customer-guest/src/pages/MyReviewsPage.jsx`
- Line 7: added `import ConfirmModal from '../components/ConfirmModal.jsx';`
- Line 32: added `pendingDeleteId` state
- Lines 137-143: delete button now opens modal via `setPendingDeleteId(review.id)` (replaces the empty TODO body in the onClick)
- Lines 154-165: rendered `<ConfirmModal>` ("حذف هذا التقييم؟", confirmLabel "حذف"). The confirm handler still carries the `// TODO: wire delete-review endpoint once available.` comment because the backend endpoint is not yet implemented — the modal flow itself is fully wired.

## 4. Optional Toast adoption (Step 4)

Skipped — none of the existing inline-message paths (CartPage's `quantityError` banner, AddressesPage's `formError`, etc.) is a clean 1-2 line swap. They use page-local `data-variant` styled banners and would require removing CSS plus removing the inline `<div>` rendering. Logged as a follow-up: replace `quantityError` / `couponMessage` / `formError` inline banners with `useToast().showToast({ ... })` once a separate sweep is scheduled.

## 5. Build result

`npm run build` (vite v8.0.3, customer-guest):

```
1876 modules transformed.
dist/index.html                 0.90 kB | gzip:   0.53 kB
dist/assets/index-CDB8c96S.css  129.07 kB | gzip:  19.77 kB
dist/assets/index-k1mOwaRF.js   391.07 kB | gzip: 118.63 kB
built in 429ms
```

Clean. No warnings.

## 6. Verification greps

| Check | Result |
| ----- | ------ |
| `<ConfirmModal` in `customer-guest/src/pages` | 3 hits (CartPage:433, AddressesPage:264, MyReviewsPage:154) |
| `ToastProvider` in `customer-guest/src` | wired in `main.jsx` (import + JSX wrap) |
| `useToast()` exported | present in `Toast.jsx:10` |
| native `confirm(` in `customer-guest/src/pages` | 0 (was already 0) |
| Admin source modified | NO — read-only |
| `store-manager-dashboard/` modified | NO |
