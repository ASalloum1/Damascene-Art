# 0069. The photo search looks at the photo whole, and in parts when the whole is not sure

- **Status:** Prepared for the switch with [ADR 0066](0066-the-new-customer-site.md); it is in force once the switch is merged
- **Date:** 2026-12-28
- **Decided by:** the owner, in [#402](https://github.com/ASalloum1/Damascene-Art/issues/402)

## Context

The photo search turns each photo into 1,024 numbers with DINOv2 and compares them. The model's standard preparation shrinks a photo and keeps its middle 224 x 224 pixels, so the edges are never seen, and a piece that fills a third of a customer's photo is lost in the room around it: the right product scored too low to be shown for every one of 63 such pictures.

Most customers photograph the piece itself, as large as they can. The small piece comes mostly with a picture from the internet. So the owner set the order: the large piece comes first and may not get worse, and the small one gets help.

The owner's idea was to cut every piece out of its background, in the shop's photos and in the customer's, and to compare the cut pieces. It was measured beside the other ways. [The study](../docs/academic/photo-search/README.md) has all the numbers.

## Decision

- **One preparation for every photo.** The whole photo on a square of 448 x 448 with the model's mean colour around it. Nothing is cut away.
- **A customer's photo is looked at in parts too, when the whole of it is not sure.** Below a similarity of 0.65 the service also compares 13 parts that overlap, four of 60% and nine of 40% of each side, and the best similarity of each product photo counts. From 0.65 on, the whole photo decides alone: a large, clear piece gets the same result as without the parts, and in a third of the time.
- **The customer can mark the piece.** The page offers it when nothing was found, and on the photo when something else was found. The browser cuts the marked part out of the photo in its full size and sends it to the same search, so nothing is new in the API or the service. A cut is looked at in parts too, because customers draw a frame loosely: with a frame up to 45% too large on each side the small piece comes first in 92% with the parts and in 79% without them.
- **The caller says which photo it is** (`views` of `POST /api/v1/search`). Laravel sends `auto` for customers and `whole` for a product's own photo ([ADR 0032](0032-similar-products-by-photo-shape.md)), and `whole` is the default.
- **Without a graphics card the parts are left out.** One look takes 1.5 to 2.5 seconds on the laptop's processor, so 14 looks would take over 20, more than a customer waits. The rest of the decision holds there.
- **One picture at a time, in half precision on the card.** The card is shared with the other services. The search now takes 0.8 GB of it instead of 1.3.
- **Both limits were chosen again and stay.** Below **0.45** nothing is shown: 3 of 39 photos of rooms without a piece of ours still show something, and a lower limit would let more in. From **0.6** on, the closest product tells the kind ([ADR 0068](0068-the-photo-search-lists-the-closest-then-the-same-kind.md)): there its kind was right 99% of the time, between 0.45 and 0.6 84%.
- **An index belongs to one preparation.** Its name stands in `current.json`. An index of another preparation, or of another model, starts empty and keeps only its deletions. Laravel then sends every photo again ([ADR 0022](0022-product-image-gallery-and-index-lifecycle.md)).

Measured on the finished code, today against new, the right product first:

| Photos | Before | Now |
| --- | --- | --- |
| Another photo of the same product, from the shop | 35 of 46 | 41 of 46 |
| A piece that nearly fills the picture | 56 of 67 | 64 of 67 |
| A piece of half the picture's longer side | 40 of 63 | 57 of 63 |
| A small piece, 28% of the longer side | 10 of 63 | 50 of 63 |

A search through the site takes 1.0 second in the middle and 1.12 at most in 95 of 100 (60 searches with photos of 6 to 8 MB), and 0.3 when the whole photo is sure. A photo of 10 MB takes 1.0 second too. Before, a search took 0.1 to 1.4 seconds (the round of 2026-12-07, with other photos).

## Consequences

- When `photo_views.py` prepares photos in another way, change `PREPARATION` there. The index then starts over by itself, and until `product-images:sync-visual-search` has run, the photo search finds nothing. A shop of 100 photos is filled in 10 seconds.
- The pictures with a piece in a room are made by us. Real photos from phones are still to be tried, and the limits may move with them.

## Alternatives rejected

- **Cutting the piece out of its background** (the first idea). It finds a small piece first in 49% of the pictures, the parts in 79%. In a full room the cutter picks the sofa. It also takes 2.4 seconds a photo, a model of 178 MB and new packages, and it cuts holes into white mother-of-pearl. With the parts and the cutter together the small piece comes first in 84%, too little for that price.
- **Always looking at the parts.** Two shop photos fewer, and every customer waits a second.
- **Taking 0.1 off the similarity of every part.** As good on the shop's photos, but it shows a small piece less often (46% instead of 60%), always looks 14 times, and the percentage that the customer reads would no longer be the true one. That 0.65 and not 0.6 or 0.7 is the best line cannot be told from 46 photos: the difference is one or two of them.
- **A second, nearer look at the best part.** 84% of the small pieces instead of 79%, for half the time again and more code.
- **A model made for shops** (Trendyol's). Its licence allows research only.
