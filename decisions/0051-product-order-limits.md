# 0051. Limit online orders by product and offer the last unit directly

Accepted on 2026-12-21 by the owner for [#341](https://github.com/ASalloum1/Damascene-Art/issues/341), decision D16. This amends the selector rule in [ADR 0004](0004-stock-at-order-confirmation.md).

## Context

Staff need a lower order limit for some handmade products. A quantity selector for the last available unit would offer choices the store cannot fulfil. The owner accepts that customers can infer a single remaining unit in this case.

## Decision

Store a nullable integer `products.max_quantity_per_order` on the shared card. Only admins and online managers can set it on creation and direct edit, from 1 through the [global FR-002 limit](../backend/config/cart.php). Both limits apply only to online orders, and in-store (POS) sales have no per-order limit. Clearing it restores the global limit. A lower global setting takes effect immediately even for previously saved overrides.

Branch proposals omit the limit, and reviewers may set it only when their approval creates a new shared card.

Use the lower of the global and product limits. When [available online stock](0006-location-stock-and-online-manager.md) is exactly 1, use 1 regardless of the override. Keep the balance private at every other quantity. The API returns the effective maximum without its source. Sold-out products remain unavailable.

At a maximum of 1, omit the stepper and add one unit. At the effective limit or after a limit refusal, adapt the hint to that limit and link only to the contact page. Recheck the total across all lines for that product on add, increment and checkout. Preserve over-limit carts for explicit reduction or removal. Stock checks, allocation at confirmation and the wholesale minimum remain unchanged.

## Alternatives

A global limit alone cannot distinguish products. Copying that limit to every card would prevent existing cards from following later changes. Capping the selector at every stock balance would expose low inventory through the API. Only the single-unit case warrants that exception.
