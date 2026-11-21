# 0004. Allocate stock at order confirmation

Accepted on 2026-11-09. Checkout allocation and persisted source priority are implemented by ticket #69; cancellation and return handling remain follow-on work.

Customers may put the same last piece in their carts. The first successful order confirmation secures it. Availability checks and stock deductions succeed together for the whole order, including when customers confirm concurrently.

If any product has insufficient stock, checkout leaves the cart and stock unchanged and tells the customer the requested and available quantities for the affected product. The customer can edit the cart, review the updated total, and confirm again.

Reserving at cart entry would let an abandoned cart hold the last piece. Automatically reducing quantities or placing a partial order would commit the customer to a different purchase from the one they reviewed.

## Stock after confirmation

The online store manager handles pre-shipment cancellation. At checkout use online stock first, then minimize the number of additional pickup sites across the order, prefer the source with more available units of the item, then use the manager’s configured source order. Record each allocation. Release uncollected units at their source even if packed, restoring a consumed warehouse allowance where applicable. Cancel immediately for units in transit and credit online stock only after confirmed receipt. Credit already collected units to online stock once. This follows custody and avoids crediting a second location.

After shipment, items follow the return process. Requesting a return leaves stock unchanged. When the store receives and inspects the items, only the quantity found fit for sale returns to available stock. If two pieces arrive and one is broken, available stock increases by one.
