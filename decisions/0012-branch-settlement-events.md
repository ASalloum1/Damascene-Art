# 0012. Settle branch return receivables with append-only events

Accepted on 2026-11-17 for ticket #76, following the approved policy in #50 and the receivable contract recorded in ADR 0011.

## Decision

- Derive a branch's gross return receivable from confirmed `CustomerReturnVisit.actual_paid` values. Confirmed receipts reduce that receivable; sent but unreceived cash remains reserved against it.
- Represent a send as one settlement record with one idempotency key. The send creates exactly one negative online-store treasury movement and reserves the amount in transit. It does not credit the branch treasury or change the receivable.
- Store partial receipts and documented shortfall releases as append-only settlement events. A receipt creates one positive branch treasury movement for only the amount counted. A shortfall release records the amount, actor, reason, and idempotency key, but creates no treasury movement because it is a decision about future cash, not cash received.
- Derive settlement status and remaining blocked amount from the send and its events. A later receipt is accepted on the same settlement only while an amount remains outstanding; a released amount cannot later be counted as a receipt.
- Scope idempotency to each operation and settlement. Repeating the same key and payload returns the original result; using the key with different data conflicts.
- For every send, receipt, and resolution transaction, lock all involved `Store` rows in ascending ID order before locking the settlement. This keeps settlement operations in the same lock order as return and treasury writers.
- Record the person who confirmed a receipt and the physical receiving branch with the receipt event. Notify the branch on send, the online manager for every counted receipt, and the administrator once when a first partial receipt establishes a shortage.

## Rationale and alternatives

The confirmed `actual_paid` value is already the durable source accrual. A parallel receivable table would duplicate that fact and create reconciliation drift. Treating a send as a branch deposit would overstate branch cash before it is counted. Updating one mutable settlement total would erase the partial receipt and release history needed to explain why a later receipt or new send is allowed. Treasury movements remain cash audit entries, while settlement events carry the operational state needed to reserve and resolve the difference.

Locking stores in numeric order before the settlement follows the existing Store-first treasury contract and avoids introducing a settlement-to-Store lock inversion.
