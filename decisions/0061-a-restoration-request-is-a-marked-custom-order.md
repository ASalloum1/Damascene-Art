# 0061. A restoration request is a marked custom order with its own pictures

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** what the store gets when a customer sends a broken box from the restoration page (#412, ticket #415). The customer's own attempts are [ADR 0060](0060-restorations-one-line-in-the-queue.md).

## Context

The spec asks for a request that the admin follows, prices, accepts and delivers like a custom order, and that every screen calls «طلب ترميم». The customer can delete an attempt at any time, and deleting is real (ADR 0060). A customer who could not paint the damage sends a photo and words, with no attempt behind it. A customer who did paint it has no attempt either when the painting covers too much of the photo or the day's pictures are used up. Pressing the button twice must not send two.

## Decision

- **It is a `special_orders` row of type `custom` with `is_restoration` set.** All of [ADR 0035](0035-accepted-special-requests-stay-with-the-admin.md) applies as it is: the stages, the price, the log, the money, and that only the admin sees it. The mark is never guessed from the pictures. Whoever names a request asks `SpecialOrder::kind()` (`custom`, `wholesale`, `restoration`), never the `type` column.
- **The request owns copies of the pictures**, in a private folder of its own (`restoration-requests/`, beside the attempts' folder, because `restorations:tidy` empties that one of everything without an attempt). They are served only through the admin's session and the customer's own.
- **The marked picture is drawn once, by the server, when the request is sent.** The admin then opens three ordinary pictures. The outline runs around the painted area and only tints it, so the damage stays visible.
- **A painting without an attempt is taken as well**, by the same rules but with no upper share: that limit protects the engine, and the admin looks at the picture themselves. The note is then optional, because the damage is on the picture.
- **What is sent once has a random key** (`request_key`, unique per customer, as staff payments do). For an attempt it is the name of the attempt's folder; for a request without an attempt the page makes one per form. An attempt finds its request by this key and never by its number: when a later migration rebuilds `restorations`, SQLite starts again from the highest number left, and a new attempt can get the number of a deleted one that was sent.
- **The attempt's number stays on the request only as a memory**, not unique and without a foreign key. A page that was open while the attempt was deleted knows nothing else, and pressing again there still answers with the request.
- **The second time is an answer, not an error:** `200` with the request that exists.
- **The pictures are prepared before the transaction** (ADR 0060). The transaction begins by writing the attempt's row unchanged: that takes the write lock and finds an attempt that was deleted or changed meanwhile. The admin's notification is saved in the same transaction, so the two exist together or not at all.

## Measured

On the development laptop on 2026-12-26, eight requests with pictures of 1600 x 1600 px and 4.8 MB each: 3 to 78 ms from the start of the transaction to its commit (ADR 0054 allows 500), and 315 to 380 ms for the whole request, of which about 300 drew the marked picture.

## Alternatives rejected

- **A third value in the `type` column.** Every place that reads `type` would need a decision: the stage rules, the board's filters, the daily log's totals and the storefront. A missed one would drop the request instead of showing it under «طلب مخصص».
- **A table of its own.** It would repeat the stages, prices, log and conversations of a custom order.
- **A link to the attempt instead of copies.** Deleting the attempt would empty the request, or deleting would no longer be real.
- **Laying the mask over the photo in the browser.** Every page that shows the request would draw it itself, and the admin could not open or save it as one picture.

## Consequences

- A request keeps the photo after the customer deletes the attempt. The page must say so before sending (#417).
- An attempt that is repeated after sending does not change the request. The customer writes to the store in the conversation instead.
- When a customer's account is deleted, `restorations:tidy` removes the pictures of its requests, as it does for the attempts.
