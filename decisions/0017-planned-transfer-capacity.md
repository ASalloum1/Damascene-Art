# 0017. Separate transfer planning capacity from available stock

- **Status:** Accepted
- **Date:** 2026-12-03
- **Scope:** Ticket [#130](https://github.com/ASalloum1/Damascene-Art/issues/130), alongside the shipment reservation policy in [0010](0010-outgoing-transfer-stock-reservations.md)

## Context

Administrators can plan outgoing transfers while reviewing a restock request. These transfers begin in `awaiting_sender`; the sender has not confirmed shipment, so the planned units still belong to the sender and sales may consume them. At the same time, a second transfer plan should not count the same unshipped quantity again.

## Decision

- Available stock remains `max(0, physical quantity - reserved quantity)`. Only a confirmed shipment creates a reservation that blocks sales.
- Transfer planning capacity is `max(0, available stock - quantities on outgoing transfers in `awaiting_sender`)`. Use this narrower amount when comparing and planning another transfer from the same location and product.
- Planning a transfer does not reduce sellable availability. Sales may consume the unshipped stock. When the sender confirms shipment, recheck current available stock under the existing balance lock and reserve the transfer only if the quantity remains available.
- Once shipped, transfers in transit or shortage follow-up are represented by `reserved_quantity`. Do not subtract them again from transfer planning capacity.

## Rationale

This keeps planning capacity useful for avoiding duplicate plans while preserving the existing custody rule: stock remains sellable at the sender until shipment. The shipment-time conditional update is the point that resolves concurrent sales and transfers against the current balance.

## Alternatives considered

- **Reserve stock when a transfer is planned:** rejected because it would block sales before the sender confirms shipment and would change the custody policy in [0010](0010-outgoing-transfer-stock-reservations.md).
- **Ignore unshipped plans when comparing stock:** rejected because separate plans could promise the same available units.
- **Subtract every open transfer from available stock:** rejected because shipped transfers are already counted in `reserved_quantity`, so subtracting them again would double-count the hold.

## Consequences

Inventory comparisons may show less transfer planning capacity than available stock. A planned quantity can become unshippable if sales consume the stock before dispatch; the sender must replan against current availability. Sales and customer-facing availability continue to use physical stock minus shipment reservations.
