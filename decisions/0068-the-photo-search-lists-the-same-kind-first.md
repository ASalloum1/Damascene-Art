# 0068. The photo search lists the products of the same kind first

- **Status:** Prepared for the switch with [ADR 0066](0066-the-new-customer-site.md); it is in force once the switch is merged
- **Date:** 2026-12-28
- **Decided by:** the owner, in [#402](https://github.com/ASalloum1/Damascene-Art/issues/402)

## Context

The visual-search service compares pictures as a whole. A photo of the octagonal tray found that tray first, and then three boxes with a similar pattern before the next tray. The numbers were right, but a customer who photographs a tray looks for a tray.

## Decision

- **The closest product stays first. Then come the products of its kind, then the rest**, each part with the closest first. The page puts «من النوع نفسه» and «منتجات قريبة أخرى» above the two parts, and a part without products has no heading. The percentages stay the true ones. The search window has room for four, so there the order says enough.
- **The kind is the first word of the category's Arabic name** (`App\Support\ProductKind`): «صواني صدف» and «صواني موزاييك» are both «صواني». It is read from the name each time, so a renamed category counts at once and the staff has no new field to fill in.
- **Below 0.6 the closest product tells no kind.** Then the rest follows by closeness alone, under one heading. [ADR 0069](0069-the-photo-search-looks-at-the-photo-whole-and-in-parts.md) has the numbers behind 0.6.
- **Laravel orders, before the pages are cut** (`CustomerVisualSearchService::search`), and each result says its `group`. «منتجات مشابهة» on a product's page keeps its own ranking ([ADR 0032](0032-similar-products-by-photo-shape.md)).

On 134 altered photos of the catalog, the share of the same kind among the next five results went from 89% to 100%.

## Consequences

- Two categories whose names begin with the same word are one kind, also when their products differ: «طاولات زهر» and «طاولات خشب» are both «طاولات». Another first word in the name of one of them parts them.

## Alternatives rejected

- **A field for the kind in the staff panels.** One more thing to fill in for every category, and to forget.
- **Only the products of the same kind.** The customer may look for the pattern, not for the tray.
