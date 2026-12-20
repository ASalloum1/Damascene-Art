# 0044. A shipped online order ends delivered or refused at delivery

Accepted on 2026-12-19 for the [refused delivery specification](https://github.com/ASalloum1/Damascene-Art/issues/297), from the owner's [decision on #194](https://github.com/ASalloum1/Damascene-Art/issues/194#issuecomment-7714937792) and the [shipping and returns policy on #193](https://github.com/ASalloum1/Damascene-Art/issues/193#issuecomment-7487932981).

An online order shipped within Syria ends in one of two ways, and only from «تم الشحن». The online manager records «تم التسليم» or «رفض عند الاستلام»; the Admin can record «تم التسليم» only. Any other starting status, a second delivery and a second refusal are refused with a conflict, so a parcel never has two outcomes.

**International orders (owner decision, 2026-12-20).** For shipments outside Syria, staff can record delivery only. The customer contacts the team to arrange any refusal or return by agreement. Neither customers nor staff can record these in the system, so the 3-day window and refusal counter do not apply. This follows the domestic scope of [#297](https://github.com/ASalloum1/Damascene-Art/issues/297), the [refusal decision on #194](https://github.com/ASalloum1/Damascene-Art/issues/194#issuecomment-7714937792) and [#193, items 9–16](https://github.com/ASalloum1/Damascene-Art/issues/193#issuecomment-7487932981). An unlimited in-app return would still record a transaction that the team handles separately.

Use the country saved with the shipment. Checkout accepts free text, so Arabic and English names for Syria and the SY and SYR codes all count as domestic, also with ه for ة, vowel marks, tatweel, or a city after the name («سوريا - دمشق»). Any other non-blank value counts as outside Syria, including flags or punctuation alone. Preserve the existing domestic rules when the country is blank or missing, including older orders with no shipping record.

**Delivered.** The order becomes «تم التسليم». Its delivery date is the order's existing completion date, with who recorded it. The 3-day return window runs from that date to the end of the 3rd site day after it ([`ReturnWindow`](../backend/app/Support/ReturnWindow.php), [ADR 0040](0040-business-day.md)). An order delivered before the date was kept uses its last update for the window only; customers still see no date for it, as the stage-date migration of #253 promised. A return promised inside the window can still be kept after it.

**Refused delivery.** The customer refuses the whole parcel, for a defect or for no defect, with an optional note. The order becomes «مرفوض عند الاستلام»: a status of its own, final, and not a sale, a cancellation or a return. It leaves sales figures as a cancelled order does, and it is not a received order, so it allows no product review, store rating or return request. The online manager picks where the courier brings the parcel back: the online store or an active branch. A branch's manager is notified. No stock moves when the refusal is recorded.

**Receipt.** Only the chosen location receives the parcel. Its manager inspects each purchased unit, named by its order line and ordinal as in [ADR 0011](0011-online-return-receipt-and-damaged-custody.md): intact (+1 on that location's stock), damaged (damaged inventory there, in that manager's custody) or missing (a note, no stock). A product with no stock rows ([ADR 0043](0043-catalog-wide-categories-stock-location.md)) keeps its legacy amount when the online store receives it. When a branch receives it, its legacy amount first moves once into an online-store row, as the #321 migration moved legacy amounts into rows, so the shop keeps selling the same units and the branch gets its +1. The result applies once. The parcel goes back to the chosen location, not to its source, so no warehouse allowance returns.

**The counter.** A customer's no-defect refusals are counted for the Admin and the online manager on the order and the customer. A defect refusal is not counted. The Admin disables an account by hand with the existing button.

The data lives in its own tables. `order_refusals` holds one refusal per order (reason, note, destination, who refused and received, and when). `order_refusal_units` holds one inspection result per unit, and a damaged unit links to it from `damaged_inventory_units`. `carts` gains only who delivered the order and when it was refused.

## Considered options

- **«ملغي» once the parcel is back**, as [Amazon.in](https://www.amazon.in/gp/help/customer/display.html?nodeId=GCC7G9HKYQBZT5FX) does: our cancellation happens before shipping, so a refused parcel would blur the two.
- **«مرتجع»:** a returned order counts as a sale and allows reviews, and a return happens after the customer receives the order.
- **Refusal columns on `carts`:** a reason, note, destination and receipt on every order, empty for almost all of them, and no place for per-unit results. The parcels lists and the counter are simpler as queries on their own table.
- **A one-time migration that dates old deliveries from their last update:** it would show customers a guessed date.
- **Partial refusal:** deferred until after the defense (#194).
- **A branch's intact legacy unit back on the legacy amount:** it would sell online only and never reach the branch that holds it.
- **An automatic ban after repeated refusals:** deferred (#194); the Admin decides by hand.
