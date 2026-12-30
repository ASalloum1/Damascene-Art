# Search by photo: finding a piece that is small in the picture (#402)

A customer takes a photo, and the shop shows the products that look like it. On 2026-12-28 we compared ways to prepare the photos. The next day we tried another image model on the same photos. This page is written to be lifted into the graduation report.

There are no pictures here: the product photos belong to the owner. Numbers and judgements only.

## The question

The shop's search turns every photo into 1,024 numbers with the image model `facebook/dinov2-large` and lists the product photos whose numbers are closest (cosine similarity, exact search with FAISS). The model was trained by Meta on other pictures and is used as it is, with no training of ours.

The model's standard preparation shrinks a photo until its shorter side has 256 pixels and keeps the middle 224 x 224. That costs twice: the edges are never seen, and a piece that stands in a room leaves few of those pixels to the piece. The owner's idea was to cut each piece out of its background, for the shop's photos and for the customer's, and to compare the pieces alone. The question of the study:

**Does cutting the piece out find it more often than today, and is there something better still?**

One condition came first. Most customers photograph the piece itself, as large as they can, so a way that helps small pieces and makes large ones worse does not count as better.

## What was compared

| Way | What the model sees |
| --- | --- |
| Before | The middle 224 x 224 |
| Whole, 448 | The whole photo on a square of 448 x 448, the rest filled with the model's mean colour |
| Cut out | The piece cut from its background by a segmentation model (`isnet-general-use`), 448 |
| Cut out, holes filled | The same after the silhouette was closed, because the cutter bites holes into white mother-of-pearl |
| Whole and parts | The whole photo, and 13 overlapping parts of the customer's photo (2 x 2 of 60% and 3 x 3 of 40% of each side), each on 448 x 448. The best similarity of each product photo counts |
| Parts when unsure | The same, but the parts are looked at only when the whole photo's best similarity is below 0.65 |
| Parts minus 0.1 | Whole and parts, and every part's similarity counts 0.1 less |
| Framed by the customer | The part of the photo inside a frame that somebody drew around the piece |

## The photos

The gallery is the demo shop: 96 photos of 67 products, among them pieces that are hard to tell apart, such as trays with the same star.

| Set | Photos | What it stands for |
| --- | --- | --- |
| Shop photos | 46 | 17 products have 2 to 5 photos, most on different grounds. Each photo is taken out of the gallery and searched for. Right is another photo of the same product |
| Large | 67 | The piece nearly fills the picture (85% of a side) |
| Half | 63 | The piece has 50% of the picture's longer side |
| Small | 63 | The piece has 28% of the picture's longer side |
| Empty rooms | 39 | Rooms, desks and kitchens without a piece of ours. Nothing should be found |
| Unrelated | 6 | Leaves, a street, a screenshot and the like |

**Large, half and small are composites made by us.** The main photo of each product was cut out, turned by up to 10 degrees, seen askew, given other light and colour, blurred a little, saved as JPEG, and laid into one of 39 free photos of real rooms (Wikimedia Commons). Eight pictures of the first 134 were deleted because a person was in the room, which leaves 63 and 63.

## Results

**First** is the share of photos whose right product came first, **five** the share where it was among the first five, and **shown** the share where it scored at least 0.45, the shop's limit for showing a product at all.

| Way | Shop photos (of 46): first / five | Large: first / five / shown | Half: first / five / shown | Small: first / five / shown |
| --- | --- | --- | --- | --- |
| Before | 35 / 44 | 84% / 97% / 79% | 63% / 90% / 56% | 16% / 43% / 0% |
| Whole, 448 | 41 / 45 | 85% / 97% / 79% | 73% / 94% / 60% | 17% / 38% / 0% |
| Cut out | 41 / not noted | not run | 90% / 95% / 90% | 49% / 70% / 37% |
| Cut out, holes filled | 42 / not noted | not run | 92% / 95% / 89% | 51% / 65% / 41% |
| Whole and parts, always | 39 / 44 | 96% / 100% / 96% | 94% / 100% / 97% | 79% / 92% / 60% |
| **Parts when unsure (chosen)** | **41 / 45** | **96% / 100% / 96%** | **90% / 100% / 97%** | **79% / 92% / 60%** |
| Parts minus 0.1 | 41 / 45 | 96% / 100% / 93% | 94% / 98% / 94% | 76% / 92% / 46% |
| Framed, exact frame | not needed | not needed | 98% / 100% / 95% | 95% / 100% / 90% |
| Framed, loose frame | not needed | not needed | 98% / 100% / 87% | 81% / 97% / 75% |

