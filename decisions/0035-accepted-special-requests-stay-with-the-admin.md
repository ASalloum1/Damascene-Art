# 0035. An accepted custom order or wholesale request stays that request, and the admin takes it to the end without a branch

- **Status:** Accepted
- **Date:** 2026-12-11
- **Scope:** Spec #245, ticket #260. The owner confirmed coordinator assumptions 1 to 3 of the spec on 11 Dec 2026.

## Context

A **Custom order** («طلب مخصص») or **Wholesale request** («طلب جملة») is a `special_orders` row the admin follows up with the customer, then accepts at the **Agreed price**, rejects, or closes. The owner decided that only the admin handles these requests, from arrival to the end, without handing them to any branch; the online manager and the branch managers never see them.

Once accepted, the request is made, shipped and delivered like an online order, and the owner asked for the online order's stage names: «قيد التجهيز»، «تم الشحن»، «تم التسليم», and «ملغي». The online order (`Cart`) carries more than names. At checkout `OrderStockAllocator` splits it into allocations per source branch, each branch hands its part over, and the online manager receives every part and ships it (`OnlineOrderFulfillmentService`). The online path also never writes «قيد التجهيز».

## Decision

- **The accepted request stays a special order.** Accepting sets its status to `processing` and stores the agreed price, when, and by whom on the same row. No `Cart`, order item or stock allocation is created.
- **The admin moves every stage by hand**, through `SpecialRequestStageService`. The stages are `processing` → `shipped` → `completed`, one step at a time, with no skipping. The admin may cancel (`cancelled`) before delivery; cancelling keeps the acceptance record and adds who cancelled it, when, and why. After delivery nothing moves: these requests have no returns.
- **Only the names are shared with online orders.** `SpecialOrderStatus` keeps its own stage list. The online-order code (`ApiPresenter::orderStatusMap`, the fulfillment service, the online manager's pages) never reads special orders.
- **Every route is the admin's.** They sit behind `actor:admin` in `routes/Admin.php`, and the online and branch managers get 403.
- **A refused move is 409 with a code** (`request_decided`, `request_not_in_execution`, `stage_skipped`). The board shows its own Arabic or English text for each code, never the server's message.

## Alternatives rejected

- **Turn the accepted request into an online order (`Cart`).** Checkout would allocate it to source branches and hand it to the online manager, which is exactly the branch involvement and visibility the owner ruled out. A made-to-order product often has no catalog stock to allocate, and the agreed price is not a sum of catalog prices.
- **Create an online order and hide it from the online manager.** Every online-order query, count, report and fulfillment screen would need an exception, and a missed one would leak the order to a role that must not see it.
- **Hand the made product to a branch for shipping.** The owner decided the admin handles these requests to the end without any branch.
- **A separate execution record next to the request.** A second table would split one request's state in two places, with nothing else needing it; the stage, price and decision fit on the request row.

## Consequences

- Stock is not reserved or moved for an accepted request. If the store makes it from catalog stock, that stock change is recorded outside this flow.
- The log (#263) reads accepted, rejected and closed requests, and the collected amounts, from `special_orders` alone. The collected amount is recorded at the step to «تم التسليم» (`SpecialRequestStageService::advance`, marked `SEAM(#263)`).
- A future rule for these orders, such as a delivery fee or a return path, is added to the special-order flow, not inherited from online orders.
