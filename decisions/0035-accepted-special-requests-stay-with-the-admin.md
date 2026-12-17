# 0035. An accepted custom order or wholesale request stays that request, and the admin takes it to the end without a branch

- **Status:** Accepted
- **Date:** 2026-12-11
- **Scope:** Spec #245, ticket #260. The owner confirmed coordinator assumptions 1 to 3 of the spec on 11 Dec 2026.

## Context

A **Custom order** («طلب مخصص») or **Wholesale request** («طلب جملة») is a `special_orders` row the admin follows up with the customer, then accepts at the **Agreed price**, rejects, or closes. The owner decided that only the admin handles these requests, from arrival to the end, without handing them to any branch; the online manager and the branch managers never see them.

Once accepted, the request is made, shipped and delivered like an online order, and the owner asked for the online order's stage names: «قيد التجهيز»، «تم الشحن»، «تم التسليم», and «ملغي». The online order (`Cart`) carries more than names. At checkout `OrderStockAllocator` splits it into allocations per source branch, each branch hands its part over, and the online manager receives every part and ships it (`OnlineOrderFulfillmentService`). The online path also never writes «قيد التجهيز».

## Decision

- **The accepted request stays a special order.** Accepting sets its status to `processing` and stores the agreed price, when, and by whom on the same row. No `Cart`, order item or stock allocation is created.
- **The admin moves every execution stage by hand**, through `SpecialRequestStageService`. The stages are `processing` → `shipped` → `completed`, one step at a time, with no skipping. The admin may cancel (`cancelled`) before delivery; cancelling keeps the acceptance record and adds who cancelled it, when, and why. After delivery nothing moves: these requests have no returns.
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
- The log (#263) reads accepted, rejected and closed requests, and the collected amounts, from `special_orders` alone. The collected amount is recorded at the step to «تم التسليم» (`SpecialRequestStageService::advance`), from the board's delivery dialog.
- A future rule for these orders, such as a delivery fee or a return path, is added to the special-order flow, not inherited from online orders.

## Amendment: the board, automatic stages and money to collect (2026-12-13)

The owner approved prototype rounds 4 and 5 of #245 on 13 Dec 2026 («انا موافق على التصميم هلق»), which settled how the admin follows a request before and after acceptance.

### Decision

- **The board answers «لمن الدور الآن؟»** (**Whose turn**) in three columns: «بانتظارنا» (`new`, `in_progress`, `replied`, `awaiting_quote`), «بانتظار الزبون» (`awaiting_customer`) and «قيد التنفيذ» (`processing`, `shipped`). A card has one button, the next step. Reject, close and cancel sit on the request page, so they are not pressed by mistake. A request that leaves the board says so, and its event shows in the log.
- **The follow-up stages move by themselves**, forward only, and no route sets one by hand (`PATCH …/status` was removed):
  - opening a «جديد» request moves it to «قيد المعالجة» (`SpecialRequestStageService::open`);
  - a store message in a conversation linked to the request moves «جديد» or «قيد المعالجة» to «تم الرد»;
  - a customer reply moves «تم الرد» to «بانتظار التسعير»;
  - «أرسل السعر للزبون» sends the **Quote** in the request's conversation and moves it to «بانتظار موافقة الزبون» (`SpecialRequestQuoteService`).
  The admin then confirms the customer's agreement («تأكيد: الزبون وافق»), which accepts the request at the **Agreed price**.
- **«بانتظار القبض» is one all-time figure** (**Awaiting collection**): the agreed prices of every accepted request not yet delivered and not cancelled, as of today. It belongs to no week or month, so the log shows the same figure on every period (`pending` in the log API).
- **The collection date is the delivery date.** «تم التسليم» records the **Collected amount**, and the log places it in the period of that step. There are no advance payments and no separate delivery event. The link to the management treasury is left to #256.

### Alternatives rejected

- **A column per stage, as in round 3.** Round 3's board had many stages, and it was hard to tell what to do next (the round-4 notes to the owner); three columns by whose turn it is answer that, with one next-step button per card.
- **A stage picker on the request page.** The conversation and the quote already say where a request stands, so moving them by hand repeats that and can fall behind it (the round-4 server commits remove the need for one).
- **«بانتظار القبض» per period.** The owner asked the log to stop setting a period's accepted value beside what it collected (round 5). Money still owed does not change with the period on screen, so it is one figure as of today.
- **A collection date apart from delivery.** Round 4 proposed, and the approval kept, no separate delivery event and no advance payments: «تم التسليم» is the moment the amount is recorded.

## Amendment: requests submitted at a branch (2026-12-17)

The owner clarified the future intake flow while reviewing the daily log. A walk-in customer can ask for a custom order or wholesale request. The earlier visibility rule would prevent the branch manager from passing that request to the admin and reporting the outcome.

- The branch manager submits the same request a signed-in customer can submit online, on the customer's behalf. Only the admin receives it, decides whether to accept or reject it and handles execution as above.
- The submitting branch can follow its own submissions. Its manager sees the admin's decision and a note indicating whether the admin has already spoken to the customer by phone. The admin may call to agree terms before deciding.
- On rejection, the branch manager calls the customer to explain the problem if the admin has not already contacted them. When the admin has spoken to the customer, the note tells the manager that no second call is needed.

Giving managers access to the full board would expose unrelated requests. A decision alone would leave both people liable to call the same customer. This exception is limited to branch intake and follow-up. It is planned for a later round, and the current daily log prototype keeps existing permissions.
