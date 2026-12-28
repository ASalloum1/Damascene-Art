# 0068. The photo search lists the closest products, then the others of the same kind

- **Status:** Prepared for the switch with [ADR 0066](0066-the-new-customer-site.md); it is in force once the switch is merged
- **Date:** 2026-12-28, the order changed again on the same day (below)
- **Decided by:** the owner decided the order, close products first and then the same kind ([#402](https://github.com/ASalloum1/Damascene-Art/issues/402)). The three close products, the at least two of the kind and what is left out were chosen from the measurements when it was built

## Context

The visual-search service compares pictures as a whole. A photo of the octagonal tray found that tray first, and then three boxes with a similar pattern before the next tray. The numbers were right, but a customer who photographs a tray looks for a tray. So the owner first had the whole kind listed right after the closest product.

Then the search itself became better ([ADR 0069](0069-the-photo-search-looks-at-the-photo-whole-and-in-parts.md)), and the products closest to a tray are now mostly trays by themselves. The owner decided that the close products come first again, and after them the products of the same kind.

## Decision

- **Three groups, each with the closest first:**
  1. «الأقرب إلى صورتك»: the closest product.
  2. «منتجات قريبة»: the three next closest, whatever their kind.
  3. «من النوع نفسه»: the other products of the closest one's kind.
- **What is left is not listed**: products of another kind that are not among the first four. The owner has not been asked about this part yet. The other way is the fourth group under the alternatives.
- **A group of the kind needs at least two products.** With one or none, all the matches follow under «منتجات قريبة» by closeness alone, and nothing is left out.
- **Below 0.6 the closest product tells no kind.** Then everything follows by closeness alone too. [ADR 0069](0069-the-photo-search-looks-at-the-photo-whole-and-in-parts.md) has the numbers behind 0.6.
- **The kind is the first word of the category's Arabic name** (`App\Support\ProductKind`): «صواني صدف» and «صواني موزاييك» are both «صواني». It is read from the name each time, so a renamed category counts at once and the staff has no new field to fill in.
- **Laravel orders, before the pages are cut** (`CustomerVisualSearchService::search`), and each result says its `group`. The percentages stay the true ones. The search window has room for four, which are the first two groups. «منتجات مشابهة» on a product's page keeps its own ranking ([ADR 0032](0032-similar-products-by-photo-shape.md)).

**Why three.** In all four sets of [the study](../docs/academic/photo-search/README.md#the-order-of-the-results), 208 of the 209 right products that were listed stood among the first four by closeness; the other one stood at place 15. On the shop's own photos 86% of the products at the fourth place are of the photo's kind, and 67% at the fifth. A longer second group finds no right product more.

## Consequences

- On the shop's 46 photos the right product stands where it stood with the kind first. In 2 of the 46 lists one of the first four products is another one.
- The customer who looks for a pattern and not for a kind finds other kinds only among the first four products, unless the kind has too few products for a group.
- Two categories whose names begin with the same word are one kind, also when their products differ: «طاولات زهر» and «طاولات خشب» are both «طاولات». Another first word in the name of one of them parts them.

## Alternatives rejected

- **The kind right after the closest product**, the order of the morning. It put a less similar tray before a more similar box.
- **A fourth group for the rest**, so that nothing is left out. For the shop's 46 photos it would hold 85 products of other kinds in 26 lists, the right one never among them.
- **A field for the kind in the staff panels.** One more thing to fill in for every category, and to forget.
- **Only the products of the same kind.** The customer may look for the pattern, not for the tray.
