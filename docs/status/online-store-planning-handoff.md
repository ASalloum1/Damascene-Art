# Online store and physical stores — planning handoff

Paused on 2026-11-09 on branch `codex/order-stock-policy`. Review baseline: `b139b3b1`. Resume the inventory discussion after the online-store decision. The policies below describe intended behavior; implementation is pending.

## Destination for the next Wayfinder session

Decide whether the online store should be a named store with its own stock and a fourth user role, an online-store manager with dedicated pages and responsibility for online customers. The proposed split gives physical store managers responsibility for their own shop and removes online customer communication from their duties. The central warehouse remains a distinct concept. The identity of the online stock owner, the fulfillment location, and who can act on online orders are decisions for the new session.

## Where the inventory discussion stopped

- [Ordering and inventory glossary](../../GLOSSARY.md).
- [Stock at confirmation and cancellation](../../decisions/0004-stock-at-order-confirmation.md). Carts reserve nothing. Checkout allocates every line together or leaves the cart and stock unchanged. Under the store model discussed so far, one manager claims a pre-shipment cancellation and confirms physical possession before stock is credited once. Revisit which manager is eligible if the online store becomes separate.
- [Location stock, transfers and physical returns](../../decisions/0005-location-stock-and-transfers.md). Warehouse and stores hold separate stock. Pending transfers reserve the sender's available units; the receiving manager counts the delivery and confirms the move. For a physical return the customer brings the piece to one store; inspection determines the receiving store's sellable quantity.
- Keep an electronic cancellation before shipment, a possible online return request after delivery, and the physical handover and inspection distinct. A simultaneous physical handover of one piece to two stores is outside the scenario. A separate online return-request workflow has not been agreed.
- Proposed only: a returns tab and a limited lookup by order number and product identifier against purchase-time details. The current order view reads the product name from the live catalog. The user has another identification idea to compare. Revisit intake, lookup permissions and eligibility for in-store returns of online purchases after deciding channel ownership.

## Architecture findings to revisit

| Finding | Evidence at the review baseline | Follow-up |
| --- | --- | --- |
| Order stock | Five units in a cart, two available at confirmation. Checkout succeeded with stock at zero; cancellation then raised stock to five. See [checkout](../../backend/app/Services/customers/CustomerPortalService.php) and [status changes](../../backend/app/Services/backoffice/BackofficeService.php). | Once the fulfillment location is decided, verify allocation and reversal for that location. |
| Cart totals | Add one unit at 80, change its catalog price to 60, remove the last unit. The empty cart retained a pre-discount subtotal of 20. See [line mutations](../../backend/app/Services/customers/ProductCartService.php) and [pricing](../../backend/app/Services/customers/CartPricingService.php). | Add a regression case for a price change. The expected subtotal for an empty cart is zero under either store model. |
| Shipping fees | The storefront and both backend order views contain matching shipping tariffs. See [checkout preview](../../frontend/customer-guest/src/pages/CheckoutPage.jsx) and the two backend files linked in the first row. | Revisit tariff ownership after the channel decision. This was duplication, with no observed price discrepancy. |

The review ran 17 existing Laravel tests (143 assertions) and two temporary in-memory checks (four assertions) documenting the stock and cart results. When Wayfinder concludes, revisit each finding against the chosen model, update affected decisions, and scope the remaining work.
