# 0041. Keep the supplying branch internal when customers browse the shop

Accepted on 2026-12-17 during the owner's review of the [shop filters](https://github.com/ASalloum1/Damascene-Art/issues/322).

Customers browse one online assortment. The supplying branch is an internal fulfilment decision. The shop must neither identify that branch nor let customers filter the catalog by it. Existing shop links lose the branch parameter and retain the other filters. Customers can still filter by online availability.

This supersedes the customer branch picker in [the category specification](https://github.com/ASalloum1/Damascene-Art/issues/320) and its filter ticket. Even a picker based on actual stock would disclose which branches supply a product. Keep branch stock calculations, staff filters and internal allocation rules unchanged.

The prototype covers the shop interface and its requests. Implementation must also prevent the public catalog API from disclosing the supplying branch through fields, search or filtering.
