# 0045. Return an in-store purchase at the selling branch

Accepted 2026-12-18 for [in-store sale returns](https://github.com/ASalloum1/Damascene-Art/issues/299).

## Decision

Only the selling branch can inspect and refund a POS invoice, through the end of the third Damascus calendar day after confirmation ([ADR 0040](0040-business-day.md)). The manager can find it by padded or short invoice number or from the branch’s recent sales. Check eligibility at draft save and confirmation.

Online visits require an online order. Keep the sale, branch, actors, status, confirmation time and actual paid amount in `in_store_sale_returns`. Record the original line, one-based ordinal, decision, share and amount in `in_store_sale_return_items`. Drafts have no effect. Only accepted units consume the unique line and ordinal in `in_store_sale_acceptances`. Sellable units return to physical stock, damaged units belong in shared damaged inventory, and rejected units remain eligible.

Apply [ADR 0011](0011-online-return-receipt-and-damaged-custody.md) to all saved units each time. Divide the paid total proportionally by gross unit price in cents, distributing spare cents by largest remainder, then line ID and ordinal. This preserves coupon and agreed totals across partial returns. [ADR 0007](0007-signed-treasury-movements.md) permits a total above subtotal. Keep proportional weights even then, using equal weights if every price is zero. Each accepted piece defaults to its full share and cannot exceed it.

The manager can reduce each accepted piece’s refund to any amount down to zero. Sum those amounts without redistributing the difference to other pieces. A damaged piece enters the selling branch’s custody under the confirming manager at the sale line’s saved gross unit price, even when the refund is reduced or zero.

Lock the branch first (a write on SQLite), then sale, return and items. Recheck availability and available cash before posting stock and payment together. A repeated confirmation returns the recorded result. Insufficient cash rejects the entire payment. Zero records receipt even with a negative balance and creates no movement.

Post one negative `pos_return_refund` for positive actual paid, with source `in_store_sale_return` and the return ID. Deduct it from branch net sales once at the paying branch on the posting day ([ADR 0013](0013-daily-financial-reports-and-cash-counts.md)). There is no online receivable. The daily log distinguishes each restock from the single cash payment, retaining the invoice reference for [return activity](https://github.com/ASalloum1/Damascene-Art/issues/350).

## Owner decisions during the run (2026-12-20)

- Entry C uses one search in «استلام الإرجاع» for online order numbers and in-store invoices, alongside «مبيعات آخر 3 أيام».
- Edit each accepted in-store piece’s refund on its card. The refund window shows the amounts and totals read-only.
- Online returns follow the in-store layout where it differs from [#272 design D](https://github.com/ASalloum1/Damascene-Art/issues/272#issuecomment-7747698953).
- Set each accepted online piece’s refund on its card, up to its refundable share.
- Pay once per online visit, adding the accepted pieces’ refunds and the shipping refund.
- The refund popup shows amounts read-only for both kinds of return.
- «مبيعات آخر 3 أيام» lists sales with one action per row to open the invoice.

## Alternative rejected

Accepting a return at any branch would require inter-branch accounting to reimburse the branch that paid the customer. The selling branch already holds the original payment.
