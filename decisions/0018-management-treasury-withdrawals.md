# 0018. Record site-to-management treasury withdrawals as paired account movements

Accepted on 2026-12-03 for ticket #114 under spec #132, following #95 and the approved interaction in #99. This decision implements only cash withdrawals and their shared transaction foundation; other treasury operations remain with their successor tickets.

## Decision

- Represent the central management treasury as a dedicated, deterministically provisioned `management_treasuries` account. Do not represent it as a synthetic `Store`.
- Allow a treasury movement to belong to exactly one account: either a `Store` or a management treasury. Keep existing store movement ownership and reporting intact; expose management treasury balances separately from site balances.
- Persist each withdrawal as one transfer record with a unique idempotency key and canonical request fingerprint. Its source debit and management receipt are equal, opposite signed movements that share the withdrawal source identity. They are cash transfers, not revenue, expenses, or variance adjustments.
- Lock source `Store` rows in ascending ID order before dependent treasury rows. For a withdrawal, lock the management treasury account next, then lock the referenced cash-count record. Provision the central account before use so different-site withdrawals serialize on the shared destination.
- Require `expected_balance` for both count and withdrawal. Check it against the locked ledger snapshot for each new operation. Replay an identical completed idempotent operation before rejecting its now-stale snapshot; reject changed input under the same key.
- Persist an optional physical cash count as its own immutable audit record before submitting a withdrawal. A zero count is a valid audit record and creates no transfer. A failed or stale withdrawal leaves the count intact. A withdrawal may reference a count for its own source and balance snapshot only once.
- Record only cash actually received in the management treasury. Without a count, the full shortcut proposes the expected book balance and requires the Admin to attest that amount was received. With a count below the book balance, full withdrawal transfers the counted cash and leaves the book difference unresolved at the site. A count above the book balance cannot be silently capped as a full withdrawal; use a partial amount no greater than the ledger and the counted cash, or defer to a supported discrepancy flow.
- Put the production flow under `/api/admin/*` and in the authenticated Admin panel. In the accepted Arabic contract, `مدير المتاجر` maps to `user.type=admin`; singular `مدير متجر` maps to the branch `user.type=store-manager` and is excluded, as is `online-manager`. The prototype's location in the store-manager dashboard does not grant site managers withdrawal authority.
- On SQLite, begin each count or withdrawal transaction by issuing a no-op update against the sorted source Store row IDs, then read and lock those Stores in ascending ID order before locking the management account and any dependent rows. This acquires SQLite's database-wide writer reservation before a transactional read. These service operations must own the outermost transaction because a nested reservation cannot repair a read snapshot opened by its caller. Retry recognized lock contention up to five transaction attempts; exhausted contention returns a retryable 503 with `Retry-After`. Other database drivers retain row-level `lockForUpdate()` behavior.

## Placement

The Admin panel shows "إدارة الخزائن" (Treasury Management, route `treasury-management`) as a standalone 13th sidebar item, directly after "التقارير والإحصائيات". It is added to the 12-item hub sidebar approved in #59 and #104; the Reports hub and its three tabs stay unchanged. This follows the treasury interaction approved in #99 and the owner's decision of 2026-12-06, which chose a standalone item over a fourth Reports tab.

## Rationale and alternatives

A treasury is an account, not a selling location. Reusing `Store` for management would make store listings, assignments, inventory queries, and future site totals depend on every caller excluding an artificial location. A narrow management account and an exactly-one-owner constraint preserve the existing Store meaning without introducing a general polymorphic account framework.

Paired signed movements preserve the existing ledger model and make both balances reconstructible from their movements. A separately persisted count follows ADR 0013: physical observation does not adjust the ledger. Persisting it before withdrawal also preserves a zero count or a failed-transfer observation without creating zero-value movements or pretending a discrepancy has been resolved.

One generic multi-operation workflow engine was rejected. The lock order, transfer identity, and idempotency rules provide the shared foundation needed by later treasury tickets without implementing spending, funding, reversal, or variance closure here.