The rows "Before" (large), "Whole", "Whole and parts", "Parts when unsure" and "Parts minus 0.1" were measured with the finished code of the shop's service. The other rows come from the study's own scripts, which prepare the photos the same way; the two framed rows look at the cut as a whole. A loose frame lies up to 10% inside the piece or 45% outside it on each side.

**Is the gain more than chance?** The same photos were searched before and after, so each pair was compared (exact McNemar test, two-sided):

| Set | Before | Chosen way | Won / lost | p |
| --- | --- | --- | --- | --- |
| Shop photos | 35 of 46 | 41 of 46 | 9 / 3 | 0.15 |
| Large | 56 of 67 | 64 of 67 | 9 / 1 | 0.02 |
| Half | 40 of 63 | 57 of 63 | 19 / 2 | < 0.001 |
| Small | 10 of 63 | 50 of 63 | 42 / 2 | < 0.001 |

So the help for small and half-size pieces is certain on these pictures, the one for large pieces likely. On the shop's own photos the gain can still be chance, but nothing points to a loss, and that was the condition.

**With the source photo out of the gallery.** A composite is made from a photo that the gallery holds, which flatters every way. For the 17 products with another photo, the source photo was taken out of the gallery, so that only the other photo could be found:

| Way | Large: first / five of 17 | Half | Small |
| --- | --- | --- | --- |
| Before | 13 / 16 | 9 / 16 | 4 / 9 |
| Cut out | not run | 13 / 16 | 13 / 14 |
| Parts when unsure | 14 / 16 | 14 / 16 | 15 / 16 |

The order of the ways stays the same.

## Choosing between the ways

- **Cutting out helps, and the parts help more.** Cutting out found three times as many small pieces as before, the parts five times as many. In a full room the cutter often takes the sofa for the piece. It also needs 2.4 seconds a photo, a model of 178 MB and new packages. A better cutter (`birefnet-general-lite`) cut cleanly but took about 12 seconds and 6.5 GB of memory a photo, so its test was stopped.
- **Cutting out the shop's own photos changes nothing** once the customer's side is right: the owner's photos are filled by their piece already.
- **Always looking at the parts made the clean photos worse** (39 of 46 instead of 41): a part of one tray can look more like another tray than the whole does. So the whole photo decides alone when it is sure.
- **"Sure" is 0.65.** Lines from 0.5 to 0.75 gave 40, 40, 40, 41, 39 and 39 of 46, so the exact value cannot be told from these photos. It was preferred to "parts minus 0.1", which does as well on the shop's photos, because it shows more small pieces, keeps the percentages true, and answers at once when the piece is large.
- **A frame drawn by the customer is the best way of all** for a small piece. It asks something of the customer, so it is an offer beside the automatic search, for the photo in which nothing was found or something else. The next part says how exact it has to be.

## How exact the frame has to be

The shop's page cuts the framed part out of the photo in its full size and sends it to the same search. The question was whether the search should look at parts of that cut too. Measured with the finished code on the small pieces (63):

| Frame, on each side | The cut as a whole: first / five / shown | With parts when unsure (chosen): first / five / shown |
| --- | --- | --- |
| 10 to 25% inside the piece | 95% / 100% / 100% | 94% / 100% / 100% |
| Close: 10% inside to 8% outside | 92% / 100% / 89% | 92% / 100% / 100% |
| Loose: 10% inside to 45% outside | 79% / 98% / 71% | 92% / 100% / 100% |
| 40 to 80% outside | 54% / 81% / 33% | 89% / 100% / 95% |
| 90 to 150% outside, three to four times as wide as the piece | 37% / 60% / 11% | 89% / 100% / 86% |

The frames were drawn at random anew for this table, so its first numbers differ a little from the two framed rows above, which come from the study's scripts.

With the parts, a rough frame is almost as good as a close one, so the search stays the same for a framed piece, and one press on the piece is often enough. The price is the empty place: of 117 frames around nothing in the empty rooms, 7 found a product (2 without the parts).

## The two limits

**Nothing found: below 0.45.** The best similarity in the 39 empty rooms was 0.64, 0.58, 0.56, then 0.42 and less. So any limit from 0.43 to 0.55 lets the same 3 rooms through, and the lower end shows more pieces. 0.45 was the limit before and stayed. The unrelated photos scored 0.12 at most. The same limit also decides which products are called similar on a product's page. There the lists kept their length (10 products in the middle) and quality (89% of the first four are of the same kind, before and after).

