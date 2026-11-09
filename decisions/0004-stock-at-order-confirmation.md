# 0004. Allocate stock at order confirmation

Accepted on 2026-11-09. Implementation is pending.

Customers may put the same last piece in their carts. The first successful order confirmation secures it. Availability checks and stock deductions succeed together for the whole order, including when customers confirm concurrently.

If any product has insufficient stock, checkout leaves the cart and stock unchanged and tells the customer the requested and available quantities for the affected product. The customer can edit the cart, review the updated total, and confirm again.

Reserving at cart entry would let an abandoned cart hold the last piece. Automatically reducing quantities or placing a partial order would commit the customer to a different purchase from the one they reviewed.

## Stock after confirmation

Cancellation is available before shipment. Only one store manager can claim a given cancellation, including when two managers act concurrently. The store handling it must separately confirm physical possession before the cancelled quantities are credited to that store. The credit happens exactly once, including when a confirmation is retried.

After shipment, items follow the return process. Requesting a return leaves stock unchanged. When the store receives and inspects the items, only the quantity found fit for sale returns to available stock. If two pieces arrive and one is broken, available stock increases by one.
