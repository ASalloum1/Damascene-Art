# 0007. Record site cash as signed treasury movements

The branch POS is the first writer to the cash history needed by site balances and reports; refunds, expenses, vendor payments and online settlements will also need their site, type and originating event. Use one signed treasury movement per posted cash event, deduplicated by its source and movement type: receipts are positive and payments are negative. A sale-specific cash table would split those reports across feature tables. A general stock-event table is not needed for POS because the confirmed sale's immutable line snapshots record which quantities left the store, while `store_stock_balances` remains the available-stock authority.

Keep the invoice in client state until confirmation. Confirmation creates the sale, its line snapshots, each conditional stock decrement and its treasury movement in one transaction; a stock conflict leaves none of those records. A per-store confirmation key and request fingerprint make retries safe. The approved POS allows the agreed total to differ from the line subtotal, including a zero total, so the posted amount equals the confirmed and printed total exactly.

## Walk-in coupon redemption (#160, Q66, 2026-12-13)

The owner requires the approved POS coupon to work end to end. R-PH at `615793d2` clears negotiated prices and the optional agreed total when applying a coupon. Applying the discount to another negotiated amount would silently stack two adjustments. Keep the existing negotiated path, including a zero total, for sales without a coupon.

A walk-in has no account to prove VIP eligibility. Accept an active public code, use the existing fixed or percentage calculation with two-decimal currency and floor the charge at zero. The public model previously had no dates or use limit. Optional POS dates and a POS use limit therefore apply across branches independently of online checkout. An unset bound does not restrict a code. The start is inclusive and the end exclusive.

Applying a coupon changes the draft revision without spending a use. Under the confirmation lock, check availability again and reject changed terms. Snapshot the identity, code and discount on the sale so a later edit or deletion cannot change the receipt. Spend a use and post the net amount in the sale transaction. Include the normalized code in the fingerprint only when present to preserve retries of older sales.
