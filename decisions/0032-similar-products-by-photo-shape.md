# 0032. Similar products are ranked by photo shape on the queue, with the category and price rule as the fallback

- **Status:** Accepted
- **Date:** 2026-12-10
- **Scope:** Ticket #96 (remove mock data and wire the remaining screens), requirement FR-021. The owner decided the ranking on #96.

## Context

The product page's «منتجات مشابهة» section showed fixed sample products. The first wiring chose them by rule: products from the same category first, then products from other categories priced within 20% of this one, each group by the closest price. Hidden, out-of-stock and the product itself were left out, and the page shows four.

The owner then asked for the products that look most like this one to come first, using the visual-search service that already powers search by photo. A search takes seconds: NFR-P06 allows a p50 of 2 s and a p95 of 5 s. The owner's rule of 2026-12-09, tracked in #227, sends any request that takes more than about 2 s to the queue. The section's look does not change.

## Decision

- **The primary photo is the query.** The product's primary gallery photo is sent to the existing `POST /api/v1/search`. The hits are turned into products the way customer search does it (`CustomerVisualSearchService::matches`): each product appears once at its best-matching photo, and hidden products are dropped. The service's similarity threshold (ADR 0069) decides what counts as looking alike.
- **The queue does the search.** A product page never calls the service. When no ranking is cached, the page queues `RankSimilarProductsByShape` and answers with the rule. One job per product photo version waits at a time.
- **A ranking lasts one day.** The job caches the ranked product ids for 24 hours under the product and a version of its photos. Adding, removing or reordering the product's photos changes the version, so the next page view queues a new ranking.
- **A filled-up index starts the rankings over.** When the index lost its photos and gets them again ([ADR 0022](0022-product-image-gallery-and-index-lifecycle.md)), all rankings from before are dropped, and none is made until it has every photo. The primary photo is compared as a whole, never in parts ([ADR 0069](0069-the-photo-search-looks-at-the-photo-whole-and-in-parts.md)).
- **The rule fills the rest.** The page lists the shape matches first, closest first, then the rule's products, up to four. The self, hidden and out-of-stock checks run when the page is served, so a product hidden or sold out after the ranking does not appear.
- **The rule alone stays in four cases:** while the ranking is not ready, when the service fails or a photo cannot be read (the job logs a warning and caches nothing), when the product has no gallery photos, and when any of its photos is still waiting in the visual-search outbox.
- **A failed ranking is retried by the next page view.** It caches nothing, so the next view of that product queues a new job once the last one has ended. Each job waits at most the service timeout. Only these jobs use the queue today, so an outage delays no other queued work.
- **A queue worker is required for the ranking.** `npm run dev` runs one. The E2E stacks run none, so their product pages always show the rule.

## Alternatives rejected

- **Search during the page request.** The page would wait for the service, up to its timeout when the service is down.
- **Rank every product on a schedule.** A missed run keeps old lists, a new product waits for the next run, and products nobody opens are ranked for nothing.
- **Read raw scores, below the threshold, to always fill four by shape.** Photos that do not look alike would be called similar. The calibrated threshold already marks what looks alike, and the rule is the better filler.
- **Search by the indexed photo's id instead of its bytes.** It needs a new service endpoint; the owner asked to reuse `/api/v1/search`.
- **Refresh a ranking when another product's photos change.** Every gallery change would invalidate many cached lists. A day-old ranking is acceptable.
