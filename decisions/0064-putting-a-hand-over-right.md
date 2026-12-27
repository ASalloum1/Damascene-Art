# 0064. A hand-over between a branch and the online store can be put right

- **Status:** Accepted
- **Date:** 2026-12-27
- **Decided by:** the owner, in [#404](https://github.com/ASalloum1/Damascene-Art/issues/404): the three corrections, the undo in the row (shape B), and on the same day the follow-up of a shortage that a place reports itself, and the receipt in one press. Where a rule was missing, the simplest one that agrees with stock transfers ([#71](https://github.com/ASalloum1/Damascene-Art/issues/71)) was taken while building.

## Context

A branch hands the pieces of an order over with one press, and the online store confirms them with another. A wrong press could not be taken back. Three pieces of one product were one block: if one was broken, the branch could only report all three missing, and if two arrived, the online store could only confirm three or none.

## Decision

**A branch takes its hand-over back until the online store has confirmed the receipt.** The admin does the same for the warehouse. Nothing moves: the order took the pieces out of the balance when the customer placed it, and neither the hand-over nor the receipt touches the balance. Of two presses at the same moment one wins, and the other is told so in words.

**A shortage has a number.** The missing pieces get a row of their own in `order_item_allocations`, and the good ones stay in theirs. So one place can have several rows of one order line, and the unique index over them is gone.

**«وصل أقل» follows the missing pieces up as a stock transfer.** The counted pieces are received. The others become a shortage of the order, which can wait, take another source or be cancelled, as before. The pieces themselves become an ordinary transfer from that place to the online store, already in «نقص قيد التحقق» and linked to the order's row. From there everything is #71: found by the sender and approved by the admin, lost with a reason from the admin, or received late.

- The sender's `quantity` and `reserved_quantity` both grow by the missing pieces, because a transfer in question holds them there ([ADR 0010](0010-outgoing-transfer-stock-reservations.md)) and the order had already taken them out. What the place can sell does not change.
- A late arrival goes to the order while the order still waits for it, and otherwise into the online store's stock.
- A place whose pieces went missing on the way may be chosen as another source. A place that reported a shortage itself may not, as before: what it finds goes to the order through the approval.
- Nothing arrived at all cannot be recorded, as with transfers. The branch undoes its hand-over instead.
- The receipt is one press that names what it records, «تأكيد استلام 3 قطع», on the online store's home and on the order. «وصل أقل» beside it asks how many came. While that question is open, or the branch's «كم ينقص؟», only its own button saves, and its number starts empty.

**A shortage that a place reports itself is followed up on the same record.** The order goes on as before: another source, waiting, or cancelling. Beside it the pieces become a transfer from that place to the online store in «نقص قيد التحقق», linked to the order's row, but without a sending date (`shipped_at` is null, `StockTransfer::neverLeft()`): it holds only the missing pieces, and nobody can confirm a receipt of what was never sent.

- The place holds them, reserved, until somebody settles them. It looks for them and reports what it finds, the admin approves that or writes the rest off with a reason, and each happens once. Both have it on their home page until it is settled.
- What is found goes back to the order while the order still waits for these pieces: the place prepares it like any other piece. Otherwise it returns to the place's own stock.
- The warehouse's allowance stays used until the pieces stand in the warehouse's stock again. It used to be given back at the report, so the shop could offer pieces that nobody had found.
- A place can report the same pieces missing again after it found them, so one row of an order can have several such transfers. The last one counts.
- The online store's manager gets a notice for each report, because they choose the other source while the customer waits. They get none for their own count, for an undo, or when the pieces are found or lost later.
- A product that is counted without places ([ADR 0043](0043-catalog-wide-categories-stock-location.md)) has no books to hold a piece in. Its shortage only finds another source.

**Every step leaves a row** in `order_item_allocation_events`: what, how many, who and when. The order's journey reads it.

**The same press twice changes nothing twice.** A shortage with a number carries an `idempotency_key`, because a second row could come from a second press. It also carries how many pieces the page showed: when two people miss the same piece, the second is told that one is reported already. A receipt needs none: the row that was counted is no longer on its way.

**The second person waits instead of being refused.** Every request that saves something, a customer's or a staff member's, takes SQLite's write lock before its first read ([ADR 0054](0054-store-emails-through-gmail.md), SQLite only). These steps and those of transfers were the first of the staff's to do so. A new step needs nothing of its own.

## Alternatives

- **A number to confirm for each receipt of several pieces,** as transfers have it. It stood on the online store's home for a day: two presses for every right receipt, and the number was already typed, so it made nobody count.
- **A question before the hand-over** (shape A). It costs a press on every right hand-over to catch a rare wrong one.
- **An undo for some seconds.** The wrong piece is noticed while packing, not within seconds. The receipt is the real end.
- **A second way to follow up missing pieces,** with its own found and lost on the order's row. The same rules twice, on two pages, would drift apart. For the pieces that never left it would describe the place better than a transfer that was not sent, but the branch and the admin would look for missing pieces in two places. The page of the transfer says «لم تُرسل» instead.
- **Putting the missing pieces back into the branch's stock.** The branch would sell what it does not have.

## Consequences

- The stock page of the branch shows the missing pieces as held until they are found, lost or received.
- The log of a day counts the pieces of such a transfer only where they really arrive, since they left with the order's sale.
- Who reads `shipped_at` or offers the receipt of a transfer has to know the ones that never left. The API names them (`never_left`).
- Pieces reported missing before this decision have no such record: their place's stock was reduced by them at the checkout, and nothing holds them.
