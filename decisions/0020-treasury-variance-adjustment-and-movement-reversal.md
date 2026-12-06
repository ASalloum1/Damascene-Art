# 0020. Close count variances and correct treasury operations with appended records

Accepted on 2026-12-06 for ticket #116 under spec #132, following the owner's decisions for that ticket. A cash count stays an independent audit record (ADR 0013). Its difference changes the books only through a reasoned **treasury variance adjustment**, and a posted treasury operation is corrected only through a **treasury movement reversal**. Both append signed `TreasuryMovement` rows (ADR 0007), so the original rows are never updated or deleted.

## Variance adjustment

- An adjustment applies only to the site's latest cash count, using the same "latest count as of now" query as the daily statement, the workbench and the management treasury view. Adjusting an older count would rewrite a balance that later counts already observed.
- A count has at most one adjustment that is not reversed. After that adjustment is reversed, the same count may be adjusted again, with a new reason, while it is still the latest count. The original adjustment and its reversal stay in history.
- The adjustment posts one site movement equal to the count's saved variance. It never touches the management treasury.
- While an unreversed adjustment exists, the count's book snapshot is its counted cash, so a withdrawal citing that count passes the count check.

## Movement reversal

- A reversal targets one withdrawal, funding, management spending, management deposit, or variance adjustment, identified by either of its movements.
- It posts the opposite of every original leg under one reversal record. A unique index on the original operation makes it single-use, even under concurrent requests.
- Reversals of reversals and of sales or store ledger rows are rejected. Store-ledger corrections keep the separate audited-correction flow.

## Shared rules

- Both endpoints use the existing guards: the expected balance of every affected account is checked under the ordered store locks, there is an idempotency key with a request fingerprint, and the site manager is notified in the same transaction.

## Alternatives considered

We rejected two alternatives:

- **Editing the count or the original movement in place.** This would lose the audit trail the owner requires.
- **A generic "correction" record with free-form signed amounts.** It could drift from the operation it corrects. A reversal derived from the original legs cannot.

## Open question

"Valid latest count" is enforced only as the most recent count with a nonzero variance and no unreversed adjustment. The owner has not defined count expiry or other validity rules.
