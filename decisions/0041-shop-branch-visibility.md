# 0041. Keep the supplying branch internal when customers browse the shop

Accepted on 2026-12-17 during the owner's review of the [shop filters](https://github.com/ASalloum1/Damascene-Art/issues/322).

Customers browse one online assortment. The supplying branch is an internal fulfilment decision. The shop must neither identify that branch nor let customers filter the catalog by it.

The shop lists only products with positive online availability so customers can buy every listed item. Apply this rule before pagination, including after clearing the filters. Existing shop links drop the branch and stock parameters and retain the other filters. This replaces the earlier [FR-001](../docs/requirements/functional-requirements.md) rule that kept sold-out products in the listing with an unavailable label. Amended on 2026-12-22 by [ADR 0056](0056-sold-out-products-stay-visible.md): customers can choose to see the sold-out products by themselves; the default does not change.

This supersedes the customer branch picker in [the category specification](https://github.com/ASalloum1/Damascene-Art/issues/320) and its filter ticket. Even a picker based on actual stock would disclose which branches supply a product. Keep branch stock calculations, staff filters and internal allocation rules unchanged.

The prototype covers the shop interface and its requests. Implementation must also prevent the public catalog API from disclosing the supplying branch through fields, search or filtering.

## Shop links to a category customers cannot see

Added on 2026-12-20 during [the shop implementation](https://github.com/ASalloum1/Damascene-Art/issues/336). The owner chose one behaviour for every such category.

A shop link such as `/shop?category=5` can name a category that is inactive, deleted or sold out. The shop stays open, keeps the filter, names it «تصنيف غير متاح» and offers the button that clears the filters. A sold-out category returns when its stock does, so "page not found" would be wrong for it, and telling customers which of the three cases applies gains them nothing.

This settles how the #336 reference to [#320's link rules](https://github.com/ASalloum1/Damascene-Art/issues/320) applies to the shop. The category page `/categories/{id}` keeps #320's rule: an inactive or deleted category shows "page not found".

## A customer's orders

Added on 2026-12-27 during [#419](https://github.com/ASalloum1/Damascene-Art/issues/419), with the owner's approval. The answers about a customer's own cart and orders do not name the supplying branch either. Each order line listed its allocations with the branch's number and name, which no page showed. Staff answers keep them.