**Sure of the kind: from 0.6.** The shop lists the other products of the closest one's kind (trays with trays) in a group of their own. From 0.6 on, the closest product was of the right kind in 99% of 351 pictures. Between 0.45 and 0.6 it was so in 57 of 68 (84%), and there the shop lists by closeness alone.

## The order of the results

The closest product comes first. Two orders for the products after it were compared on the similarities of the finished code, for the products that score at least 0.45:

- **Kind first:** all products of the closest one's kind, then the rest.
- **Closest first (chosen):** the three next closest of any kind, then the others of the closest one's kind. The other kinds that remain are left out. With fewer than two products for the group of the kind, or a closest product below 0.6, everything follows by closeness.

On the 46 shop photos:

| | Kind first | Closest first (chosen) |
| --- | --- | --- |
| The right product first / among the first four | 41 / 45 | 41 / 45 |
| Of the photo's kind, places 2 to 4 | 100% | 98% |
| Of the photo's kind, places 2 to 6 | 100% | 93% |
| Similarity of places 2 to 5, mean | 0.717 | 0.722 |
| Lists where a closer product stands below places 2 to 4 | 2 | 0 |
| Lists with a group of a single product at the end | 6 | 0 |
| Products in a list, in the middle | 18 | 17 |

The share of the kind counts only as many places as the list has products of that kind.

**The two orders are nearly the same now.** With the better preparation the products closest to a tray are mostly trays already, so the first four differ in 2 of the 46 lists. On the pictures with a piece in a room they differ in 5 of 64 (large), 6 of 61 (half) and 1 of 41 (small), and the right product stands among the first four equally often in both orders.

**Why three close products.** The right product was in the list of 209 pictures of the four sets. By closeness it stood among the first four in 208 of them and at place 15 in one. On the shop photos 98%, 86% and 86% of the products at places 2, 3 and 4 are of the photo's kind, and 67% at place 5. Groups of 4, 5 and 6 found no right product more. Leaving out the other kinds removed 85 products from 26 of the 46 lists, and none of them was the right one.

These are the photos on which the order was chosen, and the kind is the shop's category, not what a customer calls alike.

## Time and memory

On the development laptop (RTX 3060 with 6 GB), with the other services running:

| | Before | Chosen way |
| --- | --- | --- |
| One look at a photo | 25 ms | 67 to 80 ms |
| A search through the site, photos of 6 to 8 MB (60 searches) | not measured with these photos (0.1 s in the middle in the round of 2026-12-07) | 1.0 s in the middle, 95% within 1.12 s, slowest 1.15 s |
| The same for large pieces, where the whole photo is mostly sure | not measured | 0.3 s |
| A photo of exactly 10 MB | not measured | 1.0 s |
| Two searches at once | not measured | 1.1 s and 2.1 s |
| Memory on the graphics card | 1.3 GB | 0.8 GB (half precision, one picture at a time) |

The shop's requirement is 2 seconds in the middle and 5 seconds for 95% of the searches. The parts were looked at for 4% of the shop's photos, 30% of the large, 81% of the half-size and all of the small pieces. Without a graphics card one look takes 1.5 to 2.5 seconds, so the parts are left out there.

The earlier round with the owner's photos was repeated on its own data (214 photos of 210 products, [ADR 0030](../../../decisions/0030-live-ai-round-isolated-dataset.md)): the same photo came first in 10 of 10, another photo of the product was in the first five in 5 of 5, and 6 of 6 unrelated photos found nothing (the closest scored 0.18).

## Real phone photos

After the choice was made, the search was tried through the shop's own page with photos from a phone, on the same 67 products. Most of these pieces are not in the shop, so this is a look at how it behaves, not a measurement, and nothing was changed because of it.

| Photos | What came |
| --- | --- |
| 11 of shell boxes | About 1 second each. All were answered with boxes |
| One of them shows a box of the shop | That box came first, at 0.92 |
| Another shows a box of the shop | That box came second at 0.91, behind another one at 0.92 |
| Two of open boxes with a patterned lining (among the 11) | The lining led the search: domed boxes, at 0.68 and 0.72. With a frame around the outside of the box, the boxes with stars came first instead, at 0.66 each |
| Three of bags | One found nothing. The other two scored 0.62 and 0.49; both have a mirror in the picture |
| A small inlaid side table, and a round tray cut off by the edge of the photo | Mosaic boxes |

What they show:

- **Two pieces that look alike can change places** when their similarities are 0.01 apart. A second look at the parts was not added for that: on the shop photos it put fewer right products first (39 of 46 instead of 41).
- **The inside of an open box counts as much as its outside.** The frame is the answer to that: the customer says which part they mean.
- **A kind of piece that the shop hardly has** is answered with something of the same pattern.

