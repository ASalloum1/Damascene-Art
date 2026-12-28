# 0031. Reviews come from received orders and are published unless hidden for a listed reason

- **Status:** Accepted
- **Date:** 2026-12-10
- **Scope:** Ticket #96 (remove mock data and wire the remaining screens). The owner decided the policy on #96.

## Context

The product page showed two hard-coded reviews, and its form posted to a route that did not exist. The home page showed three invented testimonials. Staff could publish or hide reviews, but nothing decided when a review becomes public, why it was hidden or who did it. `GET /api/customers/carts/rate-feedbacks` returned every customer's order ratings to any signed-in customer.

The owner set these rules:

1. Publish every review that follows the rules, whatever its stars.
2. Hide only for a listed reason. Never edit the customer's text.
3. Decide within 72 hours. Publish a review automatically after 7 days with no decision.
4. Staff may contact the customer meanwhile.
5. The store may reply publicly.
6. The product page states that reviews come only from customers who received their orders, and that both positive and negative reviews are published.
7. Show the average, the count and the star distribution.
8. Log who hid a review, when and why.

On 2026-12-10 the owner confirmed that the storefront asks for a store rating for 30 days after delivery, that the store's reply stays after a customer edit, and that a returned order counts as received.

Only a customer who received an order containing a product may review it. Each customer has one review per product, and sending it again edits it. Store ratings feed the home page's testimonials.

## Decision

- **One rule decides visibility.** `App\Support\ReviewVisibility` holds it, both as a query scope and for a single review:
  - a review must have a received order behind it: a product review needs its customer (eligibility is checked when it is sent), and a store rating needs the order it rates;
  - such a review is visible when its status is published;
  - it is also visible when it is not hidden and was submitted at least 7 days ago;
  - a hidden review is never visible.

  Staff screens, the customer's own view and every public list use this rule, so the status shown to staff is the one customers see. The one exception: staff may publish a review with no received order behind it. It then shows as published to staff but stays off the storefront.
- **The moderation clock starts at `submitted_at`.** For reviews written before moderation, the migration fills it from `created_at` when the review was already published or hidden. A review still waiting starts its window when the migration runs, so none publishes itself before staff had the full window to see it. The owner decided this on 2026-12-10. Staff see `decision_due_at` (72 hours after submission) and `overdue`. A review published by the 7-day rule is marked `auto_published`, and its decision log shows that moment as an `auto_published` entry by `system`. The entry is computed from `submitted_at`, like the status, so it cannot drift.
- **An edit restarts moderation.** A customer who sends their review again changes the same row. It returns to pending with a new `submitted_at`, and any earlier hide reason is cleared. This applies to a hidden review too: the customer may rewrite it within the rules. The store's public reply stays, and the decision log records the edit.
- **A received order is a completed or a returned one.** A returned order was delivered first, so both make a customer eligible to review its products and rate the store. The order statuses come from `ApiPresenter::orderStatusAliases`.
- **The hide reasons are fixed:** `abuse`, `personal_data`, `off_topic`, `spam` and `fake`. The status endpoint rejects any other reason, and rejects a hide that gives none.
- **The store rates once per order.** A store rating is a `rate_feedbacks` row with `cart_id`. The storefront asks for one on the newest received order without a rating, delivered in the last 30 days. Orders keep no delivery time, so the order's last update stands in for it, as order tracking already does.
- **A review with no received order behind it never publishes itself.** Nobody can show it came from a customer who received the product or the order. Seeded catalog reviews with no customer stay in the staff queue as samples. Store ratings written before they were tied to an order stay with their author: «تقييماتي» still lists them.
- **Staff count what awaits a decision, not low stars.** The review screens' header and their «بانتظار القرار» view count pending reviews that are overdue or still inside the 72-hour window, whatever their stars, as rule 1 treats every rating alike. This replaced the earlier count of pending reviews rated 3 stars or fewer.
- **A decision can always be changed.** Staff may publish a hidden review, hide a published one or return either to pending. The log keeps each change.
- **A hidden review takes no public reply.** The reply is public only beside its review, so a reply to a hidden review would have no reader, and it would appear without a fresh look if the review were published later. The owner decided on 2026-12-10 what happens to a reply written before the review was hidden: it stays, visible to staff only; staff may remove it but not edit it; once the review is published again, staff may edit it again. The API refuses a new or changed reply on a hidden review and accepts its removal. To answer the customer, staff email them privately or open a support conversation linked to the review (rule 4). That conversation is staff-initiated: customers cannot link their own conversations to a review.
- **Every decision is logged.** `review_moderation_events` keeps hiding, publishing, a return to pending, public replies added, changed or removed, and customer edits. Each entry has its reason, its actor and its time. The review keeps its latest decision in `moderation_reason`, `moderated_at` and `moderated_by`.
- **Ratings shown to customers are computed from visible reviews.** The product page summary counts visible reviews only. [Shop filters #340](https://github.com/ASalloum1/Damascene-Art/issues/340) require the same visibility rule for search and category results. Their `average_rate` is the unrounded mean, null without public reviews, so a stored score or display rounding cannot move a product across a filter threshold. Similar products use this same average so the same card agrees across pages. Other catalog endpoints still use the stored score. Product cards fill their stars in step with that mean, so 3.5 shows three and a half stars. The owner approved this on 2026-12-20 as a change from the [#336](https://github.com/ASalloum1/Damascene-Art/issues/336) shop prototype, whose whole stars showed 3.1 as four while the 4-star filter left that product out. It applies wherever the product card appears.
- **The home page shows the latest 3 public store ratings with text**, whatever their stars. The [owner’s December 13 decision](https://github.com/ASalloum1/Damascene-Art/issues/251#issuecomment-7666983069) limits «آراء عملائنا» ("What our customers say") to one row of three on desktop. The API applies the limit after eligibility and text checks. Hide the section when empty or unavailable. The December 10 decision against a star filter still applies because the home page is the only public place for store ratings.
- **Customers see only their own reviews.** `carts/rate-feedbacks` returns only the signed-in customer's orders. `GET /api/customers/reviews/mine` returns their product and store reviews with the status only they see: published, pending, or hidden with its reason.

## Alternatives rejected

- **Publish only after a staff decision.** Rule 3 publishes after 7 days, and pre-moderation would let slow staff bury negative reviews.
- **Run a scheduled job that flips stale reviews to published.** A job that misses a run shows the wrong status. Computing visibility from `submitted_at` cannot drift, and staff still see which reviews were published this way.
- **Keep a second row for each edit.** One row per customer and product matches the owner's rule, and the decision log already keeps the history.
- **A unique index on customer and product.** Existing rows were never checked for duplicates. The service locks the customer row instead, so two requests cannot both add a first review, and edits the newest row under its own lock.
- **Show only ratings of 4 stars and up on the home page.** It would make the section a selection, but no other public place lists store ratings, so lower ratings would never be seen.
- **Storing the store rating on the order's own `rate` and `feedback` columns.** Staff moderation already reads `rate_feedbacks`, and the order columns have no status, reason or reply.
- **Starting every existing review's window at the date it was written.** Reviews that had waited more than 7 days would have become public the moment the migration ran, before any staff member had seen them.
