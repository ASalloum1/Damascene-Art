# 0004. Allocate stock at order confirmation

Accepted on 2026-11-09. Checkout allocation and persisted source priority are implemented by ticket #69; cancellation and return handling remain follow-on work.

Customers may put the same last piece in their carts. The first successful order confirmation secures it. Availability checks and stock deductions succeed together for the whole order, including when customers confirm concurrently.

If any product has insufficient stock, checkout leaves the cart and stock unchanged and identifies the affected product. The customer can edit the cart, review the updated total, and confirm again.

Reserving at cart entry would let an abandoned cart hold the last piece. Automatically reducing quantities or placing a partial order would commit the customer to a different purchase from the one they reviewed.

## Customer availability and the order limit

On 2026-12-21 the owner clarified the storefront rule for [#341](https://github.com/ASalloum1/Damascene-Art/issues/341) in D13 and D14. The customer sees the quantities they chose and whether the product and requested quantity are available. Keep stock counts out of customer responses, messages and accessible labels. Hiding them in the interface alone would still expose them in browser tools. Deriving the selector maximum from stock would also reveal low balances.

Use the effective FR-002 limit in [ADR 0051](0051-product-order-limits.md). D16 permits a lower product limit and one exception to stock-independent selection when exactly one unit is available online. At the limit show an inline link to the contact page only (owner, 2026-12-21: wholesale requests are for businesses and organisations). Sold-out products cannot be added.

In D15 the owner lowered the default and requested a contact link on stock refusals. Show a number-free explanation with that link inline, without a wholesale prompt or toast, as an [exception to ADR 0034](0034-error-display-toast-field-card.md). Check combined quantities across cart lines on addition, increment and checkout. A saved cart may predate a lower limit. Preserve its lines and show the current limit so the customer can reduce the quantity before confirming. Recheck stock at confirmation as before. Staff inventory and allocation rules stay unchanged.

## Stock after confirmation

The online store manager handles pre-shipment cancellation. At checkout use online stock first, then minimize the number of additional pickup sites across the order, prefer the source with more available units of the item, then use the manager’s configured source order. Record each allocation. Release uncollected units at their source even if packed, restoring a consumed warehouse allowance where applicable. Cancel immediately for units in transit and credit online stock only after confirmed receipt. Credit already collected units to online stock once. This follows custody and avoids crediting a second location.

After shipment, items follow the return process. Requesting a return leaves stock unchanged. When the store receives and inspects the items, only the quantity found fit for sale returns to available stock. If two pieces arrive and one is broken, available stock increases by one.
