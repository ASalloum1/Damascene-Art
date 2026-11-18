# 0013. Derive financial reports from separate cash and receivable records

Accepted on 2026-11-18 for ticket #78, following the approved cash-count policy in #50.

## Decision

- Calculate online sales from the saved post-coupon order total at its actual sale timestamp, and physical sales from confirmed POS totals. Exclude carts and cancelled orders.
- Attribute a refund to the date and site where its actual `customer_return_refund` treasury movement was posted. Keep sales, refunds, treasury movements, and settlement receivables separate in reports.
- Calculate a site's treasury statement from signed movements using half-open local-day boundaries in the configured application timezone. Show the current day's balance through a captured `as_of` time and the full completed day for historical dates.
- Store each physical cash count as an immutable record containing site, actor, server time, actual amount, calculated balance snapshot, and variance. A count does not create or alter a treasury movement.
- Lock the site using the shared treasury Store-row lock before recalculating and saving a count. Reject a stale expected balance so the manager can refresh, compare the variance, and retry.
- Notify administrators only when a saved count has a nonzero variance. Link that notice to the count detail. Save matching counts without sending a notice; allow later counts as new audit observations.
- Derive branch return receivables from confirmed actual payouts and subtract only counted settlement receipts. A settlement send remains separate from branch cash and does not reduce the receivable.
- Convert persisted decimal money to integer cents before calculating report totals and variances; return monetary values as two-decimal strings.

## Rationale and alternatives

Reports must describe what happened when and where it happened. Netting a later refund back against the original sale date hides the payout day's cash movement. Adding settlement sends to sales would overstate revenue, while adding an actual count as a movement would silently repair or corrupt the ledger instead of preserving what was observed. Recomputing the daily balance from signed movements keeps the ledger authoritative; the separate count snapshot makes a variance visible and reviewable without changing that balance.

A mutable daily closing table was rejected because it would require correction rules for late or corrected movements and could disagree with the treasury ledger. A count that directly adjusts the balance was rejected because a physical observation alone is not a cash receipt or payment. Per-site timezones were not introduced because the domain has no configured site timezone; all sites use the application's configured timezone consistently.
