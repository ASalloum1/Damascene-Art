# 0043. Categories cover the whole catalog; stock places a product

Accepted on 2026-12-17 for [#321](https://github.com/ASalloum1/Damascene-Art/issues/321) of the [category specification](https://github.com/ASalloum1/Damascene-Art/issues/320).

A category groups products for the whole catalog and belongs to no branch. A location's products are those with a balance row there, even when the quantity is 0. Point of sale, branch lists, reviews, low-stock recipients and order stores read stock, line snapshots or allocations, never the category. A product with no balance rows keeps its legacy `products.amount`, which sells only through the online store. This supersedes the category part of [ADR 0008](0008-reviewed-product-intake.md).

Before categories stop placing products, a data migration gives each product a balance row at its category's old branch. A product with no row anywhere moves its `products.amount` into that row once. Its branch becomes an enabled online source with the product visible, so it stays buyable online. A product in a warehouse category gets no allowance and stays offline until an admin grants one. Every other product gets a 0 row. This supersedes the "do not backfill from `products.amount`" line of [ADR 0006](0006-location-stock-and-online-manager.md). Seeds and test fixtures create the same shape directly.

Once the link is gone ([#328](https://github.com/ASalloum1/Damascene-Art/issues/328)), branches' categories with the same Arabic name merge into the oldest copy, and names become unique. The merged category is on if any copy was on (owner, 2026-12-18), so products that an inactive copy hid can show to customers again.

## Considered options

- **Move legacy amounts into an online-store row:** keeps online sales but takes the product out of its branch's point of sale.
- **Add a 0 row and keep selling from `products.amount`:** needs a second meaning of "legacy" and counts the same stock in two places.
- **Drop the link without a backfill:** every product of a branch category would leave its branch.
- **A merged category is off if any copy was off:** hides products that an active copy showed until an admin turns it on.
