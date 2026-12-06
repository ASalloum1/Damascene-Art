# 0020. Record management treasury operations as explicit cash movements

Accepted on 2026-12-03 for ticket #115 under spec #132. Management spending, direct cash deposits, and management-to-store funding each have an operation-specific record with its own idempotency key and request fingerprint; `TreasuryMovement` remains the sole source of account balances. Store funding writes one management debit and one equal store credit against the same funding record, and saves the affected-site notification in that transaction.

The three explicit records keep each action's required facts and validation clear while sharing the existing account locks and movement ledger. A generic operation workflow or a second balance store would blur ownership and repeat cash state. Each new request checks its expected ledger balance under the same lock order as withdrawals, and identical retries return the original record before checking the now-stale balance snapshot.

Management spending and direct deposits belong only to the management treasury; store funding is an internal cash transfer. These records do not write sales, store expenses, vendor payments, branch receivables, or wallets. This decision adds no reversal, variance adjustment, or correction workflow.
