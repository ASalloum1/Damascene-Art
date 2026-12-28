# 0049. Give every staff popup one look

- **Status:** Accepted by the owner on 2026-12-20, while reviewing the [refused delivery specification](https://github.com/ASalloum1/Damascene-Art/issues/297). Since 2026-12-27 the title bar is light, without the navy and the gold line ([ADR 0065](0065-the-staff-panels-look-on-base-ui.md)).
- **Scope:** Every popup in the Admin panel and the physical and online manager dashboards. The photo lightbox, navigation drawer, menus, popovers, toasts and the confirm that opens over a product photo's card are not popups here. The customer storefront is out of scope.

## Context

The staff apps build popups in three ways: the shared `Modal` and `ConfirmModal`, the native dialog of the online orders desk, and a few custom popups such as treasury and categories. Most ignored the staff dark theme, and their buttons blended into the body.

## Decision

- **Light:** a full-width navy title bar under the gold line, a white or soft white body, and the buttons in a full-width cream band below it.
- **Dark:** the title bar and the buttons band share one color, and the body is lighter than both. Red buttons keep a light label.
- **Theme:** a popup follows the staff theme unless its caller names one.
- **Close button:** one shared control (`StaffDialogClose.jsx`) whose X turns on hover, except with reduced motion.
- **Themed popups** (approved restock, approved QR and phone pairing) keep their own title bar, and their dark buttons band matches it.
- **Treasury withdrawal:** its confirm button and summary line sit in the band too. This replaces that detail of the [approved treasury design](https://github.com/ASalloum1/Damascene-Art/issues/165).
- **Product photo deletion:** the confirm opens over the photo's own card instead of a popup. It is a group named for the photo («تأكيد حذف الصورة N»), its delete button has a trash icon, focus starts on Cancel, and Escape closes only the confirm. It is used in the Admin, online manager and branch manager galleries. In the product editor of the Admin and the online manager only a saved photo asks; a photo not saved yet, as in every role's add-product window, is removed at once. In a branch manager's edit proposal and in the request review window every photo asks, and a saved photo is only marked for removal on approval ([ADR 0023](0023-request-product-gallery-proposals.md)). Owner, 2026-12-21, [#344](https://github.com/ASalloum1/Damascene-Art/issues/344), from the [approved #282 prototype](https://github.com/ASalloum1/Damascene-Art/issues/282#issuecomment-7805503517).

The rules live once, in `frontend/shared/staffDialogHeader.css` and, for the orders desk, `frontend/shared/staff-orders/desk.css`. A new popup marks its title row `data-staff-dialog-header` and its buttons row `data-staff-dialog-footer` instead of styling them.

## Alternatives rejected

- **A dark title bar in the body's color:** the owner preferred the darker bar of the refusal popup.
- **Styling each popup where it is used:** the copies had already drifted apart.
- **A centred `ConfirmModal` for deleting a product photo:** chosen on 2026-12-17 and built first; the owner replaced it with the over-card confirm on 2026-12-21.
