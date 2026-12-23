# 0058. A vendor payment above the amount due needs a reason, and a discount cannot exceed it

- **Status:** Accepted
- **Date:** 2026-12-23
- **Decided by:** the owner, during #179
- **Narrows:** the vendor payment decision of 2026-11-12 on [#55](https://github.com/ASalloum1/Damascene-Art/issues/55)

## Context

#55 lets a store pay a vendor more than the invoice, for example as a tip after it is settled, and says the manager *may* write a reason. The form accepted any amount silently, so a typing mistake (1,000 for 100) left the treasury like a real payment. A discount could also exceed the amount due, where it reduces nothing.

## Decision

- **Payment above the amount due:** accepted only with a written reason. When nothing is due, that is every payment. The reason is free text in the payment's note: #55 rejected categories. Up to the amount due, the note stays optional.
- **What #55 decided stays:** the amount due never goes below zero, and what the vendor received includes the extra.
- **Discount above the amount due:** refused, also when nothing is due. A note on the invoice can hold the explanation.
- **The amount due is the one at the moment of saving.** Two people can record entries on the same invoice, so the server decides, and the form only says it earlier.
- **Corrections do not change.** The Admin already gives a reason for every correction, so a corrected payment may exceed the amount due.

The payment and discount forms show the amount due beside the amount.

## Alternatives rejected

- **Refuse every payment above the amount due.** It ends the tips and extras that #55 allows.
- **Leave the reason optional and only warn.** A warning leaves nothing in the ledger to tell a tip from a mistake.

## Consequences

- Both refusals answer `422` with the amount still due ([API](../docs/api.md#post-store-managervendor-invoicesinvoicepayments)).
- Payments recorded before this rule keep their empty notes.
- A discount entered by mistake still has no correction. A payment has one.
