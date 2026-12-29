# 0070. One picture feature for every wish about a product, inside the custom order

- **Status:** Prepared for the switch with [ADR 0066](0066-the-new-customer-site.md); it is in force once the switch is merged
- **Date:** 2026-12-28
- **Decided by:** the owner, in [#402](https://github.com/ASalloum1/Damascene-Art/issues/402). That the words of a room picture stay out of the order, while the picture goes with it, was confirmed by the owner on 2026-12-29. It replaces that part of the decision of 2026-12-10 in [#231](https://github.com/ASalloum1/Damascene-Art/issues/231)

## Context

An image model can write a customer's name on a product in shell or by laser, and can change its wood or colour, starting from the shop's own photo ([the trials](../docs/academic/product-wish/README.md)). The first idea was a page "write your name in shell". The owner dropped it: every feature with a page of its own makes the site harder, and customers wish for more than names.

## Decision

- **No new page.** A custom order with one product of the shop has a button under the wish that shows the product as the customer described it. The product's page leads there with a third link. The assistant offers the same picture on a card in the conversation. The menu has an entry of its own, «منتج باسمك» ("With your name"), because nobody looks for a name on a box under "Custom order"; it opens the same page with the choice of the product open.
- **The customer writes, nobody chooses from a list.** One tested prompt takes the words as they are. Only the assistant's card has fields beside them: the name, the style of the letters, shell or laser.
- **The name is text all the way.** It is typed, shown beside the picture and sent with the order as text. Nobody reads it off the picture, which can misspell it.
- **The picture is approximate and says so.** It says that AI made it, and that the shop confirms whether the product can be made, and the price, before the customer pays. No price and no cart stand beside it.
- **It becomes the reference photo of the request,** which the shop already sees. The customer can take it off or choose another photo. It leaves the request when its product does. When the words changed after it was made, the review says so and names the words as what counts.
- **A picture of a room sells its product beside it.** There the product is as it is in the shop, so under the customer's words stand its row, with the price, and the button that puts it into the cart. The product is the one of that picture, which `GET /api/customers/scene/customer-edits` names (`product_id`), not the one chosen on the page since. A link leads to an order with a name or a change, and takes the picture along as the reference photo, for that product only. The words of the picture do not go along: they say where it stands, not what to change. Before, they became the description of the order ([#231](https://github.com/ASalloum1/Damascene-Art/issues/231)).
- **Every picture starts from the product's own photo** with all the wishes so far, never from the last picture.
- **One route, one limit.** It is a second purpose of `POST /api/customers/scene/customer-edit`. The five pictures a day are shared with the pictures of a room ([ADR 0026](0026-scene-generation-model-limits-and-sizes.md)), and so are the model, the times and the protection against paying twice.
- **A picture that is being made belongs to no page.** `src/picture/making.ts` keeps it, so the customer can go on with the request, leave the page or load it again, and gets the picture they already used one of their five for. One is made at a time.

## Consequences

- A request that is sent before its picture is ready goes without it, or with the picture before it. The review says which. Waiting would hold back a request that is complete in words.
- Another picture costs one of the five, also with the same words. Only a second press while the first is being made costs nothing.
- A description that was typed for a product is kept when the same address is opened again in the same tab. Before, it began empty.
- The picture shows a wish, not what the workshop can make. The staff answer that with the quote.

## Alternatives rejected

- **A page for names only.** One wish out of many, and a second page that does the same.
- **Making the picture without a press,** when the customer stops typing. It would spend their five pictures, and our money, on half-written wishes.
- **A chain of questions in the conversation.** Each answer of the assistant takes 4 to 8 seconds. One card holds all of them, filled in with what the customer has said.
- **Changing the last picture instead of the product's photo.** In the trial, "larger" was ignored that way.
