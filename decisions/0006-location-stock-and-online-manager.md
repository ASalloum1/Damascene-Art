# 0006. Separate stock ownership by location and scope the online manager

- **Status:** Accepted for implementation
- **Date:** 2026-11-13
- **Decided by:** the project lead, tickets [#64](https://github.com/ASalloum1/Damascene-Art/issues/64), [#66](https://github.com/ASalloum1/Damascene-Art/issues/66), and [#67](https://github.com/ASalloum1/Damascene-Art/issues/67)

## Context

The existing `products.amount` value cannot identify which location owns a piece. Online selling also needs an independent source setting for each branch and product, with warehouse stock limited by an admin-approved grant. The accepted location and order rules are recorded in [0004](0004-stock-at-order-confirmation.md) and [0005](0005-location-stock-and-transfers.md).

The project lead confirmed a fresh production start in [#64](https://github.com/ASalloum1/Damascene-Art/issues/64): old application stock and orders are experimental, there is no approved opening inventory import, and actual goods enter through approved intake. [#67](https://github.com/ASalloum1/Damascene-Art/issues/67) is closed as not required. Neither decision authorizes deleting developer data or changing a developer database.

## Decision

- Store one balance per product and store. Create the central warehouse and the named Online store as system locations. New location balances and warehouse allowances start empty.
- Keep `online-manager` as a distinct authenticated actor assigned to the Online store. Reuse the existing manager profile shape, but serve it through the `/api/online-manager` route group with server-side actor and Online-store assignment checks. The shared `/store/` app presents only online-source tasks to this role.
- Save global source enablement separately from per-product source visibility. A global off switch affects availability while retaining the product choices.
- Let admins set a per-product warehouse allowance no greater than available warehouse stock. The online manager can see the offered and online-available amounts, not a raw warehouse balance field.
- Amended 2026-12-05 (owner decision, #130): the allowance an admin reads and sets is the quantity offered online now, `min(available warehouse stock, granted - consumed)`. Saving `v` stores `granted = consumed + v`, so consumed units stay recorded for cancellation restore. The stored grant is not clamped when stock drops. The earlier rule capped the running total of grants by current stock, which blocked new offers after online sales.
- For a product with any location balance rows, calculate customer availability from its Online-store balance plus enabled sources selected for that product. The warehouse contribution is capped by the remaining allowance. For a product without location balance rows, keep the existing amount response for compatibility; do not treat that legacy value as imported location stock.
- Do not backfill location balances or allowances from `products.amount`, historical carts, or orders. At confirmation, allocate location-managed lines atomically from their available sources; the legacy `products.amount` path remains for products with no location balance rows.

## Alternatives considered

- **Keep one `products.amount` for the whole system:** rejected because it cannot preserve location custody or show branch stock independently.
- **Use the physical store-manager actor for the online store:** rejected because a physical manager would inherit physical-store capabilities and could cross the source boundary.
- **Store one visibility value per source:** rejected because a global source toggle would erase product-specific choices.
- **Offer all warehouse stock to online customers:** rejected because warehouse quantities require an explicit admin grant.
- **Convert existing product amounts into new balances:** rejected under #64's fresh-start policy; #67 also requires no historical order attribution migration.

## Consequences

- Physical branches, the warehouse, and the Online store have independent stock records. Cart entry does not reserve stock.
- The online manager can choose branch and warehouse sources and product visibility, but only admins control warehouse grants.
- Test fixtures may create balances for HTTP and E2E coverage. They are isolated test data, not production opening quantities.
- Ticket #69 implements checkout allocation, source prioritization, and conditional stock debits. A product with location balances never falls through to the legacy `products.amount` debit path.

## References

- [#64: fresh production start](https://github.com/ASalloum1/Damascene-Art/issues/64)
- [#66: location stock and online sales sources](https://github.com/ASalloum1/Damascene-Art/issues/66)
- [#67: historical balances and orders, closed as not required](https://github.com/ASalloum1/Damascene-Art/issues/67)
- [Approved operating policy and implementation plan](https://github.com/ASalloum1/Damascene-Art/blob/e48ed35b460de36f703e5ba33a60bc4e33bb460e/docs/status/online-store-planning-handoff.md)

- Amended 2026-12-05 (#86 approved «إخفاء/إظهار المنتج», #130 round 3): the Online Manager can hide a whole product from the online store with `products.online_hidden`. It removes the product from the customer catalog and checkout only; `status = hidden` stays the all-channel switch that also removes it from POS. Per-source visibility and the warehouse grant are unchanged.
- Superseded in part on 2026-12-17 by [ADR 0043](0043-catalog-wide-categories-stock-location.md): the #321 migration moves a legacy `products.amount` into a balance row at the product's old category branch, once.
