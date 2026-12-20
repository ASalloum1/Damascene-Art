# 0049. Give every staff popup one look

- **Status:** Accepted by the owner on 2026-12-20, while reviewing the [refused delivery specification](https://github.com/ASalloum1/Damascene-Art/issues/297).
- **Scope:** Every popup in the Admin panel and the physical and online manager dashboards. The photo lightbox, navigation drawer, menus, popovers and toasts are not popups here. The customer storefront is out of scope.

## Context

The staff apps build popups in three ways: the shared `Modal` and `ConfirmModal`, the native dialog of the online orders desk, and a few custom popups such as treasury and categories. Most ignored the staff dark theme, and their buttons blended into the body.

## Decision

- **Light:** a full-width navy title bar under the gold line, a white or soft white body, and the buttons in a full-width cream band below it.
- **Dark:** the title bar and the buttons band share one color, and the body is lighter than both. Red buttons keep a light label.
- **Theme:** a popup follows the staff theme unless its caller names one.
- **Close button:** one shared control (`StaffDialogClose.jsx`) whose X turns on hover, except with reduced motion.
- **Themed popups** (approved restock, approved QR and phone pairing) keep their own title bar, and their dark buttons band matches it.
- **Treasury withdrawal:** its confirm button and summary line sit in the band too. This replaces that detail of the [approved treasury design](https://github.com/ASalloum1/Damascene-Art/issues/165).

The rules live once, in `frontend/shared/staffDialogHeader.css` and, for the orders desk, `frontend/shared/staff-orders/desk.css`. A new popup marks its title row `data-staff-dialog-header` and its buttons row `data-staff-dialog-footer` instead of styling them.

## Alternatives rejected

- **A dark title bar in the body's color:** the owner preferred the darker bar of the refusal popup.
- **Styling each popup where it is used:** the copies had already drifted apart.
