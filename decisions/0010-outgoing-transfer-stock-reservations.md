# 0010. Keep outgoing transfer quantities reserved until receipt

- **Status:** Accepted
- **Date:** 2026-11-14
- **Scope:** Ticket [#71](https://github.com/ASalloum1/Damascene-Art/issues/71), building on the receipt and custody policy in [0005](0005-location-stock-and-transfers.md)

## Context

A sender's shipment confirmation must prevent sales and other transfers from consuming the same goods. The sender still physically holds those goods until the recipient records the actual count. A partial receipt must move only the counted units and leave the remainder available for verification, so physical stock and sellable stock cannot share one number.

## Decision

- Add `reserved_quantity` to each product/location balance. `quantity` remains the physical count; available stock is `max(0, quantity - reserved_quantity)`. Existing balances migrate with a zero hold.
- A transfer in `awaiting_sender` is planned, not reserved. It may reduce capacity for planning another transfer, but it remains sellable until shipment is confirmed; see [0017](0017-planned-transfer-capacity.md).
- On shipment confirmation, lock the source balance and conditionally add the transfer quantity to `reserved_quantity` only when `quantity - reserved_quantity` covers it. Record the action in the transfer event history in the same transaction.
- On receipt, lock both location balances in product/location order, then decrement the sender's physical and reserved quantities by the actual received count and increment the destination's physical quantity in one transaction.
- On admin approval of stock found at the sender, release the corresponding hold without changing physical stock. For stock recorded as lost, decrement physical and reserved quantities together and retain the admin's reason in the event history.
- Customer checkout, online source availability, and POS search and confirmation use available quantity. The final checkout and POS updates use conditional arithmetic under their existing stock locks, so a concurrent reservation cannot be sold.
- Transfer events carry an idempotency key for shipment, receipt, report, and resolution actions. Replaying the same transfer action does not apply the stock movement twice.

## Rationale

Keeping physical count separate from outgoing holds matches custody: goods remain at the source while moving or awaiting verification. A shared held count makes availability efficient across customer checkout, POS, and transfer creation without scanning all open transfers on each read. Conditional updates protect the final deduction even if another channel changes stock after planning.

## Alternatives considered

- **Deduct physical stock on shipment:** rejected because shipment does not complete custody transfer; a short count would require reconstructing source stock and reconciling the difference.
- **Calculate reservations by summing open transfer records for every sale:** rejected because each availability read would aggregate transfer history and the result would still need careful locking across those records and balances.
- **Keep one stock quantity and infer whether it is reserved from transfer status:** rejected because sale channels need a direct, consistent availability value and partial receipt must preserve a held remainder.

## Consequences

Every writer that sells or moves location stock must preserve `reserved_quantity` and condition its physical decrement on available stock. New transfer actions must update the balance and event history in the same transaction. The migration leaves all existing physical balances intact and initializes their reserved quantities to zero.
