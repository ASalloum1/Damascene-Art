# 0009. Persist the accepted order facts

[ADR 0046](0046-courier-price-at-dispatch.md) supersedes the timing and treatment of shipping fees for new orders. Existing order snapshots remain intact.

At checkout confirmation, save the product facts shown to the customer and each location allocation on the order line, along with the destination shipping fee on the shipment. Order history and invoices read those saved values instead of recalculating from mutable catalog records or tariff configuration, so later edits do not rewrite an accepted purchase. New snapshot fields remain nullable on legacy orders; the fresh-start policy does not backfill experimental history.

Product versioning and recomputing the fee from the latest tariff on each read were considered. There is no product-version history in the existing system, and recomputation would make an old invoice change when a product or rate changes; line snapshots and a saved fee preserve the accepted transaction with the current model.

**Owner decision (2026-12-27, [#419](https://github.com/ASalloum1/Damascene-Art/issues/419)):** the recipient's name, phone and address belong to the order alone. Checkout used to write them over the customer's account, so a gift for a mother renamed her daughter's account. It fills only what the account lacks now: a Google account has no phone, and sometimes no last name.
