# 0056. Sold-out products have their own shop section and lead to a custom order

- **Status:** Accepted
- **Date:** 2026-12-22, with the two layouts picked on 2026-12-23
- **Decided by:** the owner, on #375

## Context

[ADR 0041](0041-shop-branch-visibility.md) and [the shop specification](https://github.com/ASalloum1/Damascene-Art/issues/336) (story 3, and the rule against an «available only» filter) left sold-out products out of the shop, with no way to list them. Their pages opened by link, with a price and a disabled purchase button. Most pieces are handmade, so the workshop can make one like a piece that sold out.

## Decision

- **«غير متوفر حالياً»** is a product customers can see (its category is active and it is not hidden online) with no available online stock. It uses the existing calculation ([ADR 0006](0006-location-stock-and-online-manager.md)); there is no second one.
- **The shop's default does not change:** available products only, also after clearing the filters. A button under the filters opens the sold-out products as their own section, never mixed with the available ones. Clearing the filters inside the section stays in it, and the same button leads back. This replaces the #336 rule above. The branch and stock parameters of old links are still dropped (ADR 0041).
- **No price anywhere.** The price of a sold-out product promises nothing about one made later, so its card, page, wishlist entry, visual search result and custom order line show none. The price range and the price orders do not apply to the section.
- **Its page** keeps the images, name, description and reviews, says «غير متوفر», and offers one action in one box with the sentence that explains it: a custom order with the product already on the first line. It offers no quantity, cart or wishlist. The custom order's sign-in rules do not change. If the product does not load there, the form says so and offers a retry, and the customer can pick another product or describe one.
- **The cart and checkout** keep a line that sells out, without its price (the owner's choice, 2026-12-23), and say it is «غير متوفر حالياً». Because the customer cannot see the price, the subtotal, discount and total leave the line out. The order still waits until the customer removes it. Checkout says so and links to two other ways (the owner, 2026-12-23): a separate custom order with those products in the cart's quantities, or contacting the store to receive everything together. A product staff hid or deleted during the order is named too, but only the store contact is offered for it, because the custom order cannot load it.
- **The wishlist** keeps a saved product that sells out until the customer removes it.
- **Staff** receive an ordinary custom order.

The storefront hides the price, and the public API still sends it (the owner, 2026-12-23). The same product objects serve available and sold-out products, and a price that was public until the last piece sold is not a secret.

## Alternatives rejected

- **An «availability» choice at the top of the filters, or a switch after them.** The owner saw all three as prototypes and picked the button.
- **List sold-out products among the available ones with a label.** Customers would meet products they cannot buy while looking for ones they can. This was the FR-001 rule that ADR 0041 ended.
- **A back-in-stock alert.** Out of scope: many pieces never come back, and the custom order answers the customer now.
- **Show the last price as a guide.** The customer would read it as a quote.

## Consequences

- `GET /customers/search` and `GET /customers/categories` take `sold_out=1` ([API](../docs/api.md#get-customerssearch)); without it both answer as before.
- The cart totals the API returns leave sold-out lines out. If the stock came back before the order, the customer would be charged a price the page never showed. So a price review token given while a line was sold out approves no order, and the storefront does not send an order whose summary shows such a line. Checkout without a token still relies on that storefront check.
- The home page, similar products and the chatbot's recommendations keep to available products.
