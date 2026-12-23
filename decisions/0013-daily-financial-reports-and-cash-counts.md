# 0013. Derive financial reports from separate cash and receivable records

Accepted on 2026-11-18 for ticket #78, following the approved cash-count policy in #50.

## Decision

- Calculate online sales from the saved post-coupon order total at its actual sale timestamp, and physical sales from confirmed POS totals. Exclude carts and cancelled orders.
- Attribute a refund to the date and site where its actual `customer_return_refund` treasury movement was posted. Keep sales, refunds, treasury movements, and settlement receivables separate in reports.
- Calculate a site's treasury statement from signed movements using half-open local-day boundaries in the site timezone ([ADR 0040](0040-business-day.md) supersedes the original use of the application timezone). Show the current day's balance through a captured `as_of` time and the full completed day for historical dates.
- For the online daily workbench (#105), the owner clarified the #87 equation on 2026-12-02: section 1 is opening cash plus recorded cash inflows minus recorded non-settlement outflows; section 2 itemizes actual settlement-send debits today; section 3 subtracts section 2 from section 1 to give the treasury balance. Display online sales separately as sales and keep accumulated branch receivables separate from actual payments. This clarification does not introduce a checkout collection lifecycle or change saved cash-count observations.
- Store each physical cash count as an immutable record containing site, actor, server time, actual amount, calculated balance snapshot, and variance. A count does not create or alter a treasury movement.
- Open the count field empty (owner, 2026-12-23). The calculated balance stays written beside it, and the match or the difference appears only after a number is typed; saving is disabled until then. This replaces the prefilled field of the approved #87 home prototype: a field that already holds the calculated balance can be saved without anyone counting. The settlement and stock transfer receipt fields still open filled in.
- Lock the site using the shared treasury Store-row lock before recalculating and saving a count. Reject a stale expected balance so the manager can refresh, compare the variance, and retry.
- Notify administrators only when a saved count has a nonzero variance. Link that notice to the count detail. Save matching counts without sending a notice; allow later counts as new audit observations.
- Derive branch return receivables from confirmed actual payouts and subtract only counted settlement receipts. A settlement send remains separate from branch cash and does not reduce the receivable.
- Convert persisted decimal money to integer cents before calculating report totals and variances; return monetary values as two-decimal strings.

## Rationale and alternatives

Reports must describe what happened when and where it happened. Netting a later refund back against the original sale date hides the payout day's cash movement. Adding settlement sends to sales would overstate revenue, while adding an actual count as a movement would silently repair or corrupt the ledger instead of preserving what was observed. Recomputing the daily balance from signed movements keeps the ledger authoritative; the separate count snapshot makes a variance visible and reviewable without changing that balance.

A mutable daily closing table was rejected because it would require correction rules for late or corrected movements and could disagree with the treasury ledger. A count that directly adjusts the balance was rejected because a physical observation alone is not a cash receipt or payment. All locations share the single configured site timezone defined in [ADR 0040](0040-business-day.md). Different timezones for individual branches would make their daily statements cover different periods.

Treating uncollected online order totals as cash in the #87 workbench equation was rejected: a sale does not establish receipt of cash. Using recorded treasury movements keeps all three sections reconciled with the ledger and cash-count balance checks, while the separate online sales figure preserves sales visibility.