## Would SigLIP2 find more pieces?

On 2026-12-29 we tried `google/siglip2-so400m-patch14-384` on the same gallery of 96 photos of 67 products, with the same shop photos, composites and empty rooms. We reused the saved DINOv2 scores. As before, each shop photo was taken out for its own search, but the source of each composite stayed in the gallery.

SigLIP2 saw a square of 384 pixels, either with grey borders to keep the shape (padded) or stretched to fill the square. Resizing also differed, bicubic for padding and bilinear for stretching. We gave SigLIP2 the whole photo and all 13 parts every time. DINOv2 used the shop's rule at 448 pixels. The counts are **first / among the first five**, before the shop hides low scores or groups by kind.

| Model | Shop (46) | Large (67) | Half (63) | Small (63) |
| --- | ---: | ---: | ---: | ---: |
| DINOv2, parts when unsure | 41 / 45 | 64 / 67 | 57 / 63 | 50 / 58 |
| SigLIP2, padded | 40 / 46 | 53 / 64 | 54 / 61 | 45 / 58 |
| SigLIP2, stretched | 42 / 46 | 52 / 65 | 47 / 61 | 42 / 59 |

**Why DINOv2 stayed.** The rule set before the trial required a gain of at least five percentage points on small pieces (54 of 63 first), with at most one first place lost on each other set. Both versions missed the targets for small, large and half. Padded SigLIP2 won 6 small pictures and lost 11 against DINOv2 (two-sided exact McNemar p = 0.332). Stretched won 4 and lost 12 (p = 0.077). The sample gives little certainty about the difference on other photos. With all parts every time DINOv2 still got 50 small pieces first. With the shop's 0.65 rule both versions of SigLIP2 got 36.

**Empty rooms.** We paired each of the 126 half and small pictures with each of 39 empty rooms. The picture with a piece had a higher best score in 4,673 of 4,914 pairs for DINOv2, 4,863 for padded SigLIP2 and 4,828 for stretched. Both passed this comparison. But at the shop's 0.45 limit, both would have shown a match in all 39 empty rooms, against 3 for DINOv2. The right small product reached that limit in 63 of 63 pictures for both, against 38 for DINOv2. The scores would need fresh limits. The pairs reuse the same rooms.

**Time and memory in this trial.** On the laptop's RTX 3060, after five warm-ups per setting, we timed the same 30 half and 30 small composites. Times are median / 95th percentile in milliseconds. Memory is the highest sampled use by the process on the card.

| Model | Whole | 14 views one at a time | 14 in one batch | MiB, whole / one at a time / batch |
| --- | ---: | ---: | ---: | ---: |
| DINOv2 | 65 / 69 | 849 / 855 | 663 / 786 | 786 / 786 / 1328 |
| SigLIP2, padded | 53 / 57 | 672 / 685 | 596 / 612 | 1028 / 1028 / 1366 |
| SigLIP2, stretched | 51 / 54 | 668 / 680 | 578 / 594 | 1028 / 1028 / 1366 |

Both versions ran faster and fit on the card within the 1.5 second median target. We timed decoding from memory through the search and merging the views. Uploads, cold starts, the rest of the site and simultaneous traffic were outside this test. Two close wins for stretched SigLIP2 changed to losses in timing checks, one with serial views and one with the whole photo alone. All 60 batched winners matched the scoring run.

## Limits of this study

- **Few real phone photos.** Large, half and small are composites. They stand for the size of the piece and the clutter around it, not for a real camera, a real hand or a real lamp. The order of the ways can be trusted more than the percentages. The real photos above are too few to give a percentage, and most of their pieces are not in the shop. 20 to 30 photos of pieces that are in the shop, taken by the owner, are still to be tried.
- **Few photos.** With 46 shop photos, a difference of one or two is chance.
- **Chosen and measured on the same photos.** The line of 0.65 and both limits were read from these sets, so they will look a little better here than elsewhere.
- **"Kind" is the shop's category.** Two products of different categories can look alike to a customer.
- **Not tried:** a model made for shops (Trendyol's, whose licence allows only research), and training a model on the shop's own photos, for which 96 are too few.

## The decision

On 2026-12-28 the owner of the shop chose the whole photo with parts and no cutter. [ADR 0069](../../../decisions/0069-the-photo-search-looks-at-the-photo-whole-and-in-parts.md) records it. The code is in `ai-services/visual-search/app/core/`: `photo_views.py` has the preparation and the parts, `visual_search_service.py` the comparison. The study's scripts and photos are kept outside this public repository.
