# Damascene Junior API

Postman-friendly reference for the current Laravel API in `backend/`.

For the exact list of routes, with their fields, answers and refusals, open the [API reference page](../backend/README.md#api-reference-page), which is made from the code. This file adds the explanations and rules that the code does not say; its examples may leave out fields. It also includes a frontend integration comment for every endpoint so the customer site, admin panel, physical store-manager dashboard, and online-manager dashboard can wire against the same source of truth.

## Base URL

Use one of these in Postman:

- Local: `http://127.0.0.1:8000/api`
- Variable form: `{{base_url}}`

Recommended Postman environment variables:

| Variable | Example value |
| --- | --- |
| `base_url` | `http://127.0.0.1:8000/api` |
| `customer_email` | `customer@example.com` |
| `customer_password` | `password123` |
| `admin_email` | `admin@example.com` |
| `admin_password` | `password123` |

## Common Headers

For all JSON endpoints:

```http
Accept: application/json
Content-Type: application/json
```

For browser protected endpoints, use the matching portal cookie session. Do not send an `Authorization` header. Mutations also require the matching CSRF header:

```http
Cookie: <customer or staff session cookie>
X-XSRF-TOKEN: <URL-decoded matching XSRF cookie>
```

Customer and staff browsers use separate session and CSRF cookies. First call
`GET /sanctum/customers/csrf-cookie` or `GET /sanctum/staff/csrf-cookie`, then
log in through the matching portal route. Keep the cookie jar enabled. Browser
API requests use relative paths through the same-origin gateway or Vite proxy;
direct cross-origin browser API access is unsupported. Scan personal-access
tokens remain a separate credential for endpoints whose contract explicitly
accepts them.

## Common Response Shapes

Successful responses usually look like this:

```json
{
  "message": "Human readable message",
  "data": {}
}
```

Validation errors use HTTP `422`:

```json
{
  "message": "Validation failed.",
  "errors": {
    "field_name": [
      "Validation message"
    ]
  }
}
```

Unexpected server errors usually use HTTP `500`:

```json
{
  "message": "Unable to ... right now."
}
```

## Auth Notes

- Customer-only endpoints require the customer session from `/customers/login` and a user with `type = customers`.
- Admin, physical store-manager, and online-manager endpoints require the staff session from `/staff/login` and the matching actor type.
- Physical store-manager sessions require an assigned physical store; online-manager sessions require assignment to the unique Online store.
- Login sets scoped cookies and returns the signed-in user; it does not return a browser Bearer token.
- The `password` field is hidden on the `user` model in API responses.

## Realtime: fulfillment task messages

Staff pages follow fulfillment task messages on the grant-scoped private channel `fulfillment-messages.{channelKey}` ([ADR 0015](../decisions/0015-realtime-reverb-broadcasting.md)), where `channelKey` is the `broadcast_channel_key` from `/staff/login` or `/staff/me`. Authorize it with `POST /staff/broadcasting/auth`; the key must belong to the current staff session, and the actor must be an Admin, the Online store manager, or a branch manager with an assigned store (`403` otherwise).

Every new message on a task, whichever route saved it (`/staff/fulfillment-messages/{allocation}/messages`, the branch or warehouse task card, or the online order page), sends `fulfillment.message.sent` to the sessions of every Admin, the Online store manager, and the manager of the task's branch. The payload carries ids only, `{ "allocation_id": 12, "message_id": 40 }`; the page reloads `GET /staff/fulfillment-messages` for the text, so each viewer still sees only the tasks the API allows. A failed broadcast is logged and never undoes the saved message.

## Realtime: fulfillment status

The branch task cards, the Admin warehouse view and the online order page follow fulfillment status changes on the grant-scoped private channel `fulfillment-status.{channelKey}` (#243, owner decision 16.19). Authorization is the same as for `fulfillment-messages.{channelKey}`: an Admin, the Online store manager, or a branch manager with an assigned store, each with its own session's key (`403` otherwise).

A hand-off or shortage report on a task, a receipt or replacement on the online order page, cancelling, shipping, delivering or refusing the order (the Admin's «تم التسليم» included), receiving its refused parcel, and a branch return visit accepting any units each send `fulfillment.status.changed` after the change commits, to the sessions of every Admin, the Online store manager, and the managers of the branches with a task on the order. For an accepted return on a legacy order without tasks, only Admin sessions receive the update. The payload carries the order id only, `{ "order_id": 42 }`; each page reloads its own list through the API, which applies its permissions, and also reloads whenever its channel subscription is (re)established. A failed broadcast is logged and never undoes the change.

## Quick Postman Flow

1. Register a customer with `POST {{base_url}}/customers/register`, then activate the account from the emailed link ([where emails go](../backend/README.md#emails)).
2. Call `GET /sanctum/customers/csrf-cookie`, then `POST {{base_url}}/customers/login`; keep the returned cookies in Postman's cookie jar.
3. For a protected mutation, URL-decode the matching `XSRF-CUSTOMER` or `XSRF-STAFF` cookie into `X-XSRF-TOKEN`.
4. For staff tests, create the account as an admin, bootstrap `/sanctum/staff/csrf-cookie`, and log in through `/staff/login`. Do not reuse customer cookies for staff routes.

## Frontend Integration Map

Each endpoint below includes the intended integration comment for the website or dashboard that should call it.

### Auth + Shared

| Method | Path | Integration note |
| --- | --- | --- |
| `POST` | `/customers/login` | Customer portal sign-in; establishes the customer cookie session. |
| `GET` | `/customers/sign-in-options` | The sign-in and register pages ask whether to show «الدخول عبر Google». |
| `POST` | `/customers/google/start` | That button. The whole page then goes to the address in the answer. |
| `POST` | `/customers/google/verify` | The `/login/google` page, when Google sends the customer back. |
| `POST` | `/customers/google/login` | The same page, right after `verify`, and again with the password when the answer asks for it; establishes the customer cookie session. |
| `POST` | `/staff/login` | Shared staff sign-in; establishes the separate staff cookie session. |
| `GET` | `/customers/me` | Customer session bootstrap and identity check. |
| `GET` | `/staff/me` | Staff session bootstrap and identity check. |
| `POST` | `/customers/register` | Customer registration page. Leads to `/check-email`: the account opens from the emailed link, then signs in through `/customers/login`. |
| `POST` | `/customers/activation-link` | «إرسال رابط جديد» on the sign-in, `/check-email` and `/activate` pages. |
| `POST` | `/customers/activation` | The `/activate` page sends the token of the emailed link. |
| `POST` | `/customers/password-reset-link` | «نسيت كلمة المرور؟» on the sign-in page opens `/forgot-password`, which asks for the link. |
| `POST` | `/customers/password-reset/check` | The `/reset-password` page asks when it opens whether its link still works. |
| `POST` | `/customers/password-reset` | The `/reset-password` page saves the new password, then leads to `/login`. |
| `POST` | `/customers/email-confirmation` | The `/confirm-email` page sends the token of the link to a customer's new email. |
| `POST` | `/chat` | Customer site chat window (`src/assistant/chat.ts`, `send`). Open to guests, rate-limited. |
| `POST` | `/customers/chat` | The same chat for a signed-in customer, who can also ask about their own orders. |
| `GET` | `/chat/health` | Readiness probe for operators and monitoring; the customer drawer shows its "service down" banner after three consecutive failed messages without calling it (ADR 0025). |
| `GET` | `/customers/scene/themes` | Customer scene editor; requires a customer session. |
| `GET` | `/staff/scene/themes` | Marketing scene pages; requires a staff session. |
| `POST` | `/staff/profile/photo` | Staff profile page of the three roles: upload or replace the photo. |
| `DELETE` | `/staff/profile/photo` | Staff profile page: remove the photo. |
| `GET` | `/staff/sessions` | Staff profile page: the devices the account is signed in on. |
| `DELETE` | `/staff/sessions/others` | Staff profile page: sign out every device but this one. |
| `GET` | `/staff/scene/allowance` | Every page that generates a marketing picture: how many are left of the 24 hours. Requires a staff session. |
| `POST` | `/staff/scene/marketing` | Admin or online-manager marketing editor, and add-window scene drafts (admin, online manager, store manager); requires the staff session and an allowed actor type. |
| `POST` | `/staff/scene/marketing/{draft}/save` | Approve and publish a marketing draft created by the same admin or online manager. |
| `POST` | `/customers/scene/customer-edit` | A picture of a product: in the customer's room (`src/room/scenes.ts`, `makeScene`), or as they wish it (`src/picture/making.ts`). Customer session, rate-limited. |
| `GET` | `/customers/scene/customer-edits` | The customer's last 3 saved pictures whose image still exists: of a room, or with `purpose=wish` of a product as they wished it. Customer session. |
| `POST` | `/customers/scene/customer-edit/{id}/used-in-order` | Customer scene editor hand-off. Customer session and scene ownership required. |

### Admin

| Method | Path | Integration note |
| --- | --- | --- |
| `GET` | `/admin/tables` | Internal developer/admin database inspector. Local environment only; not intended for the public website UI. |
| `POST` | `/admin/tables` | Internal developer/admin schema helper. Local environment only; not intended for normal website flows. |
| `POST` | `/admin/insert` | Internal developer/admin seed helper. Local environment only; not intended for normal website flows. |
| `POST` | `/admin/store-managers` | Admin staff management page when creating a new store manager account. |
| `GET` | `/admin/dashboard` | Admin intervention queues, channel/site sales, treasury balances, and branch receivables. |
| `GET` | `/admin/analytics` | Admin analytics page with monthly revenue, order status charts, and activity timeline. |
| `GET` | `/admin/financials` | Admin finance page with transaction list, revenue totals, refunds, and payment overview. |
| `GET` | `/admin/reports/financial?from=YYYY-MM-DD&to=YYYY-MM-DD&store_id=...` | Financial report with sales by channel, actual refund dates, receivables, settlements, and paid expenses. Admin-only `top_products` ranks up to 10 products by units sold across the included online and POS sales for the selected period and store. |
| `GET` | `/admin/treasury?date=YYYY-MM-DD&store_id=...` | Daily cash statement for one site, or all active sites when `store_id` is omitted. |
| `GET` | `/admin/treasury/management` | Four active store cash treasuries, management balance, management ledger, and spending totals. |
| `POST` | `/admin/treasury/spending` | Record a categorized management treasury payment with an expected balance and idempotency key. |
| `POST` | `/admin/treasury/deposits` | Record a noted direct cash deposit into the management treasury. |
| `POST` | `/admin/treasury/funding` | Atomically move management cash to an active physical-store or online COD treasury and notify its manager. |
| `POST` | `/admin/treasury/variance-adjustments` | Close the latest cash count's variance with a reasoned site-treasury adjustment and notify the site manager. |
| `POST` | `/admin/treasury/reversals` | Post a reasoned reversal of one treasury operation while keeping the original in history, and notify the affected site manager. |
| `GET` | `/admin/treasury/counts?from=YYYY-MM-DD&to=YYYY-MM-DD&store_id=...` | Cash-count audit history with optional date and site filters. |
| `GET` | `/admin/treasury/counts/{count}` | Detail for a saved cash count, including the counted and calculated amounts, actor, site, and variance. |
| `GET` | `/admin/expenses-vendors` | Admin cross-store ledger review and branch filter for expenses, vendor invoices, payments, notes, discounts, and treasury movements. |
| `PATCH` | `/admin/expenses-vendors/expenses/{expense}/correction` | Correct a store expense with a reason. Only a linked courier expense accepts zero to void it. |
| `PATCH` | `/admin/refused-parcels/{refusal}/courier-payment` | Correct a received parcel’s recorded courier payment, including changes to or from zero. |
| `PATCH` | `/admin/expenses-vendors/vendor-payments/{payment}/correction` | Admin correction form for a vendor payment; records before/after values and reason while updating its original treasury movement. |
| `PATCH` | `/admin/expenses-vendors/vendor-discounts/{discount}/correction` | Admin correction form for a vendor invoice discount; records before/after values and reason without a treasury movement. |
| `PATCH` | `/admin/expenses-vendors/vendor-notes/{note}/correction` | Admin correction form for a vendor invoice note; records before/after text and reason. |
| `GET` | `/admin/users` | Admin user management list with search and filters. |
| `POST` | `/admin/users` | Admin create-user modal or full user creation form. |
| `GET` | `/admin/users/{user}` | Admin user details drawer or edit page. |
| `GET` | `/admin/users/{user}/disable-impact` | The question before an account is disabled. |
| `PUT` | `/admin/users/{user}` | Admin user edit form submit. |
| `POST` | `/admin/users/{user}/status` | Admin quick activate/disable action in user tables. |
| `POST` | `/admin/users/{user}/reset-password` | Admin reset-password action for support cases. |
| `GET` | `/admin/stores` | Admin stores list page. |
| `POST` | `/admin/stores` | Admin create-store form. |
| `GET` | `/admin/stores/{store}` | Admin store details page or side panel. |
| `PUT` | `/admin/stores/{store}` | Admin store edit form. |
| `POST` | `/admin/stores/{store}/status` | Admin store status toggle in the stores list. |
| `GET` | `/admin/warehouse-allowances` | Admin warehouse stock page listing physical warehouse quantities and what is offered online. |
| `PUT` | `/admin/warehouse-allowances` | Admin sets several online grants at once; each is saved or rejected on its own. |
| `PUT` | `/admin/warehouse-allowances/{product}` | Admin sets how many units of a product the warehouse offers online now, bounded by available warehouse stock. |
| `GET` | `/admin/transfers` | Admin transfer console with all transfer history and location balances. |
| `GET` | `/admin/transfers/finished` | Finished transfers in pages, for the admin's transfers tab. |
| `POST` | `/admin/transfers` | Admin creates a transfer between any two active locations; a branch sender still confirms shipment. |
| `POST` | `/admin/transfers/{transfer}/ship` | Admin confirms shipment only when the central warehouse is the sender. |
| `POST` | `/admin/transfers/{transfer}/receipt` | Admin confirms counted receipt only when the central warehouse is the destination. |
| `POST` | `/admin/transfers/{transfer}/report-found` | Admin reports found stock when the central warehouse is the sender. |
| `POST` | `/admin/transfers/{transfer}/resolve-found` | Admin approves release of a shortage quantity reported found at its sender. |
| `POST` | `/admin/transfers/{transfer}/resolve-lost` | Admin records a lost shortage quantity and its reason. |
| `POST` | `/admin/transfers/{transfer}/cancel` | Admin cancels a transfer still awaiting its sender; a restock allocation reopens its line. |
| `GET` | `/admin/products` | Admin catalog products page with search, category, store, and status filters. |
| `GET` | `/admin/product-requests` | Admin review queue for additions, card edits, and grouped restock requests with persisted line and transfer history. |
| `GET` | `/admin/product-requests/restock/{productRequest}/comparison?days=7\|30\|90` | Item-specific balances and sales for active locations; defaults to 30 days. |
| `POST` | `/admin/product-requests/restock/{productRequest}/allocations` | Create an idempotent transfer linked to one restock line and source location. |
| `POST` | `/admin/product-requests/restock/{productRequest}/awaiting-purchase` | Record that a restock line is awaiting purchase. |
| `POST` | `/admin/product-requests/restock/{productRequest}/reopen` | Reopen an awaiting-purchase line. |
| `POST` | `/admin/product-requests/restock/{productRequest}/complete` | Explicitly complete a partially fulfilled manager-estimate line. |
| `POST` | `/admin/product-requests/restock/{productRequest}/close` | Close an unfulfilled remainder with an optional requester-visible reason. |
| `POST` | `/admin/products` | Admin create-product form. Optional `name_en`, the English name, at most 70 characters in Latin letters, digits 0-9 and a name's punctuation ([ADR 0038](../decisions/0038-product-names-in-the-interface-language.md)). |
| `GET` | `/admin/products/{product}` | Admin product details view. |
| `PUT` | `/admin/products/{product}` | Admin product edit form («تعديل المنتج وصوره»). Optional `name_en`, at most 70 characters in Latin letters, digits 0-9 and a name's punctuation; an empty value removes it, and the queue then translates the Arabic name ([ADR 0038](../decisions/0038-product-names-in-the-interface-language.md)). The product's JSON returns the staff's `name_en`. |
| `DELETE` | `/admin/products/{product}` | Admin delete-product action. |
| `POST` | `/admin/products/{product}/status` | Admin quick product visibility/stock state action. |
| `GET` | `/admin/orders` | Admin order list page with search, payment, and status filtering. |
| `GET` | `/admin/orders/{order}` | Admin order details page. |
| `POST` | `/admin/orders/{order}/status` | Admin order processing workflow buttons. |
| `GET` | `/admin/coupons` | Admin coupons list page. |
| `GET` | `/admin/coupons/customers` | Active customers to choose the one owner of a VIP coupon. |
| `POST` | `/admin/coupons` | Admin create coupon flow for public or VIP customers. |
| `PUT` | `/admin/coupons/{audience}/{coupon}` | Admin coupon edit form. |
| `DELETE` | `/admin/coupons/{audience}/{coupon}` | Admin coupon delete action. |
| `GET` | `/admin/messages` | Admin inbox for contact-us messages. |
| `POST` | `/admin/messages/{kind}/{message}/status` | Admin reply/close workflow for contact-us messages. |
| `GET` | `/admin/special-requests` | The board of custom orders and wholesale requests (spec #245). |
| `GET` | `/admin/special-requests/{specialOrder}` | One request, as a notification opens it. |
| `PATCH` | `/admin/special-requests/{specialOrder}/read` | Mark a request read or unread. |
| `GET` | `/admin/special-requests/{specialOrder}/pictures/{kind}` | A picture of a restoration request, for an `<img>` on the same origin. |
| `GET` | `/admin/reviews` | Admin review moderation page, with the status customers see, the 72-hour deadline and each review's emotion analysis. |
| `POST` | `/admin/reviews/{source}/{review}/status` | Publish, or hide for a listed reason, a product review or store rating. |
| `POST` | `/admin/reviews/{source}/{review}/reply` | Queue a private email reply to the customer who wrote the review. |
| `POST` | `/admin/reviews/{source}/{review}/public-reply` | The store's public reply shown under the review. |
| `DELETE` | `/admin/reviews/{source}/{review}/public-reply` | Remove the store's public reply. |
| `GET` | `/admin/reviews/{source}/{review}/events` | Decision log: who hid, published or replied, when and why. |
| `GET` | `/admin/notifications` | Admin bell dropdown or notifications page. |
| `POST` | `/admin/notifications/{notification}/read` | Admin mark-one-notification-as-read action. |
| `POST` | `/admin/notifications/read-all` | Admin mark-all-notifications-as-read action. |
| `GET` | `/admin/profile` | Admin profile/settings page load. |
| `PUT` | `/admin/profile` | Admin profile/settings form save. |
| `PUT` | `/admin/profile/password` | Admin password change form submit. |

### Customer Public

| Method | Path | Integration note |
| --- | --- | --- |
| `GET` | `/customers/branches` | Guest and customer branch directory and map pins. |
| `GET` | `/customers/categories` | Homepage category grid, navbar category list, and guest browsing entry points. |
| `GET` | `/customers/products` | Custom and wholesale request picker. Visible products may have zero available online stock. |
| `POST` | `/customers/products/details` | Product details page initial load. |
| `POST` | `/customers/products/by-category` | Legacy category-specific listings and home sections that still post category ids. |
| `GET` | `/customers/search` | Shop, search results and home featured products. Returns the full matching assortment available online. |
| `GET` | `/customers/categories/{category}/products` | Dedicated category page with SEO-friendly category route. |
| `GET` | `/customers/products/{product}/similar` | Product page «منتجات مشابهة»: up to four in-stock products (FR-021), those whose photos look most like this one first once the queue has ranked them, then the same category (skipped for a product with no category) and the closest price within 20% ([ADR 0032](../decisions/0032-similar-products-by-photo-shape.md)). |
| `GET` | `/customers/products/{product}/reviews` | Product page reviews and the summary the header shows. |
| `GET` | `/customers/store-feedback/highlights` | Home page testimonials from published store ratings. |

Customers browse one online assortment and never see or choose the branch that supplies a product ([ADR 0041](../decisions/0041-shop-branch-visibility.md)). The catalog responses above carry no branch name, branch id or per-source balance, nested fields included (a category has no `store_id`, a product no `store`). Search matches product and category names only ([ADR 0062](../decisions/0062-product-search-with-meilisearch.md)), and a `store` or `store_id` query parameter is ignored: the response is the same with a valid id, an unknown id or none.

### Customer Protected

| Method | Path | Integration note |
| --- | --- | --- |
| `GET` | `/customers/account` | Customer account dashboard summary page with stats and recent orders. |
| `GET` | `/customers/profile` | Customer profile/settings page load. |
| `PUT` | `/customers/profile` | Customer profile/settings form save, and «إرسال رابط جديد» for a new email that waits. |
| `DELETE` | `/customers/profile/pending-email` | «إلغاء التغيير» for a new email that waits. |
| `PUT` | `/customers/profile/password` | Customer password change form submit. |
| `POST` | `/customers/profile/password-link` | «إنشاء كلمة مرور» on «حسابي» for a customer who came with Google and has no password. |
| `POST` | `/customers/profile/photo` | Customer profile photo upload or replace on «حسابي». |
| `DELETE` | `/customers/profile/photo` | Customer profile photo removal on «حسابي». |
| `POST` | `/customers/profile/photo/google` | The open page fetches the picture of a customer who came with Google, while `google_picture_waiting` is true. |
| `GET` | `/customers/cart-summary` | Cart badge, mini-cart, checkout totals, and order summary sidebar. |
| `POST` | `/customers/checkout/quote` | Check a saved delivery address and retrieve the current merchandise total. |
| `GET` | `/customers/orders` | Full order-history page. |
| `GET` | `/customers/orders/latest` | Customer homepage/account “last orders” card like the recent-orders widget in the design. |
| `GET` | `/customers/orders/{cart}` | Order details page or order confirmation details lookup. |
| `POST` | `/customers/orders/{cart}/invoice` | «إعادة إرسال الفاتورة» in order details: emails the order's invoice again. |
| `POST` | `/customers/orders/{cart}/return-requests` | Optional customer request for selected units of a delivered order; records intent only. |
| `GET` | `/customers/orders/{cart}/tracking` | Legacy access to the timeline shown on the order card and in order details. |
| `POST` | `/customers/checkout` | Checkout page submit action that converts the in-progress cart into an order. |
| `GET` | `/customers/carts/in-progres` | Cart page initial load. |
| `GET` | `/customers/carts/rate-feedbacks` | The signed-in customer's own order ratings (legacy columns on the order). |
| `GET` | `/customers/reviews/mine` | «تقييماتي»: the customer's product reviews and store ratings with their status. |
| `GET` | `/customers/products/{product}/reviews/mine` | Product page form: whether the customer may review and their current review. |
| `POST` | `/customers/products/{product}/reviews` | Send or edit the customer's review of a product they received. |
| `GET` | `/customers/store-feedback/pending` | The newest received order still waiting for a store rating. |
| `POST` | `/customers/store-feedback` | Rate the store once for a received order. |
| `POST` | `/customers/carts/apply-coupon` | Coupon field on the cart page or checkout step. |
| `POST` | `/customers/carts/remove-coupon` | «إزالة» beside the applied coupon on the cart page. |
| `GET` | `/customers/addresses` | Address book page and checkout saved-address selector. |
| `POST` | `/customers/addresses` | Add-address modal or address book form. |
| `POST` | `/customers/addresses/delete` | Delete-address action in account or checkout. |
| `PUT` | `/customers/addresses/{address}` | «حفظ التعديل» in an open address card in «عناويني». |
| `GET` | `/customers/wish-lists` | Wishlist page load, and once per signed-in customer for the saved state of every product card heart and the product page button. |
| `POST` | `/customers/wish-lists` | Heart on product cards and the product page button, when the product is not saved. |
| `DELETE` | `/customers/wish-lists/{wishList}` | Remove button on the wishlist page, and the heart or product page button of a saved product. |
| `POST` | `/customers/product-carts` | Add-to-cart button on product cards and product details page. |
| `POST` | `/customers/product-carts/delete` | Remove-line-item action on the cart page. |
| `POST` | `/customers/product-carts/plus-one` | Cart page quantity increment control. |
| `POST` | `/customers/product-carts/minus-one` | Cart page quantity decrement control. |
| `POST` | `/customers/contact-us` | Logged-in customer contact page. |
| `GET` | `/customers/special-orders` | «طلباتي»: the block of custom orders and wholesale requests. |
| `GET` | `/customers/special-orders/{specialOrder}` | One of the customer's own requests. «طلباتي» shows each request as a row from the list and has no details page (owner, 13 Dec 2026). |
| `POST` | `/customers/special-orders` | The stepped form: a custom order («طلب مخصص») or a wholesale request («طلب جملة»). |
| `GET` | `/customers/special-orders/{specialOrder}/pictures/{kind}` | A picture of the customer's own restoration request («طلب ترميم»). |
| `POST` | `/customers/restoration-requests` | Ask the store to restore the box: from a restoration, or with a photo and the damage in words ([Asking the store](#post-customersrestoration-requests)). |
| `GET` | `/customers/restorations` | The restoration page: the customer's earlier pictures and today's limits ([Restorations](#restorations)). |
| `POST` | `/customers/restorations` | Send the photo of a box with the painted damage. |
| `GET` | `/customers/restorations/{id}` | The state of one picture, also when `restoration.updated` arrives. |
| `POST` | `/customers/restorations/{id}/corners` | The corners of the lid, when the box was not found in the photo. |
| `POST` | `/customers/restorations/{id}/retry` | Repeat a picture that failed. |
| `DELETE` | `/customers/restorations/{id}` | Delete a picture and everything made from it. |
| `GET` | `/customers/restorations/{id}/pictures/{kind}` | The photo, the painted damage (`mask`) or the proposed restoration, for an `<img>` on the same origin. |

### Physical Store Manager

| Method | Path | Integration note |
| --- | --- | --- |
| `GET` | `/store-manager/dashboard` | Assigned branch tasks, today's POS/refund activity, current treasury, and branch receivable. |
| `GET` | `/store-manager/reports/financial?from=YYYY-MM-DD&to=YYYY-MM-DD` | Assigned-site report with POS sales, site-paid online refunds, treasury-independent settlement balances, and paid expenses. |
| `GET` | `/store-manager/treasury?date=YYYY-MM-DD` | Daily cash statement for the authenticated manager's assigned site. |
| `POST` | `/store-manager/treasury/counts` | Save an actual cash count against the current calculated balance; mismatch notices administrators without creating a movement. |
| `GET` | `/store-manager/products` | Store manager products list page. |
| `GET` | `/store-manager/products/{product}` | Store manager product details page. |
| `GET` | `/store-manager/product-requests` | Assigned branch's submitted addition, card-edit, and grouped restock request history; the open ones, or page by page. |
| `POST` | `/store-manager/product-requests` | Submit a new product request or a multi-item restock request for the assigned branch. |
| `GET` | `/store-manager/pos/products` | Branch POS catalog with optional product-name search. |
| `GET` | `/store-manager/expenses-vendors` | Branch ledger for expenses, vendor invoices, payments, notes, discounts, and treasury movements. |
| `POST` | `/store-manager/expenses` | Record an ordinary store expense and its paid cash outflow in the assigned branch. |
| `POST` | `/store-manager/vendor-invoices` | Record a vendor invoice when goods are received, including an optional receiving note. |
| `POST` | `/store-manager/vendor-invoices/{invoice}/payments` | Record a partial, full, or additional payment against a branch invoice and post the cash actually paid. |
| `POST` | `/store-manager/vendor-invoices/{invoice}/notes` | Add a dated receiving or follow-up note without recording cash. |
| `POST` | `/store-manager/vendor-invoices/{invoice}/discounts` | Record a reasoned discount that reduces the invoice balance without recording cash. |
| `PATCH` | `/store-manager/vendor-invoices/{invoice}/status` | Manually set invoice status to open, on hold, or closed; closed invoices must be reopened before adding a payment, note, or discount. |
| `GET` | `/store-manager/return-orders?order_number=...` | Look up saved purchase facts, available units, customer request intent, and branch treasury balance without exposing customer identity. |
| `GET` | `/store-manager/pos/return-sales` | List this branch's eligible invoices, newest first. Each invoice includes `confirmed_at` and the site `timezone` for display. Its `items` name each line's `product_id`, `product_name`, `quantity` and the number of pieces already `returned`. With `?invoice=POS-123` or `POS-000123` (case insensitive), return one invoice and its lines, quantities, unit shares, returned flags and current treasury balance. |
| `GET` | `/store-manager/pos/returns` | List branch sale return drafts including invoice number, items and revision. |
| `POST` | `/store-manager/pos/returns` | Save a draft with `sale_id` and `items`, each with `sale_item_id`, one-based `unit_ordinal`, `outcome` (`sellable`, `damaged` or `rejected`) and optional `amount` (up to two decimal places). Accepted pieces default to their share and allow zero through that share. Rejected pieces allow only zero and remain eligible. Only a rejected piece may include `rejected_condition` (`good` or `damaged`) to restore its inspection when reopening a draft. |
| `PATCH` | `/store-manager/pos/returns/{id}` | Replace the draft selection with the same payload plus its current `revision`. |
| `DELETE` | `/store-manager/pos/returns/{id}` | Discard a draft with its current `revision`. |
| `POST` | `/store-manager/pos/returns/{id}/confirm` | Submit the reviewed `revision`. A changed draft returns 409 (`pos_stale`). Returns the confirmed items and `actual_paid` with `replayed: false`. An already confirmed return gives the recorded result with `replayed: true`, even for an older revision. See [ADR 0045](../decisions/0045-in-store-sale-return.md) for time, eligibility and cash limits. |
| `GET` | `/store-manager/return-visits` | List this branch's inspection drafts. |
| `POST` | `/store-manager/return-visits` | Start an inspection draft with one decision per purchased unit; has no stock or cash effect. |
| `PATCH` | `/store-manager/return-visits/{visit}` | Replace the decisions and piece refunds in an unconfirmed draft and return the updated invoice and shipping refund. |
| `DELETE` | `/store-manager/return-visits/{visit}` | Delete an unconfirmed draft of this branch; it never had a stock or cash effect. |
| `POST` | `/store-manager/return-visits/{visit}/confirm` | Confirm the saved piece refunds plus shipping due and apply stock, damaged custody and any treasury payout atomically. |
| `GET` | `/store-manager/damaged-inventory` | Read the shared list of damaged units and their current custody. |
| `POST` | `/store-manager/damaged-inventory` | Classify in-store damage and remove only available stock, preserving transfer reservations. |
| `POST` | `/store-manager/damaged-inventory/{unit}/repair-receipt` | Receive a repaired unit into the assigned branch's physical stock once. |
| `GET` | `/store-manager/refused-parcels` | Refused parcels the online manager sent back to the assigned branch. See [Refused parcels](#refused-parcels-receive-and-inspect). |
| `POST` | `/store-manager/refused-parcels/{refusal}/receive` | Receive such a parcel and record each piece's condition (#302). |
| `GET` | `/store-manager/transfers` | Assigned branch transfer history and its own balances. Transfer notices appear in `/store-manager/notifications`. |
| `GET` | `/store-manager/transfers/finished` | Finished transfers of the assigned branch in pages. |
| `POST` | `/store-manager/transfers` | Create a transfer from the assigned branch to another active location. |
| `POST` | `/store-manager/transfers/{transfer}/ship` | Sender confirms shipment; quantity becomes reserved without changing physical stock. |
| `POST` | `/store-manager/transfers/{transfer}/receipt` | Recipient records the actual quantity received; stock moves once from sender to destination. |
| `POST` | `/store-manager/transfers/{transfer}/report-found` | Sender reports shortage stock found at the source for admin approval. |
| `POST` | `/store-manager/transfers/{transfer}/cancel` | Sender cancels a transfer its branch created, while it still awaits shipment. |
| `GET` | `/store-manager/orders` | Store manager order list page scoped to the assigned store. |
| `GET` | `/store-manager/orders/{order}` | Store manager order details page scoped to the assigned store. |
| `POST` | `/store-manager/orders/{order}/status` | Store manager order workflow controls. |
| `GET` | `/store-manager/messages` | Always `403`: contact messages are not for branch managers. |
| `POST` | `/store-manager/messages/{kind}/{message}/status` | Always `403`, like the list above. |
| `GET` | `/store-manager/notifications` | Store manager notification bell or notification center. |
| `POST` | `/store-manager/notifications/{notification}/read` | Store manager mark-one-notification-as-read action. |
| `POST` | `/store-manager/notifications/read-all` | Store manager mark-all-notifications-as-read action. |
| `GET` | `/store-manager/profile` | Store manager profile/settings page load. |
| `PUT` | `/store-manager/profile` | Store manager profile/settings form save. |
| `PUT` | `/store-manager/profile/password` | Store manager password change form submit. |

### Online Manager

| Method | Path | Integration note |
| --- | --- | --- |
| `GET` | `/online-manager/dashboard` | Online receipt and ready-to-ship tasks, online sales/refunds, current treasury, and total branch receivables. |
| `GET` | `/online-manager/profile` | Online manager profile and Online-store assignment. |
| `GET`, `POST`, `PUT`, `DELETE` | `/online-manager/coupons…` | The same coupon routes and rules as the admin's; see [Admin coupon management](#admin-coupon-management). |
| `GET`, `POST`, `DELETE` | `/online-manager/reviews…` | The same review moderation routes as the admin's; see [Admin reviews](#admin-reviews). |
| `GET` | `/online-manager/reports/financial?from=YYYY-MM-DD&to=YYYY-MM-DD` | Online-channel sales, actual refunds, online store expenses and vendor payments, with branch settlement and receivable detail. |
| `GET` | `/online-manager/treasury?date=YYYY-MM-DD` | Daily cash statement for the assigned Online store. |
| `POST` | `/online-manager/treasury/counts` | Save an actual cash count for the assigned Online store. |
| `GET` | `/online-manager/orders`, `/online-manager/orders/{order}` | The online orders. The list sends what a row shows and is searched, filtered, sorted and counted by; one order sends everything about it. See [Online order outcome](#online-order-outcome-deliver-and-refuse). |
| `POST` | `/online-manager/orders/{order}/allocations/{allocation}/receive`, `…/replace`, `…/messages` | Confirm a counted receipt (with `quantity` when fewer arrived), approve a replacement source, or message a source about one allocation. See [Putting a hand-over right](#putting-a-hand-over-right). |
| `POST` | `/online-manager/orders/{order}/cancel` | Cancel before shipment, and email the customer that the order is cancelled. |
| `POST` | `/online-manager/orders/{order}/ship` | Dispatch one assembled order with its agreed shipping price. |
| `POST` | `/online-manager/orders/{order}/deliver` | Record «تم التسليم» on a shipped order (#297), and email the customer a request to rate the store. |
| `POST` | `/online-manager/orders/{order}/refuse` | Record that the customer refused the whole shipped parcel at the door (#297). |
| `GET` | `/online-manager/refused-parcels` | Every refused parcel, pending first; only those sent back to the Online store can be received here. See [Refused parcels](#refused-parcels-receive-and-inspect). |
| `POST` | `/online-manager/refused-parcels/{refusal}/receive` | Receive a parcel sent back to the Online store and record each piece's condition (#302). |
| `GET` | `/online-manager/return-requests?q=...` | Search customer return requests and open promises; includes confirmed actual-paid totals and treasury balances by branch. |
| `POST` | `/online-manager/return-followups/{visitItem}/close` | Record that a customer retained a promised unit, with a resolution note. |
| `GET` | `/online-manager/products` | Source selection table with per-location quantity, online-owned stock, and calculated online availability. Raw warehouse quantity is omitted from this response. |
| `GET` | `/online-manager/product-requests` | Online review queue for addition and card-edit requests. Restock requests are excluded from this role's review queue. |
| `POST` | `/online-manager/product-requests/restock` | Submit a multi-item restock request for the assigned Online store. |
| `GET` | `/online-manager/product-requests/mine` | Read-only request history submitted by the signed-in Online Manager, including restock requests. |
| `PUT` | `/online-manager/sources/{store}/status` | Online manager globally enables or disables a physical branch or warehouse source. Disabling a source retains every product-specific visibility choice. |
| `PUT` | `/online-manager/products/{product}/sources/{store}` | Online manager saves whether one product is visible from one source, including while that source is globally disabled. |
| `GET` | `/online-manager/transfers` | Assigned Online-store transfer history and its own balances. Transfer notices appear in `/online-manager/notifications`. |
| `GET` | `/online-manager/transfers/finished` | Finished transfers of the Online store in pages. |
| `POST` | `/online-manager/transfers` | Create a transfer from the Online store to another active location. |
| `POST` | `/online-manager/transfers/{transfer}/ship` | Online manager confirms shipment from the Online store. |
| `POST` | `/online-manager/transfers/{transfer}/receipt` | Online manager records the actual quantity received into the Online store. |
| `POST` | `/online-manager/transfers/{transfer}/report-found` | Online sender reports shortage stock found for admin approval. |
| `POST` | `/online-manager/transfers/{transfer}/cancel` | Online sender cancels a transfer the Online store created, while it still awaits shipment. |

### Putting a hand-over right

How the pieces of an order go from a branch or the warehouse to the Online store, and what can be corrected on the way ([ADR 0064](../decisions/0064-putting-a-hand-over-right.md)). Branches use `/store-manager/order-fulfillment-tasks/…`, and the admin `/admin/order-fulfillment-tasks/…` for the warehouse.

- `POST …/{allocation}/handoff`: `reserved` becomes `in_transit`. No body.
- `POST …/{allocation}/undo-handoff`: `in_transit` becomes `reserved` again. No body, and a second press changes nothing. If the order was cancelled meanwhile, the pieces go back into the place's stock (`cancelled_at_source`). Once the Online store has received them: `409` with `error_code` `handover.already_received`.
- `POST …/{allocation}/shortage`: optional `note`. Without `quantity` every piece of the allocation is missing. With `quantity` (1 to the allocation's own) and an `idempotency_key` (required with it, max 120 characters) only so many are: they get an allocation of their own in `shortage`, and the rest stays `reserved`. The answer's `task` is the allocation that was pressed. The pages also send `out_of`, how many pieces they showed: `409` with `error_code` `handover.already_reported` when a colleague reported some of them meanwhile. The missing pieces are held in the place's stock and followed up by a `missing_transfer`, except for a product without location balances or without its card. The Online store's manager gets an `order_shortage` notification, one for each report.
- `POST /online-manager/orders/{order}/allocations/{allocation}/receive`: `quantity` is how many were counted; without it all pieces arrived. The pages always send it, so that somebody who confirms after a colleague counted fewer is told. With fewer (at least 1), the counted ones are `received` and the others get an allocation of their own in `shortage` with a `missing_transfer` (none once the product's card was deleted). The same count again changes nothing. `409` with `error_code` `handover.already_counted` when somebody confirmed another count, and `handover.taken_back` when the sender undid the handoff first.

`missing_transfer` (`{ id, reference, waiting, never_left }`, otherwise `null`) stands on allocations and tasks. It names the stock transfer that follows up what did not arrive, or what the place could not find (`never_left` is `true`); `waiting` is how many pieces it still looks for. When the same pieces went missing twice, it is the last one. That transfer has the order's number in `order_number` and is settled like any other: found, lost, or received late. A late receipt goes to the order while its allocation still waits (the transfer's event is `receipt_for_order`), and into the Online store's stock once another source replaced it or the order was cancelled (`receipt`).

A transfer with `never_left` has no `shipped_at` and only the missing pieces as its `quantity`; its first event is `shortage_reported`, with the place's note as `reason`. It has no receipt: `POST …/receipt` answers `409`. Its place reports what it finds, and the admin's `resolve-found` gives that back to the order while the order still waits (`order_waits` is `true`; the event is `found_for_order`, and the pieces are `reserved` allocations again), otherwise to the place's stock (`found_released`). `resolve-lost` takes the pieces out of the place's stock and leaves the order as it is.

### Stock Transfer Lifecycle

Transfer creation does not hold inventory. The sender's `ship` confirmation atomically increases `reserved_quantity` while leaving physical `quantity` unchanged. Transfer responses use `awaiting_sender`, `in_transit`, `shortage`, `received`, `resolved`, or `cancelled` statuses and include sent, received, unresolved, event-history, and location details. In `balances`, `awaited_quantity` counts the pieces that open orders miss at that place (reported as a shortage). `creator_name` names who opened the transfer, `created_by_admin` is `true` when an admin opened it, `restock_allocated` is `true` when an Admin allocated it to a restock request, and `request_number` gives that restock request (`RR-…`), otherwise `null`. `order_number` gives the customer's order whose missing pieces the transfer follows up, otherwise `null`; `never_left` and `order_waits` are explained under [Putting a hand-over right](#putting-a-hand-over-right).

Every action body includes an `idempotency_key` (string, max 120 characters). Receipt and shortage-resolution actions also include `quantity` (integer, at least 1). Lost resolution also requires `reason` (string, max 2000 characters). Repeating an action with the same transfer key does not apply stock movement twice.

Managers can read balances only for their assigned location. Admins can read balances for all locations and create transfers between any active locations. Admin shipment and receipt confirmations apply only to the warehouse side; branch and Online-store managers confirm their own side. A branch-to-branch transfer created by an admin waits for its actual branch sender.

`GET …/transfers?open=1` leaves the finished transfers (`received`, `resolved`, `cancelled`) out of `transfers`; the pages that show stock and the transfers tab ask for it that way, because a year of work holds hundreds of finished ones. `finished_count` says how many there are. Without `open` the answer holds every transfer.

`GET …/transfers/finished?per_page=25&cursor=&q=&transfer=` returns `transfers`, the latest finished first, and `page` with `per_page`, `remaining` (how many follow this page) and `next_cursor`. `per_page` is 1 to 50 and 25 when it is left out. `cursor` is `next_cursor` of the page before. `q` searches in the product, its code, the numbers of the transfer, of its request and of its order, and the two places: every word must stand somewhere in them. `transfer` gives only the finished transfer with that id, for a link to one.

`POST …/transfers/{transfer}/cancel` (body: `idempotency_key`) cancels a transfer still in `awaiting_sender` (#243). Nothing was reserved yet, so no stock moves: the transfer becomes `cancelled` with `completed_at` set and a `cancelled` event, its quantity stops counting against the sender's transfer planning capacity, and it no longer blocks deleting its product. The admin cancels any such transfer; a branch or Online-store manager cancels only a transfer its own location created as the sender, not one an admin directed (`403`). The other locations on the transfer get an «إلغاء التحويل TR-…» notice. A transfer that already left its sender returns `409` with `error_code: "transfer.not_cancellable"`. An unknown transfer returns `404` on every transfer action.

Only the admin cancels a transfer allocated to a restock request, since the admin directed it (16.7, 16.8). Its restock line opens again for the quantity that will not arrive, so the admin can allocate it from another source: a pending, partially fulfilled, fulfilled or closed line becomes `partially_fulfilled` while another live transfer remains, otherwise `pending`; reopening a closed line clears its `close_reason` and `closed_quantity`. A line awaiting purchase stays awaiting purchase, and a known-quantity line that already has its requested quantity received or on the way stays fulfilled. The line's history gets a `transfer_cancelled` event.

Partial receipt moves only the counted quantity to the recipient. The remaining quantity stays reserved and keeps the transfer in `shortage` until it is received, released as found by an admin, or recorded as lost by an admin with a reason. The recipient's incoming notice and sender/admin shortage follow-up are available in the transfer response.

### Returns, refunds, and damaged inventory

Customer return intent is optional and separate from a physical branch visit. A customer can submit a request only for a delivered order they own, inside its return window.

**International orders (#297).** For shipments outside Syria, the customer contacts the team by agreement. Refusal at delivery, a customer return request, branch lookup, draft creation and edits, and confirmation return `422` on `international_order`. No refusal or return is recorded, the refusal count stays unchanged, and there is no return window. See [ADR 0044](../decisions/0044-refused-delivery.md) for missing countries and accepted domestic names.

**Return window (#297).** An online order delivered within Syria can be returned until the end of the 3rd day after its delivery day on the site calendar (Damascus time). The window starts at `completed_at`; an order delivered before delivery dates were recorded starts at its last update. The customer request, the branch lookup, draft creation and edits, and visit confirmation all check it, and answer a closed window with `422` on `return_window`:

```json
{
  "message": "The 3-day return period for this order ended on 2026-12-19.",
  "errors": { "return_window": ["The 3-day return period for this order ended on 2026-12-19."] },
  "return_window": { "ends_at": "2026-12-19T20:59:59Z", "ends_on": "2026-12-19" }
}
```

A unit a branch promised inside the window ("bring it later", [ADR 0011](../decisions/0011-online-return-receipt-and-damaged-custody.md)) can still be received after it: the lookup opens an order with an open promise, and a draft or confirmation passes when every unit in it has an open promise. Any other unit in the same visit is refused. The body selects one or more purchased units by `product_cart_id` and one-based `unit_ordinal`, with a reason (`customer_preference`, `store_error`, `arrival_damage`, `customer_damage`, or `other`) and an optional note. The response includes a `RET-...` reference, the `order` with its `order_number`, and each unit's status with the product's `name` and `english_name` as the order saved them. Submitting intent does not change stock or cash, and branch staff may start a visit without it.

`GET /store-manager/return-orders?order_number=...` returns the order's `status` and its Arabic `status_label`, saved product snapshots, per-unit refundable amounts, which units remain available, open promises, the order's `return_window` (`{ends_at, ends_on, open}`; after it ends only promised units can still be received), any open customer request, and the assigned branch treasury balance. It omits customer name, email, and address. New checkout snapshots store each unit's share of the net merchandise total in integer cents. An older complete snapshot is allocated once from its saved gross prices and net order total while the order is locked; missing or inconsistent amounts return `422` for review rather than using current catalog prices.

Each open promise includes the saved gross purchase price in `gross_unit_amount`. Damaged units expose `unit_amount`, the gross purchase price for returns or the product price when the branch recorded the damage. Earlier in-store records use the price at migration time. Repairs and later catalog changes leave these amounts unchanged.

Both draft lists (`GET /store-manager/return-visits` and `GET /store-manager/pos/returns`) include `return_expired_on` on each draft. It is the last eligible site date (`YYYY-MM-DD`) once the return period has ended, otherwise `null`. An online draft covering only units with open promises remains eligible after the deadline and has `null`.

Start a branch inspection with `POST /store-manager/return-visits`:

```json
{
  "order_number": "ORD-EXAMPLE",
  "return_request_id": 123,
  "items": [
    {
      "product_cart_id": 456,
      "unit_ordinal": 1,
      "decision": "accepted_damaged",
      "refund_amount": "12.35",
      "reason": "arrival_damage",
      "note": "Cracked on arrival",
      "return_request_item_id": 789
    }
  ]
}
```

`return_request_id`, `return_request_item_id`, and `note` are optional. Decisions are `accepted_sellable`, `accepted_damaged`, `rejected`, or `promised`. A later visit can fulfill a promise by sending its `fulfills_visit_item_id`. Creating or updating a draft has no stock or cash effect. Use `PATCH /store-manager/return-visits/{visit}` with a complete nonempty `items` array and the last `preview_fingerprint` to save revisions; the response's `due_amount` previews the current invoice and is recalculated at confirmation. Pass the reviewed `preview_fingerprint` on confirmation to reject stale reviews with `409`; tokenless legacy confirmation settles the latest saved draft. Only delivered orders are eligible; any other order answers the lookup and draft creation with `422` on `order_status` (a `422` on `order_number` means its saved purchase amounts need review). `DELETE /store-manager/return-visits/{visit}` removes a draft and its unit decisions and answers `200` with `data.visit_id`; a confirmed visit returns `409`, and another branch's visit returns `404`. Rolling back the concurrent-draft migration requires resolving duplicate promise links first; the rollback refuses to alter them.

On creation and replacement, each accepted item can include `refund_amount` in major currency units, with at most two decimal places. It must be between zero and that unit’s saved `refundable_amount` inclusive. A refund above the share returns `422` with code `pos_share`. Omit the amount for rejected and promised items. Draft reads return both fields. A null or omitted amount on an accepted piece means its full share, including on older drafts. Send any reductions again on every replacement. The draft’s `due_amount` remains the full shares plus `shipping_due_amount` before reductions.

Confirm with `POST /store-manager/return-visits/{visit}/confirm`. The server sums the accepted pieces’ chosen refunds in cents and adds the full `shipping_due_amount` once. A non-null client `actual_paid` must match that sum or the draft stays unpaid and the server returns `422`. Retrying an already confirmed visit returns its recorded totals without repeating stock or cash movements. For example, refunds of `12.35` and `100.00` plus shipping of `30.25` pay `142.60`. Zero records physical receipt without a movement or receivable when the piece refunds and shipping are all zero.

The server checks the assigned branch’s current treasury balance under the Store lock. Insufficient cash returns `409`. Positive payouts create one negative `treasury_movements` row with `source_type=customer_return` and `movement_type=customer_return_refund`, keyed by the visit ID. Confirmed `actual_paid` is the durable return-receivable source for branch settlement reporting.

When the confirmed visit brings the accepted units of the order to every purchased unit, across all its confirmed visits, the order becomes `returned` («مرتجع», `returned_at` recorded) and a partial return leaves it `completed`. Both announce `fulfillment.status.changed`. Only Admin sessions receive the event for a legacy order without fulfillment tasks. The customer still sees the return request on a `returned` order, with `return_window: null`.

Sellable receipts increase physical stock while preserving reservations. Damaged receipts create a shared damaged-unit record and do not increase sellable stock. In-store damage classification takes only available quantity, so active transfer reservations remain held. Any branch manager can inspect the shared damaged-unit list; receiving a repaired item records the receiving branch, staff member, time, and note, then increases that branch's physical quantity once without changing reservations.

For cash-on-delivery orders only, shipping can be refunded once when every purchased unit has been accepted for `store_error` or `arrival_damage`. Confirmation consumes the claim even when the piece refunds are zero. Previous unit acceptances and shipping claims remain part of the eligibility check.

The return lookup keeps the original `order.shipping_fee` separate from `order.agreed_shipping_price`. The original fee takes precedence for refunds. The draft's `merchandise_due_amount` and `shipping_due_amount` add up to `due_amount`. The `shipping_refund_by_reason` object gives the shipping refund if the branch changes all accepted items to the same reason. Missing keys mean zero. Invalid drafts and confirmed visits have no editable amounts. Confirmation rechecks eligibility across visits under the order lock.

Online managers can search `/online-manager/return-requests?q=...` by request reference, order number, or customer contact details. Results include request status, customer/order information for follow-up (the request's `customer` also carries `no_defect_refusals`, the count described under [Online order outcome](#online-order-outcome-deliver-and-refuse)), confirmed actual-paid visit totals by order and branch, open promises, and treasury balances by branch. `POST /online-manager/return-followups/{visitItem}/close` accepts an optional note and records that the customer retained the promised unit; this closes the request when all requested items reach a terminal state. The answer lists at most 100 requests (the latest first) and 100 open promises (the oldest first); `requests_total` and `open_promises_total` count all of them.

## Auth

### POST `/customers/login` and POST `/staff/login`

Use `/customers/login` for customer accounts and `/staff/login` for admins,
physical store managers, and online managers. Bootstrap the corresponding
CSRF cookie first with `GET /sanctum/customers/csrf-cookie` or
`GET /sanctum/staff/csrf-cookie`. Keep the cookie jar enabled. Login creates a
scoped HttpOnly session cookie and returns the identity, not a Bearer token.

Body:

```json
{
  "email": "customer@example.com",
  "password": "password123",
  "remember": false
}
```

Success `200`:

```json
{
  "data": {
    "user": {
      "id": 1,
      "first_name": "Ahmad",
      "last_name": "Ali",
      "email": "customer@example.com",
      "type": "customers"
    }
  }
}
```

Customer identity responses also include `profile_photo_url` (a relative
`/storage/...` path, or `null` without a photo), `has_password` (`false` for a
customer who came with Google and has not made one) and `google_picture_waiting`
(`true` until the page asks for the picture with
`POST /customers/profile/photo/google`). Staff identity responses
also include server-derived `actor_profile_id` and `store_id` fields. The session cookie is scoped to the requested portal;
customer and staff cookies cannot be substituted for one another. Send the
URL-decoded matching `XSRF-CUSTOMER` or `XSRF-STAFF` cookie in
`X-XSRF-TOKEN` on mutations.

Possible errors: `401` invalid credentials; `403` wrong portal, disabled
account, or invalid actor configuration; `409` a different account is already
signed in to that portal. The correct password of a customer account that is not
activated answers `403` with `"code": "not_activated"` and opens no session.
- `422` validation failed

### POST and DELETE `/staff/profile/photo`

Upload, replace or remove the photo of the signed-in staff member of any role. `POST` takes `multipart/form-data` with one file `photo`: JPEG, PNG or WebP under the size in `profile_photo_limits`, which `GET /{admin|store-manager|online-manager}/profile` returns inside `data.profile` beside `profile_photo_url`. The new photo is stored before the old one is deleted. Both answer `200` with `data.profile_photo_url` (`null` after a removal); at most 20 of each a minute.

### GET `/staff/sessions` and DELETE `/staff/sessions/others`

The devices the signed-in staff member is signed in on: `data.sessions`, this one first (`current: true`), then the one used last. Each has `user_agent`, as the browser named itself at sign-in (`null` for a session from before this was kept), and `last_used_at`. The answer never carries a session's id, because the id is what the cookie holds. `DELETE` signs out every device but this one and answers with their number in `data.ended`. A phone paired for scanning stays paired.

### Sign in with Google

Why it takes three requests, and what is checked: [ADR 0057](../decisions/0057-google-sign-in-through-our-own-client.md). Setup: [backend README](../backend/README.md#sign-in-with-google).

**GET `/customers/sign-in-options`** answers `{"data": {"google": true}}` when both Google keys are set.

**POST `/customers/google/start`** with `{"remember": false}` answers `{"data": {"url": "https://accounts.google.com/..."}}` and a cookie that marks this browser. `Accept-Language` sets the language of Google's page. Google returns the browser to `/login/google?state=...&code=...`, or with `error=access_denied` when the customer cancels.

**POST `/customers/google/verify`** with the `state` and `code` of that address answers `{"data": {"status": "verified"}}`. It waits for Google, a few seconds at most, and opens no session.

**POST `/customers/google/login`** with the same `state` answers like `/customers/login`. A customer who is new here gets an account first. [ADR 0057](../decisions/0057-google-sign-in-through-our-own-client.md#which-account-opens) lists which account opens, and when the customer has to prove the address first:

- `409 password_needed`: send the same `state` again with the `password` of that account. `email` is its address, or `null` when it is another one than Google named; the page then names none. It works for `GoogleSignInAttempt::MINUTES_FOR_PASSWORD` from Google's answer, however often it is tried.
- `403 not_activated` with the `email`: the account waits for the link that was just emailed, or that is in the inbox already. `Accept-Language` (`ar` or `en`) sets the language of the email. After the link is opened, the customer starts again.

The three `POST` requests need the customer CSRF cookie. Their errors carry a `code`:

| Status | `code` | From | Meaning |
| --- | --- | --- | --- |
| `404` | `google_sign_in_off` | all | One of the Google keys is not set. |
| `409` | `wrong_address` | `start` | The page is open at another address than the site's own. `url` is the sign-in page there. |
| `410` | `google_sign_in_expired` | `verify`, `login` | The answer was used, took too long, or belongs to another browser. |
| `403` | `google_email_unverified` | `verify` | Google has not verified the email. |
| `503` | `google_unavailable` | `verify` | Google did not answer in time, or its answer failed a check. |
| `409` | `password_needed` | `login` | The address has an account here, and this Google account is not linked to it. Or it is linked, and the account got a new password, for example, since then ([ADR 0057](../decisions/0057-google-sign-in-through-our-own-client.md#when-the-account-is-taken-back)). Nothing changed. |
| `401` | `wrong_password` | `login` | It is not the password of that account. Nothing changed, and it can be sent again. |
| `403` | `not_activated` | `login` | The account opens from the emailed link first. |
| `403` | `account_disabled`, `wrong_portal` | `login` | As for `/customers/login`. `wrong_portal` has the `login_url` of the staff page. Without Google's word for the address they come only after the right password. |
| `409` | `already_authenticated` | `login` | Another customer is signed in in this browser. |

`429` answers more than `auth.portal_login_per_minute` requests a minute from one IP. `start` and `verify` count on their own, and `login` counts together with `/customers/login`.

### POST `/customers/register`

Ask for a customer account. It opens from the link sent to the address ([ADR 0055](../decisions/0055-account-activation-by-email.md)). `Accept-Language` (`ar` or `en`) sets the language of the email.

Auth: none

Body:

```json
{
  "first_name": "Ahmad",
  "last_name": "Ali",
  "phone": "0999999999",
  "email": "customer@example.com",
  "password": "password123",
  "password_confirmation": "password123"
}
```

Also accepted:

- `name` instead of separate `first_name` and `last_name`

Success `202`, the same for every address, whether or not it has an account:

```json
{ "message": "Check your email to continue." }
```

Validation failed `422`: `errors` holds Laravel's English messages and `error_codes` one code per refused field, which the page reads instead of the text (#243):

```json
{
  "message": "Validation failed.",
  "errors": { "email": ["The email field must be a valid email address."] },
  "error_codes": { "email": "invalid" }
}
```

| Code | Rule |
| --- | --- |
| `required` | missing or empty |
| `too_long` | over the field's `max` (an email longer than the rule allows gets this code even when it is also malformed) |
| `too_short` | under the field's `min` (the password) |
| `invalid` | not a valid email, not a string, or a NUL byte in the value |
| `mismatch` | `password_confirmation` differs |

Rate limit (`customer-register` limiter): per IP, failed attempts included, `CUSTOMER_REGISTER_PER_MINUTE` (default 10) a minute and `CUSTOMER_REGISTER_PER_HOUR` (default 60) an hour (`backend/config/auth.php`). Over either limit, with a `Retry-After` header:

```json
{ "error_code": "rate_limited", "message": "Too many registration attempts. Try again later." }
```

Possible errors: `419` missing or stale CSRF token, `422` validation failed, `429` too many attempts, `500` `Unable to register customer right now.`

One address gets at most `ACCOUNT_EMAILS_PER_ADDRESS` sign-up emails an hour (`backend/config/auth.php`). Past that the answer is the same and nothing is sent.

### POST `/customers/activation-link`

Send a new activation link. The earlier one stops working. An active account gets the "you have an account" email instead.

Auth: none, with the customer CSRF cookie and `X-XSRF-TOKEN`

Body: `{ "email": "customer@example.com" }`. `Accept-Language` sets the language of the email.

Success `202`, the same for every address: `{ "message": "Check your email to continue." }`

Rate limits (`backend/config/auth.php`): per IP, `ACCOUNT_EMAIL_REQUESTS_PER_MINUTE` and `ACCOUNT_EMAIL_REQUESTS_PER_HOUR`, answered with `429` and `"error_code": "rate_limited"`; per address, `ACCOUNT_EMAILS_PER_ADDRESS` an hour, which the answer never shows.

Possible errors: `419` missing or stale CSRF token, `422` not a valid email, `429` too many requests, `500` `Unable to send the email right now.`

### POST `/customers/activation`

Activate the account behind an emailed link. The link opens `/activate#<token>` on the storefront, and that page sends the token. It opens no session.

Auth: none, with the customer CSRF cookie and `X-XSRF-TOKEN`

Body: `{ "token": "..." }`

Success `200`: `{ "data": { "status": "activated" } }`, or `already_active` for the link of an account that is active.

Refused `410`: `{ "message": "This link has expired.", "code": "link_expired" }` after `OneTimeLink::HOURS` (`backend/app/Models/OneTimeLink.php`), or `link_invalid` for a link that a newer one replaced or that never existed.

Possible errors: `419` missing or stale CSRF token, `429` more than `ACCOUNT_LINK_REQUESTS_PER_MINUTE` attempts from one IP (`backend/config/auth.php`), `500` `Unable to activate the account right now.`

### POST `/customers/password-reset-link`

Send a link to choose a new password. The earlier one stops working. Only a customer whose account is not disabled gets the email, activated or not.

Auth: none, with the customer CSRF cookie and `X-XSRF-TOKEN`

Body: `{ "email": "customer@example.com" }`. `Accept-Language` sets the language of the email.

Success `202`, the same for every address: `{ "message": "Check your email to continue." }`

Rate limits: the same as `/customers/activation-link`, and both share the count per IP. Each has its own count per address.

Possible errors: `419` missing or stale CSRF token, `422` not a valid email, `429` too many requests, `500` `Unable to send the email right now.`

### POST `/customers/password-reset/check`

Whether an emailed password link still works. Asking does not use it up. The link opens `/reset-password#<token>` on the storefront, and that page sends the token.

Auth: none, with the customer CSRF cookie and `X-XSRF-TOKEN`

Body: `{ "token": "..." }`

Success `204`, without a body.

Refused `410`: `{ "message": "This link does not work any more.", "code": "link_invalid" }`. One answer covers a link that is older than `auth.passwords.users.expire` minutes (`backend/config/auth.php`), was used or replaced, or never existed, and an account that since then got another password, role or email address or was disabled.

Possible errors: `419` missing or stale CSRF token, `429` more than `ACCOUNT_LINK_REQUESTS_PER_MINUTE` attempts from one IP, `500` `Unable to check the link right now.`

### POST `/customers/password-reset`

Save the new password. This uses up the link, ends every session and access token of the account, as `PUT /customers/profile/password` does, and activates an account that was waiting for it. It opens no session.

Auth: none, with the customer CSRF cookie and `X-XSRF-TOKEN`

Body: `{ "token": "...", "password": "...", "password_confirmation": "..." }`

Success `200`: `{ "message": "Password updated successfully." }`

Validation failed `422`: the password rules and the shape of `/customers/register`, `error_codes` included. The link stays usable.

Refused `410`: as for `/customers/password-reset/check`.

Possible errors: `419` missing or stale CSRF token, `429` more than `ACCOUNT_LINK_REQUESTS_PER_MINUTE` attempts from one IP, counted together with `/customers/activation` and the check, `500` `Unable to update password right now.`

### POST `/customers/email-confirmation`

Give an account the new email that its link was sent to. The link opens `/confirm-email#<token>` on the storefront, and that page sends the token. It opens no session, and an open one stays.

Auth: none, with the customer CSRF cookie and `X-XSRF-TOKEN`. A customer who is signed in can open only the links of their own account.

Body: `{ "token": "..." }`

Success `200`: `{ "data": { "status": "confirmed" } }`, or `already_confirmed` for the used link of the email that the account has.

Refused, and nothing changes: `{ "message": "...", "code": "..." }`

| Status | `code` | When |
| --- | --- | --- |
| `410` | `link_expired` | `OneTimeLink::HOURS` passed. |
| `410` | `link_invalid` | A newer link replaced it, the change was cancelled, the account is disabled, or it never existed. |
| `409` | `other_account` | Another customer is signed in. |
| `409` | `email_taken` | Another account got the email meanwhile, also when the link has expired. An account that nobody activated does not count: it is removed ([ADR 0055](../decisions/0055-account-activation-by-email.md)). |

Possible errors: `419` missing or stale CSRF token, `429` more than `ACCOUNT_LINK_REQUESTS_PER_MINUTE` attempts from one IP (`backend/config/auth.php`), `500` `Unable to confirm the email right now.`

## Chatbot

Proxy to the AI chatbot service (`ai-services/damascene-chatbot`, see its `INTEGRATION.md`). Laravel sends the message to `CHATBOT_URL` with the `X-API-Key` header (only when `CHATBOT_API_KEY` is set), finds products when the customer wants some, answers from the shop's records when a signed-in customer asks about their own orders, checks what the models wrote and returns the answer ([ADR 0067](../decisions/0067-the-assistant-finds-products-with-an-agent-of-its-own.md)).

Configuration in `backend/.env`:

| Variable | Meaning |
| --- | --- |
| `CHATBOT_URL` | Base URL of the chatbot service, for example `http://127.0.0.1:18001`. Empty means the chatbot is off and all three routes return `503`. |
| `CHATBOT_API_KEY` | Must match the service's `API_KEY`. The chatbot requires both its shared key and its model key at startup ([ADR 0028](../decisions/0028-chatbot-refuses-to-start-without-its-keys.md)). |
| `CHATBOT_TIMEOUT` | Optional, seconds, default `20`: for a whole question, all the calls it takes together. Each call has a limit of its own (`ChatbotService`). |
| `CHATBOT_AGENTS` | Optional, default `products,orders,person,picture`: the agents that may answer, separated by commas. |
| `CHATBOT_PER_MINUTE` | Optional, default `10`: messages per minute per IP on `POST /chat` and `POST /customers/chat` together. |

These routes do not use the usual `{message, data}` envelope: the chat widget reads their success bodies as they are.

### POST `/chat`

Send one customer message with the recent conversation and get the assistant's answer.

Auth: none. It knows nobody, so a question about an own order gets `sign_in: true`.

Rate limit: 10 requests per minute per IP (`CHATBOT_PER_MINUTE`), failed ones included. The 11th answers `429`:

```json
{
  "error_code": "rate_limited",
  "message": "وصلت إلى الحد المسموح من الرسائل خلال دقيقة. يرجى الانتظار قليلاً ثم المحاولة مجدداً."
}
```

Body:

```json
{
  "message": "هل تشحنون للخارج؟",
  "session_id": "6f1c2a7e-3b0d-4c55-9a1e-2f0e8f1d4b11",
  "conversation_history": [
    { "role": "user", "content": "مرحبا" },
    { "role": "assistant", "content": "هذه صناديق موزاييك تليق بهدية.", "products": [51, 49], "asked": false }
  ]
}
```

Validation:

| Field | Rules |
| --- | --- |
| `message` | required, string, 1 to 500 characters (whitespace-only counts as empty) |
| `session_id` | required, string, max 100 characters (the widget sends a UUID it keeps in `localStorage`) |
| `conversation_history` | optional array, at most 20 items, oldest first |
| `conversation_history.*.role` | required, `user` or `assistant` |
| `conversation_history.*.content` | required, string, max 10000 characters |
| `conversation_history.*.products` | optional array of at most 3 product ids: the products that this answer showed |
| `conversation_history.*.orders` | optional array of at most 3 order ids: the orders that this answer was about, empty when it had none to show. Once an answer has this field, the agent that finds products is told only of the answers with `products` or `asked`, each with its question. An id that is not one of the customer's own means nothing |
| `conversation_history.*.asked` | optional boolean: this answer ended in a question, so the next one does not ask again |
| `conversation_history.*.weak` | optional boolean: this answer did not help |
| `conversation_history.*.line_id` | optional positive integer identifying the selected product line in the single order in `orders`. It counts only for a matching line of the customer's own order. |
| `conversation_history.*.choice` | optional unanswered choice from the previous assistant message. Send its `topic` (`damaged`, `wrong`, `missing`, `late`, `cancel`, `change` or `refund`) and `rows` in display order (2 to 5 objects with a positive integer `order_id` and a positive integer `line_id` or null for a whole order). Laravel checks every pair against the signed-in customer's eligible orders before interpreting a typed reply. After a press send only the chosen order in `orders`, or an empty list for “None of these”. |
| `conversation_history.*.picture` | optional: the card for a picture under this answer, with what the customer chose on it: `kind` (required), `product` (its id, or `null` while the customer has not chosen one), `text` (at most 60 characters), `hand`, `craft` and `wish` (at most 1000 characters) |
| `page_product` | optional integer: the product whose page is open beside the conversation. It counts as shown: «في أرخص؟» means cheaper than that one |

Notes:

- The chatbot service is stateless and the backend stores no chat history yet: the widget keeps the transcript and sends its last 20 turns with every message, and Laravel forwards them. It adds the names of the products that an answer showed, as the shop has them now.
- Laravel does not forward the client's `session_id`. It sends a stable id derived from it with an HMAC of the app key (`web-...`), as `INTEGRATION.md` section 10 asks, and returns the client's own id in the response.
- `response` is Markdown. For the store's phone, WhatsApp, email or Instagram it says `{phone}`, `{whatsapp}`, `{email}` or `{instagram}`, and the widget puts the line of that name there from `frontend/customer-guest/src/lib/contact.ts`.

Success `200`:

```json
{
  "response": "هذه صناديق موزاييك تليق بهدية للأم.",
  "also": "يمكنك إرجاع المنتج خلال 3 أيام من يوم الاستلام...",
  "session_id": "6f1c2a7e-3b0d-4c55-9a1e-2f0e8f1d4b11",
  "products": [
    { "id": 51, "name": "صندوق موزاييك بشمس ملوّنة", "price": 95, "reason": "ألوان دافئة ومبهجة" }
  ],
  "orders": null,
  "sign_in": false,
  "asked": false,
  "weak": false,
  "person": null,
  "picture": null
}
```

- `products`: up to 3 products to show under `response`, in the shape of the shop's lists (shortened here) with a `reason`, which can be empty. An empty list for every other answer.
- `orders`: up to 3 of the customer's own orders, to show under `response`: `id`, `order_number`, `status` (`new`, `processing`, `shipped`, `completed`, `cancelled`, `returned`, `refused`) and `placed_at`. An empty list when the answer is about orders and has none to show, `null` when it is about something else.
- `sign_in` means the answer needs a signed-in customer for an order, a message to the team or a picture. A guest sees one sign-in link per answer, on the picture card when it offers one.
- `person` is a draft with a `subject` and the customer's own words in `message`, or `null` when no message is offered. A single order is named by `order_id` and appears in `orders` too. For a question outside orders, `product_id` identifies the visible product on the open page or, when no product page is open, the single product shown or chosen in the conversation. It is `null` when the last answer showed other products than the page. Both ids are nullable. The contact form previews the product's photo when available. The customer can remove it, edit the message and send it with `POST /customers/contact-us`. Nothing is sent automatically.
- For a received product, `person.line_id` identifies the line of the linked order and the subject includes its name. When several purchases fit, `person.choice` holds the `topic`, the sentence `ready` to show after a press, and up to five `rows`. Each has `order_id`, `line_id` (null for a whole order), `subject` and a `preview` with `name`, `image`, `order_number`, `status` and `delivered_at`. Selecting a row uses its subject and order locally. “None of these” uses the unlinked draft. A typed selection uses the user message immediately before the choice as the complaint.
- `picture`: a picture that the customer can have made, or `null`. Nothing has been made: only a press of the customer sends `POST /customers/scene/customer-edit`.
  - `kind`: `writing` (words on the product), `change` (something else about it is different) or `room` (in a photo of the customer's own place).
  - `product`: the product, in the shape of the shop's lists. `null` when several fit: they are in `products` then, and the customer chooses one.
  - `text` holds the words for the product, letter for letter as the customer wrote them, or is empty. `hand` (`naskh`, `ruqaa`, `kufi`) and `craft` (`shell`, `laser`) are `null` until the customer names them. On copper and brass, `craft` stays `null` even when the customer names a method.
  - `wish`: everything else that they asked for in this conversation, in their own words, a line for each time.
  - `ready`: nothing is left to ask, so the button is enough. `false` asks for the words, the letters and the way they are made, or for the photo of the room.
- `weak`: the answer did not help. After the second one in a row a person is offered.
- `also`: the answer to a second question in the same message, to show under the rows, or empty.
- `asked`: `response` ends in a question to the customer.
- When products cannot be searched or orders cannot be read, the answer is still `200`, with a sentence that links to the shop or to «طلباتي».

When the assistant cannot answer, both message routes return `503`. Read `error_code` to decide what to show. The service URL, key, internal error code and upstream text stay private.

- `assistant_unavailable` means another attempt cannot help right now. Show the unavailable notice and contact links on the first failure. This includes a refusal during a product search, unless the shop can still offer a person. A failed order selection still allows the shop to show the latest orders or prepare a message to the team.
- `assistant_retry` means a temporary failure such as a timeout. Offer a retry and show the unavailable notice after three consecutive failures. A temporary failure during an agent step keeps the usual fallback answer.

```json
{
  "message": "المساعد الذكي غير متاح حالياً. يرجى المحاولة بعد قليل.",
  "error_code": "assistant_unavailable"
}
```

Possible errors:

- `422` validation failed (common validation shape)
- `429` the customer's chat limit (body above)
- `503` chatbot service or LLM provider unavailable

### POST `/customers/chat`

The same question and answer for a signed-in customer, who can also ask about their own orders.

Auth: customer session with its CSRF token. Limit, body, validation and answers are those of `POST /chat`; without a session it answers `401`.

### GET `/chat/health`

Check whether the chatbot service is ready: `200` only when the service reports `status: ok` with `kb_size > 0` (an ingested knowledge base and a configured LLM key).

Auth: none

Rate limit: 30 requests per minute per IP.

Body: none

Success `200`:

```json
{
  "status": "ok",
  "kb_size": 2046,
  "model": "gemini-2.5-flash"
}
```

Service unavailable `503` returns the same `message` as `POST /chat`, without an `error_code`. This includes a service reporting `degraded` or `kb_size` `0` (knowledge base not ingested).

## Scene generation

Proxy to the scene-generation service (`ai-services/scene-generation`, see its `README.md`). Laravel calls `SCENE_SERVICE_URL` with the `X-API-Key` header, stores generated images on the `public` disk under `scenes/customer-edits/`, and returns only their URL. The service URL, the key, the model name and token counts never reach the browser (the model and token counts are kept in `customer_scene_edits` for cost tracking).

Admin and online-manager marketing drafts use `/staff/scene/marketing` and `/staff/scene/marketing/{draft}/save` under the staff session.

Configuration in `backend/.env`:

| Variable | Meaning |
| --- | --- |
| `SCENE_SERVICE_URL` | Base URL of the service, for example `http://127.0.0.1:18003`. Empty means the feature is off and the routes return `503`. |
| `SCENE_SERVICE_API_KEY` | Same value as the service's `SCENE_SERVICE_API_KEY`. Required: the service refuses `/themes` and `/customer-edit` without it. |
| `SCENE_SERVICE_TIMEOUT` | Optional, seconds, default `180`. Keep it above the service's `GEMINI_TIMEOUT_SECONDS` (`170`). Laravel sends the customer's deadline in `X-Scene-Deadline` so time spent preparing the photos reduces the time available to the model. A timeout can still lose a paid answer. |
| `SCENE_CUSTOMER_EDIT_PER_MINUTE` | Optional, default `5`: image edits per customer per minute. |
| `SCENE_CUSTOMER_EDIT_PER_DAY` | Pictures per customer in 24 hours, counted from the first one (ADR 0026). Each generation reserves one place until it ends. Only a picture saved for the customer counts, including one available later in the recent list after a disconnect. A timeout, an unusable answer or a failed save releases its place even if the shop may be billed. |
| `SCENE_CUSTOMER_EDIT_LIST_PER_MINUTE` | Optional, default `30`: reads of `GET /customers/scene/customer-edits` per customer per minute, on a budget of their own. |
| `SCENE_STAFF_PER_MINUTE` | Optional, default `5`: staff scene generations per user per minute, shared by `/staff/scene/marketing` and the branch `/store-manager/product-requests/{id}/scene`. |
| `SCENE_STAFF_PER_DAY` | Optional, default `60`: staff scene generations per user per day, on the same shared budget. |

Setup notes:

- Run `php artisan storage:link` once, or the returned `image_url` answers 404/403.
- The editor accepts images up to 10 MB, but PHP's defaults are `upload_max_filesize=2M` and `post_max_size=8M`. Raise both, or larger photos fail with `422`.

These routes do not use the usual `{message, data}` envelope: they return the shapes that `frontend/customer-guest/src/room/` reads. Errors carry an `error_code` and an Arabic `message`:

| Status | `error_code` | When |
| --- | --- | --- |
| `401` | none (common shape) | No or invalid portal session |
| `403` | none (common shape) | Signed in, but not a customer (customer-edit routes) |
| `404` | `not_found` | used-in-order: the scene does not exist or belongs to another customer |
| `422` | `validation` | Invalid upload or fields; `message` is the first Arabic error, `errors` lists them all |
| `422` | `scene.no_words_on_tile` | customer-edit: a name or other words were asked for on a product of painted tile, in `text` or in the words of `prompt`. It cannot be engraved |
| `409` | `scene.in_progress` | customer-edit: the same picture (same person, wish and photo) is still being drawn. Nothing is asked again, and the press is none of the pictures of the day |
| `429` | `rate_limited` | A limit is reached; see the `Retry-After` header. When it is the limit of the day, the body also has the `allowance` of `GET /staff/scene/allowance`, whose `resets_at` says when the next picture is possible; without it, the limit of the minute was reached |
| `503` | `scene.down` | Generation refused because service access is unavailable, including account, billing and capacity limits. Returned immediately on customer and staff generation routes. |
| `503` | `scene.unavailable` | Service not configured, down, timed out, or returned another error, no usable image, or (customer edits) an image over 2 MB. Also returned if the customer picture could not be saved after local retries. |

For `scene.down` the API message is «الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً.» and the English page says "The service is unavailable right now. Please try again later." The service URL, key and upstream error are never returned. Other service failures keep this response.

```json
{
  "error_code": "scene.unavailable",
  "message": "خدمة توليد المشاهد غير متاحة حالياً. يرجى المحاولة بعد قليل."
}
```

### GET `/customers/scene/themes` and GET `/staff/scene/themes`

The curated marketing themes, passed through from the service.

Auth: customer cookie session for `/customers/scene/themes`; staff cookie session for `/staff/scene/themes`.

Rate limit: 30 requests per minute.

Success `200`:

```json
{
  "themes": [
    { "id": "old_damascus_wall", "name_en": "Old Damascus Wall", "name_ar": "جدار دمشقي عتيق" },
    { "id": "linen_and_daylight", "name_en": "Linen and Daylight", "name_ar": "كتّان ونور النهار" }
  ]
}
```

Possible errors: `401`, `429`, `503`.

### GET `/staff/scene/allowance`

How many paid pictures the signed-in staff member may still generate, read from the limiter of `SCENE_STAFF_PER_DAY`. The scene page and the branch requests spend the same number, and a failed generation counts too (a press that is refused with `409` and `scene.in_progress` does not). The 24 hours begin with the first picture; `resets_at` is `null` before it.

Auth: staff cookie session

Success `200`:

```json
{ "daily_limit": 60, "remaining": 57, "resets_at": "2026-12-28T13:26:00.000000Z" }
```

### POST `/customers/scene/customer-edit`

Make a picture with the Gemini image model behind the service, in one of three ways. All are for signed-in customers, share the limits below and wait for the picture (nothing is queued).

- **A product in the customer's own place** (`place`, `source_type=catalog`, `source_product_id`, optional `prompt`): the server puts the product into the photo of the place and leaves the room as it is.
- **A product as the customer wishes it** (`source_type=catalog`, `source_product_id`, `prompt` or `text` or both, and neither `place` nor `image`): the server shows the product's own photo as if the workshop had already made the change, a name in mother-of-pearl or another colour. Every picture starts from that photo, so the request holds the whole wish, never only what changed since the last picture. The custom order and the assistant of `frontend/customer-guest` use it.
- **A photo and a text** (`image`, `prompt`): the text says how to change the photo. The scene editor of the old customer site used it.

Auth: customer cookie session

Rate limit: `SCENE_CUSTOMER_EDIT_PER_MINUTE` and `SCENE_CUSTOMER_EDIT_PER_DAY` per customer, both 5 by default. A press that is refused with `422` counts for the minute only.

Body: `multipart/form-data`

| Field | Rules |
| --- | --- |
| `image` | required when `source_type` is `upload`: file, JPEG, PNG or WebP (checked by content), max 10 MB. Not used with `place` |
| `prompt` | required without `place` and `text`: string, 1 to 1000 characters. With `place` it only says where the product should stand; without it the model takes the most natural spot |
| `text` | optional, only without `image` and `place`: the words to read on the product, letter for letter, max 60 characters. Refused for a product whose `lettering` is `none` |
| `hand` | optional, how `text` is written: `naskh`, `ruqaa` or `kufi` |
| `craft` | optional, how `text` is made: `shell` (mother-of-pearl) or `laser`. Copper and brass take only `laser`, selected automatically for lettering on those products |
| `place` | optional file, the photo of the customer's place: JPEG, PNG or WebP (checked by content), max 10 MB |
| `source_type` | required, `upload` or `catalog`; always `catalog` with `place` |
| `source_product_id` | required when `source_type` is `catalog`; must be a product customers can see (not hidden online, not in an inactive category), else `422` «المنتج المختار غير موجود.» |

With `image` and `catalog`, the photo that was sent is changed, and `source_product_id` is only recorded.

In the two ways without `image`, the server reads the product's main gallery photo itself, as it was uploaded. A product without a usable photo is `422` at `source_product_id`, and a photo of a place that the service cannot open is `422` at `place`. The picture has the format (sides) of the photo of the place. That photo only passes through: it is not stored, not logged and not part of the saved edit. A picture made without a `prompt` is saved with an empty one, which the list below returns as `""`. `text`, `hand` and `craft` are not saved with the picture: the custom order carries them as words, because a name is never read from a picture.

Success `200` (exactly these two fields):

```json
{
  "id": 12,
  "image_url": "http://127.0.0.1:8000/storage/scenes/customer-edits/35327596-95f9-4db8-9339-c2cc6c3da847.jpg"
}
```

The stored file keeps the real image type of the returned bytes, and the service reports that type in `image_mime`. The service re-encodes a customer edit as JPEG until it fits 2 MB (ADR 0026's output cap; the custom-order form accepts up to 10 MB); Laravel refuses a larger one with `503` and stores nothing.

Possible errors: `401`, `403`, `422`, `429`, `503`.

### GET `/customers/scene/customer-edits`

The customer's last 3 saved pictures, newest first. Without a query they are the pictures of a room, for «الصور التي صنعتها». The page reads the list on open and after every picture, so one that finished after the customer left still shows. An edit whose image file is gone from the `public` disk is skipped, and the next older edit takes its place. Three is a display limit: older edits stay saved, since one may back a custom order.

Auth: customer cookie session (only the customer's own edits)

Query:

| Field | Rules |
| --- | --- |
| `purpose` | optional: `scene` (the default) or `wish`, the pictures of a product as the customer wished it |
| `product` | optional integer: only the pictures of this product |

Rate limit: `SCENE_CUSTOMER_EDIT_LIST_PER_MINUTE` (default 30) per customer, separate from the 30 a minute that the themes and used-in-order routes share.

Success `200` (each edit has exactly these four fields; the model name and token counts stay on the server):

```json
{
  "edits": [
    {
      "id": 12,
      "image_url": "http://127.0.0.1:8000/storage/scenes/customer-edits/35327596-95f9-4db8-9339-c2cc6c3da847.jpg",
      "prompt": "ضع القطعة على طاولة رخامية في ضوء الصباح",
      "product_id": 47
    }
  ],
  "allowance": { "daily_limit": 5, "remaining": 0, "resets_at": "2026-12-29T13:26:00.000000Z" }
}
```

`product_id` is the product the picture shows, or `null`: for a customer's own photo that was changed, and for a product that was deleted since. A hidden or sold-out product keeps its number, so the page asks `POST /customers/products/details` what the shop says about it today.

`allowance` is what this customer has left of `SCENE_CUSTOMER_EDIT_PER_DAY`, in the shape of `GET /staff/scene/allowance`: with `remaining` 0, the page says when the next picture is possible before the customer looks for a photo. A customer with no edits gets an empty `edits`.

Possible errors: `401`, `403`, `429`.

### POST `/customers/scene/customer-edit/{id}/used-in-order`

Mark a generated scene as used for a custom order. The editor calls it fire-and-forget when the customer picks "use for custom order". Idempotent: calling it again still answers `{ "ok": true }` and keeps the first `used_in_order_at`.

Auth: customer cookie session (only the scene's owner)

Rate limit: 30 requests per minute.

Body: none

Success `200`:

```json
{ "ok": true }
```

Possible errors: `401`, `403`, `404` (`not_found`), `429`.

### POST `/staff/scene/marketing`

Generate a marketing scene draft. Admin and online-manager users can create a draft for a saved card (`product_id`) and save it. Add windows (#131) create a product-less draft instead: admins, online managers and store managers omit `product_id`, and the draft enters a gallery only when a direct addition (`scene_draft_id`) or a branch product request (`scene_draft_id`) references it.

Auth: staff cookie session for an admin, online manager or store manager. A store manager cannot send `product_id` (`403`).

Rate limit: `SCENE_STAFF_PER_MINUTE` (default 5) and `SCENE_STAFF_PER_DAY` (default 60) per user, shared with the branch request scene route. Over the limit: `429` with `{ "error_code": "rate_limited", "message": "كثرة المحاولات. حاول مرة أخرى بعد قليل." }`. On both routes the same picture (same person, theme and photo) that is still being drawn answers `409` with `{ "error_code": "scene.in_progress", "message": "هذا المشهد قيد الرسم الآن. انتظر حتى يكتمل." }`: nothing is asked again, and the press is none of the pictures of the day.

Body: `multipart/form-data`

| Field | Rules |
| --- | --- |
| `product_id` | optional existing product id; omit it for an add-window draft |
| `theme_id` | required string, max 100 characters |
| `image` | required JPEG, PNG or WebP image, max 10 MB |

Success `200` returns the draft id and a signed preview URL that expires after 30 minutes.

`422` answers `{ message, error_code, errors }` with an Arabic `message`: `error_code` is `scene.image_format_invalid` (missing or non-image file), `scene.image_too_large` (over 10 MB) or `validation_failed` (other fields). Service failures return the same `503` codes and messages as customer generation (`scene.down` or `scene.unavailable`). Both still count against the staff allowance.

Possible errors: `401`, `403`, `422`, `429`, `503`.

### POST `/staff/scene/marketing/{draft}/save`

Approve and publish a pending marketing draft created by the signed-in admin or online manager. Repeating a successful save is idempotent while the scene's gallery copy exists. The draft keeps its private image after publication, so its signed preview stays viewable when its gallery copy or the photo it came from is deleted, and saving it again after its gallery copy was deleted returns the scene to the end of the gallery once (#243, owner decision 16.16). A draft published before that change has no private image left; saving it again then returns `409`. A product-less add-window draft returns `422` (`product_id` error); reference it from the add submission instead. The route also retries an add-window scene whose publication after a direct addition was left pending.

Auth: staff cookie session for the draft's creator (admin or online manager).

Body: none

Success `200`:

```json
{ "ok": true }
```

The scene is appended to the end of the product gallery (a retried direct-add scene returns to its arranged `scene_index` instead) without becoming the primary image (unless the gallery was empty) and counts toward the five-image limit. If the gallery is already full, the route returns `422` with an `images` error; the draft stays approved and the save can be retried after an image is deleted. If the draft is approved but image publication is temporarily unavailable, the route returns `503` with `{ "ok": false, "publication_pending": true, "error_code": "scene.publication_pending", "message": "<Arabic>" }`; retrying the same save publishes the scene once and never duplicates it (ADR 0011). Possible errors: `401`, `403`, `404`, `409`, `422`, `503`.

## Restorations

A signed-in customer photographs a mosaic box, paints the place of the break, and gets a picture of how the box could look restored (#414). Laravel keeps the pictures and moves them through the restoration service (`ai-services/mosaic-restore`, [ADR 0059](../decisions/0059-mosaic-restoration-as-its-own-service.md)) one after another in the background ([ADR 0060](../decisions/0060-restorations-one-line-in-the-queue.md)). The service, its address and its key never reach the browser. Only the owner can see a restoration: another customer gets `404`, and a guest or staff get `401`. The store sees pictures only when the customer sends them ([`POST /customers/restoration-requests`](#post-customersrestoration-requests), #415).

Settings are `services.mosaic` in [`backend/config/services.php`](../backend/config/services.php). `MOSAIC_SERVICE_URL` and `MOSAIC_SERVICE_API_KEY` are in `backend/.env`. Without the key a picture is saved, sent nowhere and ends as `failed`.

| Method | Path | Success | Errors besides `401` and `404` |
| --- | --- | --- | --- |
| `GET` | `/customers/restorations` | `200` | |
| `POST` | `/customers/restorations` | `202` | `409`, `413`, `422`, `429`, `503` |
| `GET` | `/customers/restorations/{id}` | `200` | |
| `POST` | `/customers/restorations/{id}/corners` | `202` | `409`, `422`, `429`, `503` |
| `POST` | `/customers/restorations/{id}/retry` | `202` | `409`, `429`, `503` |
| `DELETE` | `/customers/restorations/{id}` | `200` | `503` |
| `GET` | `/customers/restorations/{id}/pictures/{photo\|mask\|proposal}` | `200`, the picture | |
| `POST` | `/customers/restoration-requests` | `201`, or `200` when it was sent before | `409`, `413`, `422`, `429`, `503` |

A refusal has the shape `{ "error_code": "…", "message": "…" }`. The message is for the customer, in the language of `Accept-Language` (Arabic unless English is asked for). Two answers have no code and an English message: `401`, and the `503` with `Retry-After: 1` that every customer change can get while the database is busy (ADR 0054).

| Status | `error_code` | When |
| --- | --- | --- |
| `404` | `not_found` | The restoration or picture does not exist, was deleted, or belongs to another customer |
| `409` | `restoration_in_progress` | The customer has another picture that is `queued` or `processing` |
| `409` | `restoration_not_finished` | Sending the store a picture that is `queued` or `processing` |
| `409` | `corners_not_expected` | Corners for a picture that is not `needs_corners` |
| `409` | `retry_not_possible` | A repeat of a picture that is not `failed` |
| `413` | `photo_too_large` | The photo is over 10 MB, or the whole request over PHP's limit |
| `422` | `photo_required`, `mask_required` | A file is missing |
| `422` | `photo_unsupported` | Not a readable JPG, PNG or WebP |
| `422` | `photo_too_many_pixels` | Over 65 megapixels |
| `422` | `mask_unreadable`, `mask_size_mismatch` | Not a readable PNG, or not of the photo's shape |
| `422` | `mask_empty` | Nothing is painted |
| `422` | `mask_covers_too_much` | More than 40% of the picture is painted. The store still takes this painting ([`POST /customers/restoration-requests`](#post-customersrestoration-requests)) |
| `422` | `corners_invalid` | Not 4 or 8 points around a lid |
| `422` | `note_required`, `note_too_long` | A photo sent to the store with the damage neither painted nor in words, or a note over 2000 characters |
| `422` | `request_invalid` | A page's mistake in a request to the store: both a restoration and a photo or a mask, or no valid `restoration_id` or `request_key` |
| `429` | `daily_limit_reached` | The day's new pictures are used up. The day is the store's business day. The store still takes the photo and the painting |
| `429` | `rate_limited` | Too many of these `POST` requests in a minute, counted together; see `Retry-After` |
| `503` | `store_busy` | The database was busy at every try. Nothing was saved; see `Retry-After` |

### The restoration

```json
{
  "id": 12,
  "status": "ready",
  "reason": null,
  "damage_share": 0.0725,
  "width": 1200,
  "height": 1600,
  "corners": null,
  "photo_url": "/api/customers/restorations/12/pictures/photo",
  "mask_url": "/api/customers/restorations/12/pictures/mask",
  "proposal_url": "/api/customers/restorations/12/pictures/proposal",
  "request_id": null,
  "created_at": "2026-12-26T02:15:00.000000Z",
  "finished_at": "2026-12-26T02:16:20.000000Z"
}
```

| `status` | Meaning | What the customer can do |
| --- | --- | --- |
| `queued` | Saved, waiting for its turn | Wait, delete |
| `processing` | The engine works on it | Wait, delete |
| `needs_corners` | The box was not found in the photo | Point at the corners, delete |
| `ready` | `proposal_url` has the proposed restoration | Look, delete |
| `rejected` | This photo cannot be restored; `reason` says why | Send another photo, delete |
| `failed` | Our fault: the service was down or stopped | Repeat it without a new upload, delete |

- `reason` is set only with `rejected`: `image_unsuitable` (the pattern could not be read or continued) or `damage_too_large` (too much of the lid is missing).
- `damage_share` is the share of the **lid** that is damaged, 0 to 1 (of the side, when the photo shows only a side of the box). It comes with every end at which the damage is on one face, a refusal included, and is `null` otherwise, also with `ready` for damage on several faces of the box.
- `width` and `height` are the size of all three pictures: the photo turned upright, at most 1600 px on its longest side.
- `corners` are the points the customer gave, or `null`.
- `request_id` is the restoration request the customer sent the store from it (`GET /customers/special-orders/{id}`), or `null`. A restoration is sent once, so the page then shows the request instead of the button.

### GET `/customers/restorations`

All of the customer's restorations, newest first, and the limits, so that the page holds no number of its own.

```json
{
  "message": "Restorations retrieved successfully.",
  "data": {
    "restorations": [],
    "limits": {
      "per_day": 10,
      "left_today": 9,
      "max_bytes": 10485760,
      "types": ["image/jpeg", "image/png", "image/webp"],
      "max_painted_share_of_picture": 0.4,
      "large_damage_share": 0.4
    }
  }
}
```

The last two are different rules. Above `max_painted_share_of_picture` a new picture is refused; it is a share of the whole photo. From `large_damage_share`, compared with `damage_share`, the page only warns that the proposal is less certain; it is a share of the lid. The engine itself refuses a damage from about 0.31 to 0.34 of the lid, depending on the box (`damage_too_large`). A lost middle that gets a star is restored up to 0.45. So with the default of 0.4 only such a star reaches the warning; any other proposal needs a value below that.

### POST `/customers/restorations`

Body: `multipart/form-data`

| Field | Rules |
| --- | --- |
| `photo` | JPG, PNG or WebP by content, at most 10 MB and 65 megapixels |
| `mask` | PNG of the photo as the customer sees it (upright), at any size with the same shape. Light and visible pixels are the damage; dark or transparent ones are not |

The photo is turned by its EXIF orientation, shrunk, and stored without its metadata, so neither the place nor the phone is kept. The answer comes before the engine starts: `202` with `{ "message": …, "data": { "restoration": … } }` and `status` `queued`. The page then follows the event below, or asks `GET /customers/restorations/{id}` every few seconds.

A customer has one picture in preparation at a time and 10 new ones a day. Refused requests, corners and repeats use up none of the ten; deleting a picture gives none back.

### POST `/customers/restorations/{id}/corners`

Only while the status is `needs_corners`. JSON body with 4 or 8 corners of the lid, in order around it, each `[x, y]` as a share of the picture's width and height, so that the size on the screen does not matter:

```json
{ "corners": [[0.12, 0.2], [0.88, 0.21], [0.9, 0.83], [0.1, 0.8]] }
```

`202` with the restoration, `queued` again.

### POST `/customers/restorations/{id}/retry`

Only while the status is `failed`. No body. `202` with the restoration, `queued` again with the same photo, mask and corners.

### DELETE `/customers/restorations/{id}`

At every status, also while the engine works: it is told to stop. The photo, the mask, the corners and the proposal are deleted for good. `200` with `{ "message": "Restoration deleted." }`.

### GET `/customers/restorations/{id}/pictures/{photo|mask|proposal}`

The picture itself, through the customer's session. There is no public address, and the answer is `Cache-Control: private, no-store`. The photo and the proposal are JPEG. The mask is a PNG, white on a transparent ground, so it can be laid over the photo.

### POST `/customers/restoration-requests`

«أرسل للمتجر» (#415, [ADR 0061](../decisions/0061-a-restoration-request-is-a-marked-custom-order.md)): the store gets a restoration request («طلب ترميم») and answers with a price in a conversation, like for a custom order. One of two bodies:

| Body | Field | Rules |
| --- | --- | --- |
| From a restoration (JSON or a form) | `restoration_id` | One of the customer's own at `ready`, `needs_corners`, `rejected` or `failed`: with a proposed restoration or without one, also when the customer does not like it |
| | `note` | Optional, at most 2000 characters |
| Photo (`multipart/form-data`), for a customer who cannot paint, or whose painting was refused with `mask_covers_too_much` or `daily_limit_reached` | `photo` | As in `POST /customers/restorations`. It is not sent to the engine and does not count as one of the day's pictures |
| | `mask` | Optional: the painted damage, by the rules of `POST /customers/restorations` but of any share of the picture. Leave it out when nothing is painted |
| | `note` | Where the box is broken, at most 2000 characters. Required without a `mask`, optional with one |
| | `request_key` | Required: a UUID the page makes once per form (`crypto.randomUUID()`) and sends again when the customer presses again or the answer got lost |

No budget and no products. The request gets copies of the photo and of the proposal, and a picture of the photo with the damage outlined when there is a mask. So deleting the restoration changes nothing in the request.

`201` with `{ "message": …, "data": { "special_order": … } }`, the shape of [`POST /customers/special-orders`](#post-customersspecial-orders) with `restoration` filled in. The same restoration or the same `request_key` a second time answers `200` with the request that exists, also when both arrive at the same moment.

### Event `restoration.updated`

On the owner's private channels ([ADR 0015](../decisions/0015-realtime-reverb-broadcasting.md)), each time the status changes, the first `queued` included, after the change is committed:

```json
{ "id": 12, "status": "needs_corners" }
```

It carries no picture and no reason: the page reloads the restoration. A deletion sends none. A failed broadcast is logged and changes nothing.

## Admin

Important:

- Every admin route, including `GET /admin/tables`, `POST /admin/tables`, and `POST /admin/insert`, requires the staff cookie session and `actor:admin`.
- Without a valid staff session these routes return `401` (`Unauthenticated.`); a valid staff session for a different actor type returns `403` (`This action is not allowed for your account type.`).
- `GET /admin/tables`, `POST /admin/tables`, and `POST /admin/insert` (the database inspector) exist only when `APP_ENV=local`. In every other environment they are not registered, so any request to them returns `404` (`The route api/admin/tables could not be found.`), the same as an unknown path.

### GET `/admin/tables`

Return all database tables and all rows from each table.

Auth: staff cookie session for an admin. Local environment only (`404` elsewhere).

Notes:

- Password and token columns are never returned, in any table: a column is left out when its name contains `password`, is `token` or `token_hash`, or ends in `_token` (for example `users.password`, `users.remember_token`, `personal_access_tokens.token`, `password_reset_tokens.token`). The rest of each row is returned.

Body: none

Success `200`:

```json
{
  "message": "Database tables retrieved successfully.",
  "data": {
    "table_names": [
      "admins",
      "addresses",
      "carts"
    ],
    "tables": {
      "admins": [],
      "addresses": [],
      "carts": []
    }
  }
}
```

### POST `/admin/tables`

Create a new database table dynamically.

Auth: staff cookie session for an admin. Local environment only (`404` elsewhere).

Body:

```json
{
  "table_name": "customer_notes",
  "columns": [
    {
      "name": "title",
      "type": "string",
      "length": 255,
      "nullable": false,
      "unique": false
    },
    {
      "name": "body",
      "type": "text",
      "nullable": true
    },
    {
      "name": "rating",
      "type": "integer"
    }
  ],
  "timestamps": true
}
```

Allowed column types:

- `string`
- `text`
- `integer`
- `big_integer`
- `boolean`
- `decimal`
- `date`
- `date_time`
- `timestamp`
- `json`

Validation notes:

- `table_name` and each column `name` must match `^[a-z][a-z0-9_]*$`
- `id` is created automatically
- `created_at` and `updated_at` are added automatically when `timestamps` is `true`
- decimal columns support `precision` and `scale`

Success `201`:

```json
{
  "message": "Table created successfully.",
  "data": {
    "table_name": "customer_notes",
    "columns": [
      "id",
      "title",
      "body",
      "rating",
      "created_at",
      "updated_at"
    ],
    "rows": []
  }
}
```

### POST `/admin/insert`

Insert one row into an allowed database table.

Auth: staff cookie session for an admin. Local environment only (`404` elsewhere).

Body:

```json
{
  "table_name": "categories",
  "data": {
    "store_id": 1,
    "name": "Woodwork"
  }
}
```

Notes:

- The service blocks inserts into these tables, in every environment: `admins`, `cache`, `cache_locks`, `failed_jobs`, `job_batches`, `jobs`, `migrations`, `one_time_links`, `password_reset_tokens`, `personal_access_tokens`, `users`. A blocked table returns `422` with `errors.table_name`: `The selected table is not allowed for admin inserts.`
- Create users and admins through the normal flows instead (`POST /customers/register`, `POST /admin/users`, `POST /admin/store-managers`), which validate the input and hash the password.
- `id`, `created_at`, and `updated_at` are managed automatically

Success `201`:

```json
{
  "message": "Row inserted successfully.",
  "data": {
    "table_name": "categories",
    "row": {
      "id": 10,
      "store_id": 1,
      "name": "Woodwork",
      "created_at": "2026-05-05T00:00:00.000000Z",
      "updated_at": "2026-05-05T00:00:00.000000Z"
    }
  }
}
```

### POST `/admin/store-managers`

Create a store manager account.

Auth: staff cookie session for an admin

Body:

```json
{
  "first_name": "Manager",
  "last_name": "One",
  "phone": "0988888888",
  "email": "manager@example.com",
  "password": "password123",
  "password_confirmation": "password123",
  "address": "Aleppo, Syria",
  "status": "active"
}
```

Also accepted:

- `name` instead of separate `first_name` and `last_name`

Success `201`:

```json
{
  "message": "Store manager created successfully.",
  "data": {
    "store_manager": {
      "id": 1,
      "user_id": 2,
      "status": "active",
      "user": {
        "id": 2,
        "first_name": "Manager",
        "last_name": "One",
        "phone": "0988888888",
        "email": "manager@example.com",
        "address": "Aleppo, Syria",
        "type": "store-manager"
      }
    }
  }
}
```

## Customer Public

### GET `/customers/branches`

No session required. Returns `{"branches":[]}` when there is nothing to show. The list includes physical branches with both coordinates and a normalized active status (including `open` and `active`), ordered by ID. Use the same ID for the list and the map pin. The directory exposes no manager, email, sales, product or stock data. Catalog visibility remains governed by [ADR 0041](../decisions/0041-shop-branch-visibility.md).

```json
{
  "branches": [
    {
      "id": 3,
      "name": "فرع السوق",
      "address": "دمشق",
      "description": "نحاس وخشب",
      "english_name": "Souq Branch",
      "english_address": "Damascus",
      "english_description": "",
      "phone": "+963 900000001",
      "landline": "0112245001",
      "lat": 33.5128,
      "lng": 36.298,
      "opens": "10:00",
      "closes": "22:00",
      "off": [5],
      "open": true
    }
  ]
}
```

Each `english_*` field independently returns the manager’s English text, then a translation of the current Arabic text if available, otherwise `""`. For an empty value, display the corresponding original field. Text without Arabic letters stays as written. Address, description, phone and landline can be null; show the landline only when it has a value.

After a branch is created, or after a save changes a branch text or its English counterpart, the queue requests missing translations through the [chatbot service](../ai-services/damascene-chatbot/INTEGRATION.md#post-translatebranch-text), as for product names ([ADR 0038](../decisions/0038-product-names-in-the-interface-language.md)). The hourly `php artisan branches:translate-texts` queues every Arabic text still without English, which covers existing branches after a deploy and a service that was unreachable or failing. An answer that is not a usable translation is not requested again until that Arabic text changes. Generated text and its source stay out of the admin edit fields.

The server evaluates `open` once per response on the [site clock](../decisions/0040-business-day.md) (Asia/Damascus). A branch opens at `opens` inclusive and closes at `closes` exclusive. It stays closed all day on each weekday in `off`. Days are numbered Sunday 0 through Saturday 6 and returned Saturday first.

### GET `/customers/categories`

List active categories in the order the Admin saved. Each must have at least one visible product with positive available online stock. `products_count` counts those products once each, before the shopper's search, category, price or rating filters. Eligible uncategorized products appear in `/customers/search` without a category filter. They have no category entry.

With `sold_out=1`, the list and the counts cover the sold-out products of [`GET /customers/search?sold_out=1`](#get-customerssearch) instead.

Auth: none

Body: none

Success `200`:

```json
{
  "message": "Categories retrieved successfully.",
  "data": {
    "categories": [
      {
        "id": 1,
        "name": "نحاسيات",
        "name_en": null,
        "english_name": "Copperware",
        "products_count": 4
      }
    ]
  }
}
```

The supplying branch is not sent ([ADR 0041](../decisions/0041-shop-branch-visibility.md)).

`english_name` is the name the English interface shows: the staff's `name_en`, else the queued translation of the current Arabic `name`, else `null` for `name` (#327, as for products in [ADR 0038](../decisions/0038-product-names-in-the-interface-language.md)). The stored translation is not sent. The same `english_name` comes with the category of `/customers/categories/{category}/products`, of every catalog product and of every visual-search result.

### GET `/customers/products`

List all visible products with their category relation, including sold-out products for custom and wholesale requests. Use `/customers/search` to browse the shop.

Each product carries `english_name`, the name the English interface shows: the staff's English name, else the queued translation of the current Arabic `name`, else `null` for the saved name ([ADR 0038](../decisions/0038-product-names-in-the-interface-language.md)). The staff field and the stored translation are not sent.

Customer products expose `lettering`, what the store can write on them: `any` (in shell or by laser), `no_shell` (copper and brass) or `none` (painted tile, which cannot be engraved). It is read from the words of the category and of the name (`App\Support\Lettering`).

Customer products expose `in_stock` as a boolean. The server uses the Online-store balance plus enabled sources whose product visibility is on. Warehouse stock contributes at most the remaining admin grant. Only products with no location balance rows use the legacy balance. Customer catalog, wishlist, cart, checkout and order responses omit stock counts ([ADR 0004](../decisions/0004-stock-at-order-confirmation.md)).

Auth: none

Body: none

Success `200`:

```json
{
  "message": "Products retrieved successfully.",
  "data": {
    "products": [
      {
        "id": 1,
        "category_id": 1,
        "name": "طاولة خشب مطعّمة بالصدف",
        "english_name": "Mother-of-Pearl Inlaid Wooden Table",
        "old_price": 120,
        "new_price": 95,
        "in_stock": true,
        "image": "table.jpg",
        "status": "available",
        "average_rate": 4.5,
        "category": {
          "id": 1,
          "name": "Woodwork"
        }
      }
    ]
  }
}
```

### POST `/customers/products/details`

Get one visible product by id, even when its available online stock reaches zero.

`data.product.in_stock` controls whether customers can add the product. When it is `false`, the product page shows no price and offers a custom order ([ADR 0056](../decisions/0056-sold-out-products-stay-visible.md)); the price fields are still sent.
`data.product.max_quantity` gives the effective FR-002 limit before subtracting cart contents.
The [global limit](../backend/config/cart.php) caps any product override. Exactly one
available online unit sets the maximum to 1. Otherwise the response gives the policy
limit even if the product is sold out. Neither the raw override nor stock counts
are returned. At a maximum of 1, omit the stepper and add one unit ([ADR 0051](../decisions/0051-product-order-limits.md)).

`details` is the Arabic description. `details_en` is the staff's English one, or `null`; the English interface then has to show `details` ([ADR 0038](../decisions/0038-product-names-in-the-interface-language.md)). The staff's product forms write it; the storefront does not show it yet. Every customer product with `details` carries `details_en`.

Auth: none

Body:

```json
{
  "product_id": 1
}
```

Also accepted:

- `id` instead of `product_id`

Success `200`:

```json
{
  "message": "Product retrieved successfully.",
  "data": {
    "product": {
      "id": 1,
      "category_id": 1,
      "name": "Handmade Table",
      "details": "طاولة خشب جوز مشغولة يدوياً.",
      "details_en": "A handmade walnut table.",
      "in_stock": true,
      "max_quantity": 5,
      "category": {
        "id": 1,
        "name": "Woodwork"
      }
    }
  }
}
```

### POST `/customers/products/by-category`

List visible products with positive available online stock for one category, using the same eligibility rule as `/customers/search`.

Auth: none

Body:

```json
{
  "category_id": 1
}
```

Also accepted:

- `id` instead of `category_id`

Success `200`:

```json
{
  "message": "Products retrieved successfully.",
  "data": {
    "category": {
      "id": 1,
      "name": "Woodwork"
    },
    "products": [
      {
        "id": 1,
        "category_id": 1,
        "name": "Handmade Table"
      }
    ]
  }
}
```

## Customer Protected

All endpoints in this section require the customer cookie session:

```http
Cookie: customer session cookie
```

The session must belong to a user with actor type `customers`. Mutations also require the URL-decoded `XSRF-CUSTOMER` cookie in `X-XSRF-TOKEN`.

### GET `/customers/carts/in-progres`

Get the latest cart for the logged-in customer where `status = in-progres`.

Cart and line totals in this response are a current-price quote. Each product
line retains `sum_price` as its recorded line amount;
`current_unit_price`, `current_sum_price`, and `price_changed` show the current
catalog price and whether it differs from that recorded amount. The cart also
includes `price_review_required` and the current `price_review_token`.
The totals leave out lines with `in_stock: false`, whose price the cart does not
show ([ADR 0056](../decisions/0056-sold-out-products-stay-visible.md)).

Auth: customer cookie session

Body: none

Success `200` when cart exists:

```json
{
  "message": "In progress cart retrieved successfully.",
  "data": {
    "cart": {
      "id": 5,
      "customer_id": 1,
      "status": "in-progres",
      "coupon_name": null,
      "total_price_before_coupon": 90,
      "total_price_after_coupon": 90,
      "price_review_required": true,
      "price_review_token": "<64-character HMAC-SHA256 token>"
    },
    "product_carts": [
      {
        "id": 9,
        "cart_id": 5,
        "count": 1,
        "sum_price": 95,
        "current_unit_price": 90,
        "current_sum_price": 90,
        "price_changed": true,
        "product_id": 1,
        "product": {
          "id": 1,
          "name": "Handmade Table"
        }
      }
    ]
  }
}
```

Success `200` when no cart exists:

```json
{
  "message": "No in progress cart found.",
  "data": {
    "cart": null,
    "product_carts": []
  }
}
```

Note:

- The route path is spelled `in-progres` in code, not `in-progress`
- An in-progress cart expires seven days after its most recent item add, remove,
  or quantity change. Exactly seven days is expired. Reads and coupon changes do
  not extend that window; adding to an expired cart creates a new in-progress cart.

### GET `/customers/orders/latest`

Get the latest customer orders. This endpoint treats orders as carts whose status is not `in-progres`.

Auth: customer cookie session

Query params:

- `limit` optional integer from `1` to `20`
- default `limit` is `3`
- use `?limit=1` if the frontend only needs the single most recent order

Body: none

Success `200` when orders exist:

```json
{
  "message": "Latest orders retrieved successfully.",
  "data": {
    "orders": [
      {
        "id": 3,
        "order_number": "ORD-20260414-0003",
        "status": "processing",
        "coupon_name": "COAST5",
        "feedback": "Order in progress.",
        "rate": 4,
        "note": "Deliver after 6 PM.",
        "secondary_phone": "0999333333",
        "items_count": 1,
        "products_count": 1,
        "total_price": 124.99,
        "total_price_before_coupon": 94.99,
        "total_price_after_coupon": 89.99,
        "shipping": {
          "id": 3,
          "country": "Syria",
          "street": "Port Avenue",
          "city": "Tartus",
          "zip_code": "30031",
          "shipping_type": "standard",
          "created_at": "2026-04-14T20:44:39.000000Z",
          "updated_at": "2026-04-14T20:44:39.000000Z"
        },
        "product_carts": [
          {
            "id": 3,
            "cart_id": 3,
            "product_id": 5,
            "count": 1,
            "sum_price": 89.99,
            "created_at": "2026-04-14T20:44:39.000000Z",
            "updated_at": "2026-04-14T20:44:39.000000Z",
            "product": {
              "id": 5,
              "name": "Ceramic Vase",
              "image": "ceramic-vase.jpg",
              "status": "available",
              "old_price": 48,
              "new_price": 39
            }
          }
        ],
        "created_at": "2026-04-14T20:44:39.000000Z",
        "updated_at": "2026-04-14T20:44:39.000000Z"
      }
    ]
  }
}
```

Success `200` when the customer has no previous orders:

```json
{
  "message": "No previous orders found.",
  "data": {
    "orders": []
  }
}
```

Notes:

- The endpoint excludes carts with status `in-progres`
- Orders are returned newest first
- The response is scoped to the logged-in customer only
- `order_number` preserves the stored number. New and fallback numbers use `ORD-YYYYMMDD-XXXX` with the business date of placement, or the business date of creation if placement is missing.
- `total_price` matches «طلباتي». New orders charge only the merchandise after the coupon. Older orders include charges accepted at checkout, rounded to the cent (the example above includes a saved $35 shipping fee). `total_price_before_coupon` and `total_price_after_coupon` are merchandise only.
- `status` and `shipping.shipping_type` are the stored values, without labels

### GET `/customers/carts/rate-feedbacks`

List the signed-in customer's own order ratings, read from the order's legacy `rate` and `feedback` columns. Store ratings sent through `POST /customers/store-feedback` are in `GET /customers/reviews/mine`.

Auth: customer cookie session

Body: none

Success `200`:

```json
{
  "message": "Cart rates and feedback retrieved successfully.",
  "data": {
    "carts": [
      {
        "id": 3,
        "customer_id": 1,
        "customer_name": "Ahmad Ali",
        "rate": 5,
        "feedback": "Excellent",
        "created_at": "2026-05-05T00:00:00.000000Z",
        "updated_at": "2026-05-05T00:00:00.000000Z"
      }
    ]
  }
}
```

### POST `/customers/carts/apply-coupon`

Apply a coupon to the current in-progress cart.

Auth: customer cookie session

Body:

```json
{
  "code": "SAVE10"
}
```

Also accepted:

- `coupon_code`
- `coupon_name`

Notes:

- The code is uppercased automatically before validation
- Returns `404` if the customer has no in-progress cart
- Returns `404` if the coupon is not found for that customer

Success `200`:

```json
{
  "message": "Coupon applied successfully.",
  "data": {
    "cart": {
      "id": 5,
      "coupon_name": "SAVE10",
      "total_price_before_coupon": 95,
      "total_price_after_coupon": 85.5
    },
    "product_carts": [
      {
        "id": 9,
        "product_id": 1,
        "count": 1,
        "sum_price": 95
      }
    ]
  }
}
```

### POST `/customers/carts/remove-coupon`

Remove the coupon from the current in-progress cart. The cart is priced again
without it, and a price review the customer approved with the coupon no longer
holds (the cart's pricing revision advances).

Auth: customer cookie session

Body: none

Notes:

- Returns `404` (`No in progress cart found.`) if the customer has no in-progress cart
- A cart without a coupon answers `200` too and stays as it is

Success `200`:

```json
{
  "message": "Coupon removed successfully.",
  "data": {
    "cart": {
      "id": 5,
      "coupon_name": null,
      "total_price_before_coupon": 95,
      "total_price_after_coupon": 95
    },
    "product_carts": [
      {
        "id": 9,
        "product_id": 1,
        "count": 1,
        "sum_price": 95
      }
    ]
  }
}
```

### GET `/customers/addresses`

List addresses owned by the logged-in customer.

Auth: customer cookie session

Body: none

Success `200`:

```json
{
  "message": "Addresses retrieved successfully.",
  "data": {
    "addresses": [
      {
        "id": 1,
        "customer_id": 1,
        "country": "Syria",
        "street": "Baghdad Street",
        "city": "Damascus",
        "zip_code": "1000",
        "is_domestic": true
      }
    ]
  }
}
```

`is_domestic` is `false` for an address outside Syria, by the rule of an order's `is_domestic`. Checkout uses it to say how an order there is shipped and paid.

### POST `/customers/addresses`

Create a new address for the logged-in customer.

Send `country` as an uppercase ISO 3166-1 alpha-2 code from the [country list](../backend/resources/countries.json). An invalid value returns `422` with `errors.country`. Existing addresses and order snapshots may still contain free text.

`zip_code` is optional. A country in the list's `withoutPostalCodes`, such as Syria, keeps none, whatever is sent, in an order's address too ([ADR 0050](../decisions/0050-address-country-codes.md)).

Auth: customer cookie session

Body:

```json
{
  "country": "DE",
  "street": "Sonnenallee 112",
  "city": "Berlin",
  "zip_code": "12045"
}
```

Also accepted:

- `zipCode` instead of `zip_code`

Success `201`:

```json
{
  "message": "Address created successfully.",
  "data": {
    "address": {
      "id": 1,
      "customer_id": 1,
      "country": "DE",
      "street": "Sonnenallee 112",
      "city": "Berlin",
      "zip_code": "12045",
      "is_domestic": false
    }
  }
}
```

### PUT `/customers/addresses/{address}`

Change one address owned by the logged-in customer. Every field is sent again, with the rules of `POST /customers/addresses`. Orders keep their own copy of the delivery address, so an edit does not change a placed order.

Auth: customer cookie session

Body: as `POST /customers/addresses`.

Success `200`: `{"message": "Address updated successfully.", "data": {"address": {…}}}` with the saved address.

Errors: `404` `Address not found for your account.` when the address does not exist or belongs to another customer; `422` `Validation failed.` with `errors` per field.

### POST `/customers/addresses/delete`

Delete one address owned by the logged-in customer.

Auth: customer cookie session

Body:

```json
{
  "address_id": 1
}
```

Also accepted:

- `id` instead of `address_id`

Success `200`:

```json
{
  "message": "Address deleted successfully.",
  "data": {
    "address": {
      "id": 1,
      "customer_id": 1,
      "country": "Syria",
      "street": "Baghdad Street",
      "city": "Damascus",
      "zip_code": "1000"
    }
  }
}
```

Possible errors:

- `404` address not found for this customer

### GET `/customers/wish-lists`

List wishlist rows for the logged-in customer.

Auth: customer cookie session

Body: none

Success `200`:

```json
{
  "message": "Wishlist retrieved successfully.",
  "data": {
    "wish_lists": [
      {
        "id": 1,
        "customer_id": 1,
        "products_id": 1,
        "product": {
          "id": 1,
          "name": "Handmade Table",
          "category": {
            "id": 2,
            "name": "Traditional Gifts"
          }
        }
      }
    ]
  }
}
```

Each `product` carries its `category`, which the wishlist page shows by name.

### POST `/customers/wish-lists`

Add a product to wishlist.

Auth: customer cookie session

Body:

```json
{
  "product_id": 1
}
```

Also accepted:

- `products_id` instead of `product_id`

Success `201` when created:

```json
{
  "message": "Product added to wishlist successfully.",
  "data": {
    "wish_list": {
      "id": 1,
      "customer_id": 1,
      "products_id": 1,
      "product": {
        "id": 1,
        "name": "Handmade Table"
      }
    }
  }
}
```

Success `200` when already exists:

```json
{
  "message": "Product is already in wishlist.",
  "data": {
    "wish_list": {
      "id": 1,
      "customer_id": 1,
      "products_id": 1
    }
  }
}
```

### DELETE `/customers/wish-lists/{wishList}`

Remove one of the signed-in customer's wishlist rows. `{wishList}` is the row `id` from `GET /customers/wish-lists`, not the product id.

Auth: customer cookie session

Success `200`:

```json
{
  "message": "Product removed from wishlist successfully."
}
```

`404` when no row with that id belongs to this customer (already removed, or another customer's):

```json
{
  "message": "Wishlist item not found for your account."
}
```

### POST `/customers/product-carts`

Add one product to the current cart. If no in-progress cart exists, the service creates one.

A product that is already in the cart raises the count of its row, and `product_cart` is that row. A cart from
before this rule can hold two rows of one product: they become one when it is added again.

`count` defaults to 1. The server checks the added quantity plus what the cart has of the
same product against the current
online stock and per-product order limit. Adding does not reserve stock.
Order confirmation rechecks availability and allocates stock.

The storefront maps these response codes to copy in the page language. The API
returns an English `message`. Only `cart_quantity_limit` includes the effective
`max_quantity` and the customer's own `cart_count` for this product at the top level. Stock refusals include no quantity.

| HTTP | `code` | Reason |
| --- | --- | --- |
| 404 | `product_unavailable` | The product is hidden or its category is inactive. |
| 409 | `sold_out` | No online stock remains. |
| 409 | `insufficient_stock` | The combined quantity exceeds current online stock. |
| 422 | `cart_quantity_limit` | The combined quantity exceeds the order limit. Also returned in `errors.count`. |

Auth: customer cookie session

Body:

```json
{
  "product_id": 1,
  "count": 2
}
```

Also accepted:

- `id` instead of `product_id`

Success `201`:

```json
{
  "message": "Product added to cart successfully.",
  "data": {
    "cart": {
      "id": 5,
      "customer_id": 1,
      "status": "in-progres",
      "total_price_before_coupon": 190,
      "total_price_after_coupon": 190
    },
    "product_cart": {
      "id": 9,
      "cart_id": 5,
      "count": 2,
      "sum_price": 190,
      "product_id": 1,
      "product": {
        "id": 1,
        "name": "Handmade Table"
      }
    }
  }
}
```

### POST `/customers/product-carts/plus-one`

Increase a product cart row quantity by 1. The same product visibility, stock and
order limit checks and error codes as adding a product apply.

Auth: customer cookie session

Body:

```json
{
  "product_cart_id": 9
}
```

Also accepted:

- `id` instead of `product_cart_id`

Success `200`:

```json
{
  "message": "Product cart quantity increased successfully.",
  "data": {
    "cart": {
      "id": 5,
      "total_price_before_coupon": 285,
      "total_price_after_coupon": 285
    },
    "product_cart": {
      "id": 9,
      "count": 3,
      "sum_price": 285,
      "product_id": 1
    }
  }
}
```

Possible errors:

- `404` product cart row not found for the logged-in customer's in-progress cart

### POST `/customers/product-carts/minus-one`

Decrease a product cart row quantity by 1. If quantity reaches zero, the row is deleted.

Auth: customer cookie session

Body:

```json
{
  "product_cart_id": 9
}
```

Also accepted:

- `id` instead of `product_cart_id`

Success `200` when row still exists:

```json
{
  "message": "Product cart quantity decreased successfully.",
  "data": {
    "cart": {
      "id": 5,
      "total_price_before_coupon": 190,
      "total_price_after_coupon": 190
    },
    "product_cart": {
      "id": 9,
      "count": 2,
      "sum_price": 190,
      "product_id": 1
    }
  }
}
```

Success `200` when row is removed:

```json
{
  "message": "Product removed from cart successfully.",
  "data": {
    "cart": {
      "id": 5,
      "total_price_before_coupon": 0,
      "total_price_after_coupon": 0
    },
    "product_cart": null
  }
}
```

### POST `/customers/product-carts/delete`

Remove one product cart row completely.

Auth: customer cookie session

Body:

```json
{
  "product_cart_id": 9
}
```

Also accepted:

- `id` instead of `product_cart_id`

Success `200`:

```json
{
  "message": "Product removed from cart successfully.",
  "data": {
    "cart": {
      "id": 5,
      "total_price_before_coupon": 0,
      "total_price_after_coupon": 0
    },
    "product_cart": null
  }
}
```

Possible errors:

- `404` product cart row not found for the logged-in customer's in-progress cart

### POST `/customers/contact-us`

Create a contact-us message for the logged-in customer.

Auth: customer cookie session

Body:

```json
{
  "subject": "Question about my order",
  "message": "Please call me back.",
  "description": "Order number 123",
  "type": "inquiry",
  "store_id": 1
}
```

Notes:

- `type` is optional and defaults to `inquiry`
- `store_id` is optional and lets the frontend attach the message to a specific store
- `linked_type` and `linked_id` together identify the customer's own `order`, `return_request` or `special_order`. Only the admin receives a `special_order` contact on the staff side, even when a store is specified. This applies to both the support conversation and its Contact inbox entry.
- Every message puts one entry, live, in the bell of each person who answers it; the entry opens the conversation. The same request sent again within minutes opens its own conversation without a second entry.

Success `201`:

```json
{
  "message": "Contact message sent successfully.",
  "data": {
    "contact_us": {
      "id": 1,
      "customer_id": 1,
      "store_id": 1,
      "subject": "Question about my order",
      "message": "Please call me back.",
      "description": "Order number 123",
      "type": "inquiry",
      "status": "new",
      "is_read": false,
      "reply": null
    }
  }
}
```

### POST `/customers/special-orders`

Send a custom order («طلب مخصص», spec #245): product lines, a budget and an optional photo. Or send a wholesale request («طلب جملة», #259): product lines, the organization and delivery, and an optional budget, extras and photo.

Auth: customer cookie session

Body (`multipart/form-data`; the rules are in `StoreSpecialOrderRequest`):

```
type=custom
lines[0][product_id]=3
lines[0][quantity]=2
lines[0][description]=Engrave the family name in the middle.
lines[1][quantity]=1
lines[1][description]=A walnut side table inlaid with mother-of-pearl
budget=450
photo=<file>
```

A wholesale request (`type=wholesale`) adds:

```
organization[name]=Jasmine Hotel
organization[type]=hotel
contact[phone]=+963 944 123 456
delivery[city]=Damascus
delivery[date]=2027-01-20
budget=6000
budget_basis=total
customizations[]=logo
customizations[]=gift_wrap
```

Rules:

- `type` is `custom` or `wholesale`
- `lines` holds 1 to 20 lines. A line without `product_id` is «أخرى»: its `description` is then required. On a line with a catalog product the description is optional
- `product_id` must be a product customers can see online; `quantity` is a whole number up to 99999, from 1 in a custom order and from 2 (`SpecialOrder::WHOLESALE_MIN_PER_PRODUCT`) on every line of a wholesale request; `description` is at most 2000 characters
- `budget` is a number above zero, required in a custom order and optional in a wholesale request
- Wholesale only (dropped from a custom order): `organization[name]` (at most 120 characters), `organization[type]` (`hotel`, `restaurant`, `company`, `retailer`, `public`, `other`), `contact[phone]` (digits, spaces, `+`, `(`, `)`, `-`, at least 7 digits, at most 30 characters) and `delivery[city]` (at most 80) are required. `delivery[date]` is optional, `Y-m-d`, after today in the site's time zone (`APP_SITE_TIMEZONE`, Asia/Damascus). `budget_basis` is `total` (the default) or `unit`, kept only with a budget. `customizations[]` («ملاحظات على الطلب») holds any of `logo`, `gift_wrap`, `card`, `other`. With `other` («أخرى»), `notes` is required (the customer's note, at most 2000 characters, `422` on `notes` when missing or blank); without it `notes` is dropped. Whether the note stays required is open question 6 on #244
- `photo` is optional and must be an uploaded image file: JPG, PNG or WEBP, at most 10 MB. Any other file, or a string such as a URL, gets `422`
- The admin gets a `طلب مخصص جديد #{id}` notification, or `طلب جملة جديد #{id}` with the organization's name in its description, whose link opens the request: `/admin/special-requests?request={id}`

Success `201`:

```json
{
  "message": "Special order created successfully.",
  "data": {
    "special_order": {
      "id": 12,
      "type": "custom",
      "customer_status": "pending",
      "items": [
        {
          "position": 1,
          "product": { "id": 3, "name": "صينية نحاس", "english_name": "Copper Tray", "image_url": "/storage/copper-tray.jpg" },
          "product_name": "صينية نحاس",
          "quantity": 2,
          "description": "Engrave the family name in the middle."
        },
        { "position": 2, "product": null, "product_name": null, "quantity": 1, "description": "A walnut side table inlaid with mother-of-pearl" }
      ],
      "budget": 450,
      "budget_basis": null,
      "organization": null,
      "contact": null,
      "delivery": null,
      "customizations": [],
      "notes": null,
      "agreed_price": null,
      "rejection_reason": null,
      "photo_url": "/storage/special-orders/1JkQzX8vT2.png",
      "restoration": null,
      "legacy": null,
      "created_at": "2026-12-11T09:00:00.000000Z",
      "updated_at": "2026-12-11T09:00:00.000000Z"
    }
  }
}
```

The shape (`SpecialOrderPresenter`):

- `status` (admin shape only; the customer never sees the internal stage) is one stage of `SpecialOrderStatus`: before the decision `new`, `in_progress`, `replied`, `awaiting_quote`, `awaiting_customer`; after acceptance `processing`, `shipped`, `completed`; or the ends `closed` («مغلق»: the inquiry ended, or the customer chose not to go on, before acceptance), `rejected` («مرفوض»: the store declined the order) and `cancelled`. A legacy row saved as `مغلق` reads as `closed`, an unknown or empty status as `new`
- The customer response includes stage_dates with processing (acceptance), shipped and completed (delivery) timestamps. Unreached or unrecorded dates are null. The first stage uses created_at.
- `customer_status` is what the customer sees: `pending` for every stage before the decision, else the stage
- A wholesale request fills `budget_basis` (`total` or `unit`, `null` without a budget), `organization` `{ name, type }`, `contact` `{ name, phone }` (the name is the account's), `delivery` `{ date: "Y-m-d" | null, city }` , `customizations` and `notes` (the note of `other`, else `null`). A custom order has `null` in each, and `[]` in `customizations`
- `restoration` is `null`, or marks a restoration request («طلب ترميم», #415), which keeps `type` `custom` and is sent with [`POST /customers/restoration-requests`](#post-customersrestoration-requests). It then has `items: []` and `null` in `budget`, `photo_url` and `notes`:

  ```json
  {
    "note": "The corner fell off.",
    "pictures": [
      { "kind": "original", "url": "/api/customers/special-orders/12/pictures/original" },
      { "kind": "marked", "url": "/api/customers/special-orders/12/pictures/marked" },
      { "kind": "proposal", "url": "/api/customers/special-orders/12/pictures/proposal" }
    ],
    "has_proposal": true
  }
  ```

  `pictures` holds only those that exist, in this order: the photo, the photo with the damage outlined (missing when the customer described it in words), and the proposed restoration (missing when `has_proposal` is `false`). `note` is `null` when the customer wrote none
- `rejection_reason` (customer shape only): the admin's reason on a `rejected` request, else `null` (owner, 12 Dec 2026). The closing note, the cancellation reason and the reply never reach the customer
- `product` is `null` for «أخرى», and once the product is deleted; `product_name` keeps the name it had when the order was sent
- `product.english_name` is the name the English interface shows, else `null` for `product.name` ([ADR 0038](../decisions/0038-product-names-in-the-interface-language.md)). `product_name` keeps the Arabic name only
- A request sent with the single-field form before #258 has no lines: it reads as one «أخرى» line (its description, or its category) with quantity 1, and `legacy` keeps `{ category, variants }`

### GET `/customers/special-orders`

The signed-in customer's own custom orders and wholesale requests, newest first («طلباتي», #261).

Auth: customer cookie session. A guest gets `401`.

Success `200`: `{ "message": "Special orders retrieved successfully.", "data": { "special_orders": [ ... ] } }`, each in the shape of `POST /customers/special-orders`.

The page shows `customer_status`: `pending` reads «وصلنا طلبك» / "We have your request"; then `processing` «قيد التجهيز», `shipped` «تم الشحن», `completed` «تم التسليم», `cancelled` «ملغي», `rejected` «مرفوض», `closed` «مغلق». `agreed_price` is set once the request is accepted.

### GET `/customers/special-orders/{specialOrder}`

One of the customer's own requests, in the same shape under `data.special_order`. Another customer's request, or an id that does not exist, gets `404` (`Special order not found for your account.`); a guest gets `401`.

### GET `/customers/special-orders/{specialOrder}/pictures/{original|marked|proposal}`

A JPEG of the customer's own restoration request, through the session: `Cache-Control: no-store, private`, and no public address. `404` for another customer's request, and for a picture the request does not have.

## Portal APIs

This section documents the newer portal APIs added to complete the full website flows for the customer account area, checkout, admin panel, and store manager dashboard.

Common normalized values used in the portal APIs:

- Order statuses: `new`, `processing`, `shipped`, `completed`, `cancelled`, `returned`, `refused` (refused at delivery, «مرفوض عند الاستلام»; its tracking ends with a `refused` step in place of `completed`)
- Checkout accepts only `cash_on_delivery`. The cart summary and customer, online manager and backoffice orders return `payment_method`, `payment_method_label` (Arabic) and `payment_method_label_en` (English). Use the server labels for display and the key for submission or filtering. Existing orders can still report `credit_card`, `paypal`, `bank_transfer` or `unknown`.
- User/store statuses: `active`, `disabled`
- Product statuses: `active`, `hidden`, `out_of_stock`
- Message statuses: `new`, `in_progress`, `replied`, `closed`
- Review statuses: `pending`, `published`, `rejected`

### GET `/customers/search`

Search products by their Arabic and English names and their category's. The supplying branch is never matched, filtered or sent ([ADR 0041](../decisions/0041-shop-branch-visibility.md)).

With `q` the products come closest first: a product's name counts before its category's. The spelling is free: «ال», أ إ آ ا, ة ه, ى ي, vowel signs, ٠-٩ and 0-9, common plurals, other words for the same thing («شنطة», «شنتة»), the beginning of a word, and one mistake in a word of five letters or more, «ال» not counted (so «عمبر» does not find «عنبر»). When no product has every word, the ones that have the most are sent. Words that name nothing in the shop give an empty list. The answer is the same shape whether the search engine or the database found the products ([ADR 0062](../decisions/0062-product-search-with-meilisearch.md)). Without `q` the products come in the order they were added.

By default, guests and signed-in customers get every matching visible product with `in_stock: true`, once per product. The server applies no limit or pagination. The shop filters and sorts this complete list before taking a page. Each product includes `english_name` for the English interface, falling back to `name` when null ([ADR 0038](../decisions/0038-product-names-in-the-interface-language.md)).

Search, category results and similar products return the mean of the product's public reviews under [ADR 0031](../decisions/0031-review-moderation-policy.md) as `average_rate`, or `null` when there are none. The shop compares this value to the selected minimum before rounding.

The inventory service computes availability from available Online-store stock plus enabled sources where the product is visible. Reserved units are excluded once. The warehouse contributes at most its available stock and remaining allowance. Only products with **no** location balance rows use the legacy `products.amount`. Even a single zero balance prevents that fallback ([ADR 0006](../decisions/0006-location-stock-and-online-manager.md)).

Auth: none

Query params:

- `q` optional free-text search. The first ten words within the first 200 characters count
- `category_id` optional category filter
- `sold_out` optional: `1` returns the matching visible products with `in_stock: false` instead («غير متوفر حالياً», [ADR 0056](../decisions/0056-sold-out-products-stay-visible.md)). The price fields are still sent, and the shop does not show them
- `store_id`, `store` and `in_stock` are ignored

Body: none

Success `200`:

```json
{
  "message": "Search results retrieved successfully.",
  "data": {
    "query": "mirror",
    "products": [
      {
        "id": 1,
        "name": "Mosaic Mirror",
        "english_name": null,
        "image": "mirror.jpg",
        "price": 120,
        "old_price": 120,
        "new_price": 120,
        "in_stock": true,
        "status": "active",
        "status_label": "نشط",
        "average_rate": 4.7,
        "category": {
          "id": 3,
          "name": "Handmade Decor"
        }
      }
    ]
  }
}
```

### POST `/visual-search`

Search the public product catalog by an uploaded image. The service compares the whole photo, and when that is not sure, 13 parts of it too, so a piece that is small in the photo is found as well ([ADR 0069](../decisions/0069-the-photo-search-looks-at-the-photo-whole-and-in-parts.md)). FastAPI returns indexed `product_images.id` hits at or above its `VISUAL_SEARCH_MIN_SCORE` threshold; Laravel resolves each hit against the current gallery, drops stale image IDs and hidden products, keeps the highest-scoring image per product, puts the closest product first, then the three next closest of any kind, then the others of its kind, each group by match score ([ADR 0068](../decisions/0068-the-photo-search-lists-the-closest-then-the-same-kind.md)), and then paginates. Out-of-stock products stay in the results with `in_stock: false`. Laravel calls the service with the shared `X-API-Key` (`VISUAL_SEARCH_API_KEY`).

Auth: none

Content type: `multipart/form-data`

Form fields:

- `file` required image file (`JPEG`, `PNG`, or `WebP`, up to 10 MB)
- `page` optional page number (default `1`)
- `per_page` optional result count (default `10`)

Out-of-range or non-numeric paging is clamped (`page` to 1 through 10000, `per_page` to 1 through 100) rather than rejected, so a `422` always concerns the file.

Success `200`:

```json
{
  "query_id": 4281,
  "service_available": true,
  "results": [
    {
      "product": {
        "id": 1,
        "name": "مرآة موزاييك",
        "english_name": "Mosaic Mirror",
        "price": 120,
        "currency": "USD",
        "in_stock": true,
        "thumbnail_url": "https://example.test/storage/product-images/mirror-front.jpg",
        "category": { "id": 3, "name": "ديكور يدوي", "english_name": "Handmade Decor" }
      },
      "product_image_id": 17,
      "matched_image_url": "https://example.test/storage/product-images/mirror-side.jpg",
      "similarity_score": 0.91,
      "group": "closest",
      "rank": 1
    }
  ],
  "pagination": {
    "page": 1,
    "per_page": 10,
    "total_pages": 1,
    "total_results": 1
  }
}
```

`group` is `closest` for the first result, `close` for the three after it, and `same_kind` for the other products whose category begins with the same Arabic word as the closest one's. The remaining matches of other kinds are left out. When the closest product scores below 0.6, or fewer than two products would be `same_kind`, all matches after the first are `close`. `rank` is the place among all results, from 1.

An image with no match above the threshold returns `200` with an empty `results` array.

Errors always answer JSON, with an Arabic `message` and a stable `code` that the storefront maps to its Arabic or English copy ([ADR 0024](../decisions/0024-visual-search-unavailable-503.md)):

| Status | `code` | When |
| --- | --- | --- |
| `413` | `file_too_large` | The file exceeds 10 MB, or PHP refused it as larger than `upload_max_filesize`/`post_max_size` |
| `422` | `unsupported_file` | `file` is missing or is not a JPEG, PNG, or WebP image (`errors` lists the failed rules) |
| `429` | | More than 30 searches per minute |
| `503` | `visual_search_unavailable` | The service is unconfigured, unreachable, or answered with an error; the body keeps `service_available: false`, empty `results`, and zero-total `pagination` |

PHP's defaults (`upload_max_filesize=2M`, `post_max_size=8M`) reject most 10 MB photos before Laravel sees them; load `backend/php/uploads.ini` as described in `backend/.env.example`.

### POST `/visual-search/click`

Record a customer click on a ranked visual-search product. This public endpoint accepts `query_id`, `product_id`, `result_position`, and `similarity_score` (`-1` through `1`) as JSON and responds with `202 { "logged": true }`.

### GET `/customers/categories/{category}/products`

Return the same products as `/customers/search?category_id={category}`, with positive available online stock. An active category with no eligible products returns an empty list. Missing or inactive categories return `404`.

Integration note: use on the customer category page and category-specific landing sections.

Auth: none

Path params:

- `category` category id

Body: none

Success `200`:

```json
{
  "message": "Category products retrieved successfully.",
  "data": {
    "category": {
      "id": 3,
      "name": "Handmade Decor",
      "english_name": null
    },
    "products": [
      {
        "id": 1,
        "name": "Mosaic Mirror",
        "price": 120
      }
    ]
  }
}
```

### GET `/customers/account`

Return the customer account dashboard summary.

Integration note: use on the account landing page that shows profile info, counts, and recent orders.

Auth: customer cookie session

Body: none

Success `200`:

```json
{
  "message": "Account summary retrieved successfully.",
  "data": {
    "profile": {
      "id": 1,
      "first_name": "Rama",
      "last_name": "Ali",
      "full_name": "Rama Ali",
      "email": "customer@example.com",
      "phone": "0999555555",
      "address": "Damascus",
      "type": "customers",
      "status": "active",
      "status_label": "نشط",
      "profile_photo_url": null
    },
    "stats": {
      "orders_count": 5,
      "wish_list_count": 2,
      "reviews_count": 1,
      "addresses_count": 3
    },
    "latest_orders": []
  }
}
```

### GET `/customers/profile`

Load the editable profile for the logged-in customer.

Integration note: use on the account profile/settings page before opening the edit form.

Auth: customer cookie session

Body: none

Success `200`:

```json
{
  "message": "Profile retrieved successfully.",
  "data": {
    "profile": {
      "id": 1,
      "first_name": "Rama",
      "last_name": "Ali",
      "full_name": "Rama Ali",
      "email": "customer@example.com",
      "pending_email": null,
      "phone": "0999555555",
      "address": "Damascus",
      "type": "customers",
      "status": "active",
      "status_label": "نشط",
      "profile_photo_url": "/storage/profile-photos/abc123.jpg"
    },
    "profile_photo_limits": {
      "max_bytes": 5242880,
      "types": ["image/jpeg", "image/png", "image/webp"]
    }
  }
}
```

`pending_email` is the new email that waits for its confirmation, or `null`: also
when its link has expired.
`profile_photo_url` is `null` when the customer has no photo.
`profile_photo_limits` is the upload rule of `POST /customers/profile/photo`
(`ProfilePhotoService` in the backend), so the form checks the same limit.

### PUT `/customers/profile`

Update the logged-in customer profile.

Integration note: use on the account profile edit form submit.

Auth: customer cookie session

Body:

```json
{
  "first_name": "Rama",
  "last_name": "Ali",
  "email": "new@example.com",
  "phone": "0999555555",
  "address": "Bab Touma, Damascus"
}
```

All fields are optional. Everything except `email` is saved at once. A new `email` waits in `pending_email`, and the
account keeps the current one until the customer opens the link sent to the new one, within `OneTimeLink::HOURS`
([ADR 0055](../decisions/0055-account-activation-by-email.md)). `Accept-Language` sets the language of that email.

- The same new `email` again: a new link. Another one: a new link, and the earlier address no longer waits. Either way the
  earlier link stops working.
- The current `email`, in any letter case: neither starts nor ends a change.
- An `email` of another account: the same answer. No email goes out, unless nobody activated that account.

Success `200`:

```json
{
  "message": "Profile updated successfully.",
  "data": {
    "profile": {
      "id": 1,
      "full_name": "Rama Ali",
      "email": "customer@example.com",
      "pending_email": "new@example.com"
    }
  }
}
```

Rate limits (`backend/config/auth.php`), for requests with a new `email` only: per account, `EMAIL_CHANGES_PER_ACCOUNT` an hour, and per IP as
for `POST /customers/activation-link`, answered with `429` and `"error_code": "rate_limited"`, and nothing is saved; per
address, `ACCOUNT_EMAILS_PER_ADDRESS` an hour, which the answer never shows.

### DELETE `/customers/profile/pending-email`

Cancel a new email that waits. Its link stops working. Without one, nothing happens.

Auth: customer cookie session

Success `200`: `{ "message": "Email change cancelled.", "data": { "profile": { ... } } }`, as `PUT /customers/profile`.

### PUT `/customers/profile/password`

Change the logged-in customer password. It ends every session of the account and a new email that waits (`pending_email`).

Integration note: use on the account password-change form.

Auth: customer cookie session

Body:

```json
{
  "current_password": "password123",
  "password": "new-password123",
  "password_confirmation": "new-password123"
}
```

Success `200`:

```json
{
  "message": "Password updated successfully."
}
```

Possible errors:

- `422` current password is incorrect

### POST `/customers/profile/password-link`

Send the link of `POST /customers/password-reset-link` to the email of the signed-in account. The earlier link stops
working. The page offers it when `has_password` is `false` ([ADR 0057](../decisions/0057-google-sign-in-through-our-own-client.md)).

Auth: customer cookie session

Body: none, and an address in it is ignored. `Accept-Language` sets the language of the email.

Success `202`: `{ "message": "Check your email to continue." }`

Past a limit `429`, and nothing is sent: `{ "error_code": "rate_limited", "message": "Too many requests for an email. Try again later." }`.
The limits and their counts are those of `/customers/password-reset-link`, but this answer also shows the limit per address.

Possible errors: `401` not signed in, `419` missing or stale CSRF token, `500` `Unable to send the email right now.`

### POST `/customers/profile/photo`

Upload the logged-in customer's profile photo, replacing any earlier one. The
earlier file is deleted after the new one is stored.

Auth: customer cookie session

Body: `multipart/form-data` with one `photo` file: JPEG, PNG or WebP, at most
`profile_photo_limits.max_bytes` (5 MB).

Success `200`: the same `data.profile` and `data.profile_photo_limits` as
`GET /customers/profile`, with the new `profile_photo_url`.

```json
{
  "message": "Profile photo updated successfully.",
  "data": {
    "profile": {
      "id": 1,
      "full_name": "Rama Ali",
      "profile_photo_url": "/storage/profile-photos/abc123.jpg"
    },
    "profile_photo_limits": {
      "max_bytes": 5242880,
      "types": ["image/jpeg", "image/png", "image/webp"]
    }
  }
}
```

Possible errors:

- `401` not signed in
- `422` `photo` missing, not a JPEG, PNG or WebP image, or over the size limit
- `429` more than 20 photo changes a minute

### DELETE `/customers/profile/photo`

Remove the logged-in customer's profile photo and delete its file.

Auth: customer cookie session

Body: none

Success `200`: as `POST /customers/profile/photo`, with
`"message": "Profile photo removed successfully."` and `profile_photo_url`
set to `null`.

Possible errors:

- `401` not signed in
- `429` more than 20 photo changes a minute

### POST `/customers/profile/photo/google`

Fetch the picture that Google gave when it opened the account for the first time, and keep it as the profile photo
([ADR 0057](../decisions/0057-google-sign-in-through-our-own-client.md)). It waits for Google, `GoogleClient::PICTURE_SECONDS` at most, and
tries once.

Auth: customer cookie session

Body: none

Success `200`: as `POST /customers/profile/photo`, with `"message": "Profile photo checked."`. `profile_photo_url` is the
photo the account has now: Google's picture, one the customer already had, or `null` when nothing was waiting or the
download failed.

Possible errors:

- `401` not signed in
- `429` more than 20 requests a minute
- `503` the photo could not be stored

### GET `/customers/cart-summary`

Return a current-price cart summary and a signed token for the exact quote.
The cart and checkout use `data.product_carts[].product.english_name` in English.
It follows [ADR 0038](../decisions/0038-product-names-in-the-interface-language.md)
and falls back to `product.name` when null, just as on add and quantity changes.
Each `data.product_carts[]` line carries `in_stock`, `quantity_available` (whether stock
covers the combined quantity of this product), `max_quantity` (the same effective
limit as product details), and `customer_visible` (false once the store hides or deletes
the product, which then cannot be asked for as a custom order either). Add and quantity changes return these fields on the
updated line as well. Subtract the other rows' counts for a line's limit.
When the product maximum is 1, show the saved quantity without a stepper.
Offer a reduction for a saved line above 1 and keep removal available on every line.
If the limit drops below a saved quantity, keep the line visible with the current
limit and allow reductions. At the effective limit or after a limit refusal, the
hint shows that limit and links only to the contact page. Stock refusals replace
the hint with a number-free explanation and an inline contact link.
`total` is the merchandise after discounts. `subtotal`, `discount` and `total` leave out
lines with `in_stock: false`: the cart and checkout show no price for them, and
the order is refused while a line is sold out ([ADR 0056](../decisions/0056-sold-out-products-stay-visible.md)). `shipping_cost` and `wrapping_cost`
remain zero for compatibility. The customer pays shipping separately to the courier.

Integration note: use on the navbar cart badge, mini cart, checkout summary sidebar, and confirmation preview.

Auth: customer cookie session

Body: none

Success `200`:

```json
{
  "message": "Cart summary retrieved successfully.",
  "data": {
    "cart": {
      "id": 5,
      "status": "in-progres"
    },
    "payment_method": "cash_on_delivery",
    "payment_method_label": "الدفع عند الاستلام",
    "payment_method_label_en": "Cash on delivery",
    "count": 2,
    "items_count": 2,
    "products_count": 1,
    "subtotal": 120,
    "discount": 10,
    "price_review_required": true,
    "price_review_token": "<64-character HMAC-SHA256 token>",
    "shipping_cost": 0,
    "wrapping_cost": 0,
    "total": 110,
    "product_carts": [
      {
        "id": 9,
        "cart_id": 5,
        "product_id": 1,
        "count": 2,
        "sum_price": 80,
        "current_unit_price": 60,
        "current_sum_price": 120,
        "price_changed": true,
        "in_stock": true,
        "quantity_available": true,
        "max_quantity": 5,
        "customer_visible": true,
        "product": { "id": 1, "name": "طاولة يدوية", "english_name": "Handmade Table" }
      }
    ]
  }
}
```

`price_review_required` becomes true when a current line total differs from its
recorded `sum_price`. Refresh this endpoint when the customer needs to see the
current quote. The token is bound to the cart, customer, item quantities and
current effective prices, coupon totals, and cart pricing revision. A sold-out line
shows no price, so its price change asks for no review, and a token given while a line
was sold out approves no order.

### POST `/customers/checkout/quote`

With the customer session, send `{"address_id": 1, "shipping_type": "standard"}`.
The address must belong to the customer. On success (`200`), `data` contains
`destination` (country and city), `shipping_type`, and the same subtotal, discount,
zero charges, total and price review fields as the cart summary. An invalid
address, any other shipping type or a supplied `wrapping_type` returns `422`.

### GET `/customers/orders`

List all orders for the logged-in customer.

The historical order below includes its saved shipping fee and the original
charge for its saved gift wrapping option. Order lists and details never apply
a current tariff to an order without a recorded fee.

Integration note: use on the full order-history page.

Auth: customer cookie session

Body: none

Success `200`:

```json
{
  "message": "Orders retrieved successfully.",
  "data": {
    "orders": [
      {
        "id": 12,
        "order_number": "ORD-20260505-0012",
        "status": "completed",
        "status_label": "تم التسليم",
        "payment_method": "cash_on_delivery",
        "payment_method_label": "الدفع عند الاستلام",
        "payment_method_label_en": "Cash on delivery",
        "total_price_after_coupon": 120,
        "shipping_cost": 65,
        "wrapping_cost": 30,
        "total_price": 215,
        "shipping": {
          "shipping_type": "express",
          "shipping_fee": 65,
          "wrapping_type": "gift"
        },
        "store_review": { "rating": 4, "status": "pending" },
        "delivered_at": "2026-12-15T21:30:00.000000Z",
        "return_window": { "ends_at": "2026-12-19T20:59:59Z", "ends_on": "2026-12-19", "open": true }
      }
    ]
  }
}
```

`store_review` is the customer's store rating for that order, or `null`. Its `status` is `published`, `pending` or `hidden`, as in [Customer reviews](#customer-reviews).

`delivered_at` is the recorded delivery (`completed_at`), or `null` for an order delivered before delivery dates were recorded. `return_window` is set only for a domestic `completed` order and is `null` otherwise: `ends_at` is the last instant (UTC) a return can start, `ends_on` the same last day on the site calendar ([ADR 0040](../decisions/0040-business-day.md)), and `open` whether it has not passed yet. See [Returns, refunds, and damaged inventory](#returns-refunds-and-damaged-inventory) for the window. One order (`GET /customers/orders/{cart}`) carries the same two fields. Each of an order's `product_carts` also carries `returned_ordinals`: the unit ordinals a branch accepted back, so a partly returned order shows them; a return request refuses those units.

`is_domestic` is `false` for an order that leaves Syria, by the rule of its invoice. No courier collects money there: the store agrees shipping and payment with the customer, and the confirmation page and the order page say so.

### GET `/customers/orders/{cart}`

Return one order for the logged-in customer.

Integration note: use on the order details page or order confirmation page.

Auth: customer cookie session

Path params:

- `cart` order/cart id

Body: none

Success `200`:

```json
{
  "message": "Order retrieved successfully.",
  "data": {
    "order": {
      "id": 12,
      "order_number": "ORD-20260505-0012",
      "status": "completed",
      "shipping": {
        "recipient_name": "Rama Ali"
      },
      "product_carts": []
    }
  }
}
```

Possible errors:

- `404` order not found for your account

### POST `/customers/orders/{cart}/invoice`

Email the invoice of the signed-in customer's own order again, to the account's current address and in the order's language ([ADR 0054](../decisions/0054-store-emails-through-gmail.md)). No body.

Success `202`: `{ "message": "The invoice is on its way.", "data": { "email": "customer@example.com" } }`. The email is queued, so the answer does not mean it was delivered.

Possible errors:

- `404` order not found for your account
- `409` with `code: "order_cancelled"`: a cancelled order has no invoice to send
- `429` with `code: "invoice_resend_limit"`: the order reached `invoice_resends_per_day` (`config/mail.php`) for this calendar day in site time

### GET `/customers/orders/{cart}/tracking`

Return one order with its `tracking_steps`. The order list (`GET /customers/orders`) and one order (`GET /customers/orders/{cart}`) carry the same `tracking_steps`, so «طلباتي» reads them from there; this route stays for older callers.

The first source receipt confirmed by the online manager (`POST /online-manager/orders/{order}/allocations/{allocation}/receive`) moves a `new` order to `processing` and records the receipt time as `processing_at`. A handoff alone does not start preparation. Repeating a receipt or receiving another source leaves the first date unchanged. A late receipt on a cancelled order leaves it cancelled.

Once every allocation has been received or replaced, the online manager dispatches the order with `POST /online-manager/orders/{order}/ship` and a body such as `{"agreed_shipping_price":"12.50"}`. The required price is a positive USD amount in whole cents. The online manager's order and the dashboard's shipping task payload expose `max_agreed_shipping_price`, the maximum the shipment can store. Invalid prices return `422`. Incomplete assembly or missing shipping details return `409`. The response includes `data.parcel_count` of 1 and `data.order.shipping.agreed_shipping_price`. Retrying while shipped returns the saved price without changing the parcel or sending another announcement.

Customer order details expose `shipping.agreed_shipping_price` separately from the merchandise total. It is null before dispatch and on historical shipments without a recorded agreement. When `shipping.pay_courier_separately` is true, the customer pays this amount directly to the courier on delivery; with `is_domestic: false` no courier collects it, and how it is paid was agreed with the store. For an older order with a saved checkout fee, the agreement is informational and the original fee remains in the total. The agreed price never increases the order total or store revenue.

For both refusal reasons, customer order lists, details and tracking return `shipping.agreed_shipping_price: null` and `shipping.pay_courier_separately: false`. Only staff receive the recorded price and refusal details.

Each step's `date` is when the order reached that stage: `placed_at` for `new`, then the recorded `processing_at`, `shipped_at`, `completed_at`, `refused_at`, `cancelled_at` or `returned_at`. An upcoming step, and a reached step the server holds no date for (a skipped stage, or an order placed before stage dates were recorded), has `date: null`.

Auth: customer cookie session

Path params:

- `cart` order/cart id

Body: none

Success `200`:

```json
{
  "message": "Order tracking retrieved successfully.",
  "data": {
    "order": {
      "id": 12,
      "order_number": "ORD-20260505-0012",
      "status": "processing",
      "tracking_steps": [
        {
          "key": "new",
          "label": "تم استلام الطلب",
          "state": "completed",
          "date": "2026-05-05T10:00:00.000000Z"
        },
        {
          "key": "processing",
          "label": "قيد التجهيز",
          "state": "current",
          "date": "2026-05-06T12:00:00.000000Z"
        },
        {
          "key": "shipped",
          "label": "تم الشحن",
          "state": "upcoming",
          "date": null
        }
      ]
    }
  }
}
```

### POST `/customers/checkout`

Convert the latest `in-progres` cart into an order and create/update shipping details.

Integration note: use on the checkout page submit button and final confirmation flow.

Send `Accept-Language` (`ar` or `en`) with the site's current language. It is saved with the order and sets the language of its emails; a missing or other language means Arabic. A `201` answer has queued one invoice to the account's email ([where emails go](../backend/README.md#emails)), and the order stands even while sending is down. The invoice's button opens `/orders/{id}` on the storefront, which asks a signed-out customer to sign in first.

Send a saved `address_id` or an inline address with the same country code rule as `POST /customers/addresses`. A saved address supplies the country unchanged, including legacy text. If also supplied, an inline country must still be a valid code.

`first_name`, `last_name` and `phone` name who receives the order. They change the account only where it has none of its own, so a gift leaves it as it was.

Send the cart summary's `payment_method`. Omitting it or sending any value other than `cash_on_delivery` returns `422` with `errors.payment_method`.

Auth: customer cookie session

Body:

```json
{
  "first_name": "Rama",
  "last_name": "Ali",
  "country": "SY",
  "street": "Bab Touma Street",
  "city": "Damascus",
  "phone": "0999555555",
  "shipping_type": "standard",
  "payment_method": "cash_on_delivery",
  "price_review_token": "<64-character HMAC-SHA256 token>",
  "note": "Handle with care"
}
```

Send `price_review_token` from the latest cart summary when the customer has
reviewed changed prices. If current prices require review and the token is
missing, or if any submitted token no longer matches the current cart quote,
checkout returns `409` with `Cart prices changed. Review the current prices before confirming.`
Refresh the summary, show the current prices, and ask the
customer to acknowledge them before submitting the new token. A token is tied
to one cart revision and cannot be reused after a line edit or another price
change, even if prices later return to their earlier values. When no price
review is required, the token may be omitted.

Checkout checks each product's combined quantity against its current effective
limit before allocating stock. An excess returns `422` with
code `cart_quantity_limit`, `errors.count` and `data.over_limit_items` listing every affected product once with `product_id`, `name` and `max_quantity`. Top-level `max_quantity` retains the first affected limit for existing clients. The cart
remains in progress so the customer can lower the quantity.

If the requested quantities are no longer available, checkout returns `409`
with code `insufficient_stock`. Each entry in `data.unavailable_items` contains only
`product_id` and `name`. The cart remains in progress and the transaction
rolls back any stock changes.

Notes:

- `address_id` is optional. If omitted, the latest saved customer address is used when available.
- Checkout creates the order with status `new`.
- `shipping_type` is required and must be `standard`. Omit `wrapping_type`, even when empty.
- The order total includes only the merchandise after discounts. The store charges no wrapping fee and the courier collects shipping separately on delivery. A null `shipping.shipping_fee` means no fee was charged at checkout.

Success `201`:

```json
{
  "message": "Order placed successfully.",
  "data": {
    "order": {
      "id": 5,
      "order_number": "ORD-20260505-0005",
      "status": "new",
      "status_label": "جديد",
      "payment_method": "cash_on_delivery",
      "payment_method_label": "الدفع عند الاستلام",
      "payment_method_label_en": "Cash on delivery",
      "subtotal": 120,
      "discount": 10,
      "shipping_cost": 0,
      "wrapping_cost": 0,
      "total_price": 110,
      "shipping": {
        "recipient_name": "Rama Ali",
        "recipient_phone": "0999555555",
        "shipping_type": "standard",
        "shipping_fee": null,
        "wrapping_type": null
      },
      "is_domestic": true,
      "product_carts": [
        { "cart_id": 5, "product_id": 1, "count": 2, "sum_price": 120 }
      ]
    }
  }
}
```

Possible errors:

- `404` no in-progress cart found
- `422` your cart is empty, the shipping type is invalid or `wrapping_type` was supplied
- `409` the quote needs review, the supplied review token is stale or stock is unavailable

### Customer reviews

The moderation rules are in [ADR 0031](../decisions/0031-review-moderation-policy.md):
- a review is public once staff publish it, or 7 days after it was sent unless staff hid it;
- only a customer who received an order (delivered or returned) may review its products or rate the store.

Public payloads carry no emails or ids. `author` is the first name and the last initial, such as `Rama A.`, or `null`. Dates are ISO 8601. No customer route carries the emotion analysis ([ADR 0033](../decisions/0033-review-emotion-analysis.md)). Sending a review with text queues its analysis after it is saved; the analysis never delays or fails the send.

#### GET `/customers/products/{product}/reviews`

Public. Returns the visible reviews of a visible product, newest first (at most 50), and a summary of all of them. A review with no customer behind it is never listed. `404` for a hidden or unknown product. The summary's `average` is `null` when there are no reviews.

The optional query `rating` (`1` to `5`) lists only the reviews with that many stars, again at most 50; the summary still covers every review. Any other value returns `422`.

```json
{
  "data": {
    "summary": { "average": 4.5, "count": 2, "distribution": { "5": 1, "4": 1, "3": 0, "2": 0, "1": 0 } },
    "reviews": [
      {
        "author": "Rama A.",
        "rating": 5,
        "text": "Lovely engraving.",
        "submitted_at": "2026-12-08T10:00:00+00:00",
        "reply": { "text": "Thank you, Rama.", "replied_at": "2026-12-09T10:00:00+00:00" }
      }
    ]
  }
}
```

#### GET `/customers/products/{product}/reviews/mine`

Returns `{ "eligible": bool, "review": … | null, "rules": … }`. `review` has `rating`, `text`, `status` (`published`, `pending` or `hidden`), `hidden_reason` (set only when hidden), `submitted_at` and `reply`. `reply` is the store's public reply, `{ "text", "replied_at" }`, or `null`; it is always `null` while the review is hidden, because a reply written before the review was hidden stays with staff (ADR 0031).

`rules` is `{ "product_text_max": 2000, "store_text_max": 500, "decision_hours": 72, "auto_publish_days": 7 }`: the text limits the forms apply and the periods a waiting review's note names. `GET /customers/store-feedback/pending` and `GET /customers/reviews/mine` return the same `rules`; the validation below reads the same values.

#### POST `/customers/products/{product}/reviews`

Body: `{ "rating": 1-5, "text": "optional, at most 2000 characters" }`. Limited to 20 requests a minute.

- `201` with `data.review` for a first review, `200` when it edits the customer's one review. Either way the review returns to `pending` and its 7-day clock restarts.
- `403` when the customer never received an order containing the product.
- `422` with `errors.rating` or `errors.text`.

#### GET `/customers/store-feedback/pending`

Returns `{ "order": { "id", "order_number", "delivered_at" } | null, "rules": … }` for the most recently updated received order without a store rating in the last 30 days. The feedback prompt uses the order's last update for both the eligibility window and `delivered_at`. The delivery stage in `tracking_steps` uses `completed_at` when recorded.

#### POST `/customers/store-feedback`

Body: `{ "order_id": 12, "rating": 1-5, "text": "optional, at most 500 characters" }`. Returns `201` with `data.review`. An order that is not the customer's, not received, or already rated returns `422` with `errors.order_id`. The email sent after a delivery links to `/orders/{id}?rate=store` on the storefront, which opens the rating window for that order.

#### GET `/customers/reviews/mine`

```json
{
  "data": {
    "product_reviews": [
      { "product": { "id": 3, "name": "مرآة موزاييك", "english_name": "Mosaic Mirror", "image": "…" }, "rating": 5, "text": "…", "status": "hidden", "hidden_reason": "spam", "submitted_at": "…", "reply": null }
    ],
    "store_reviews": [
      { "order": { "id": 12, "order_number": "DA-20261201-0001" }, "rating": 4, "text": "…", "status": "pending", "hidden_reason": null, "submitted_at": "…", "reply": null }
    ],
    "rules": { "product_text_max": 2000, "store_text_max": 500, "decision_hours": 72, "auto_publish_days": 7 }
  }
}
```

#### GET `/customers/store-feedback/highlights`

Public. Returns the latest 3 visible store ratings with text from received orders, regardless of stars ([ADR 0031](../decisions/0031-review-moderation-policy.md)). The response is `{ "reviews": [ { "author", "rating", "text", "submitted_at" } ] }`.

## Admin Portal APIs

All endpoints in this section require the staff cookie session for an admin:

```http
Cookie: staff session cookie
```

The session must belong to a user with actor type `admin`. Mutations also require the URL-decoded `XSRF-STAFF` cookie in `X-XSRF-TOKEN`.

### GET `/admin/dashboard`

Return global intervention queues, channel/site financial metrics, and a site breakdown for the admin dashboard. The `branch_receivables` metric is the sum of what each branch is still owed: its settlement receivable less money in transit, floored at zero. The `receivable_amount` fields and `workbench.totals.total_receivables` stay the raw ledger receivable.

The `workbench` of all three dashboards (`/admin`, `/store-manager` and `/online-manager`) also holds:

- `tasks`: at most eight of a kind for the managers and five for the admin, the longest waiting first. `since` is the full time a task began to wait (`null` for a payment that can be sent), `image` the piece's photo and `quantity` its pieces. A warehouse piece also has its `product_name`.
- `counts`: the whole number of open tasks of each kind, keyed by the task's `key`. Take counts from here, never from the length of `tasks`.
- `handed_over` (branch and admin only, the admin's for the warehouse): the ids of the place's allocations that are on their way to the Online store, so their hand-over can still be undone.
- `sales_pace`: today's net sales beside the same weekday last week. `today_hours` and `last_week_hours` are running totals at the end of each hour in the store's time zone; `last_week_same_time` is last week's total at the present clock time, the only fair figure to compare `today_amount` with while the day is running.
- `sales.net_sales` of the online site and `totals.online_net_sales`: online sales less today's refunds of online orders, whichever store paid them, as the sales report counts them. `totals.combined_sales` and `sales_pace` use the same net, so a home and the report it opens show one number. `direct_daily_net_sales` still subtracts only what the online store paid itself.
- `cash_count_status.variance_at_count` (counted less calculated at the time of the count) and `change_since_count` (what the balance gained or lost since then). `has_alert`, and with it the admin's `cash_count_discrepancies` task, is true only when the count itself was short or over: a sale after a matching count makes the state `stale` without an alert.
- `reported_short` in the details of a branch's incoming payment: the branch has counted it once and it was short, so the stores manager already knows and the rest may still arrive.

Integration note: use on the admin landing page cards and charts.

Body: none

Success `200`:

```json
{
  "message": "Dashboard retrieved successfully.",
  "data": {
    "scope": "admin",
    "as_of": "2026-11-18T13:30:00+03:00",
    "business_date": "2026-11-18",
    "workbench": {
      "role": "admin",
      "business_date": "2026-11-18",
      "as_of": "2026-11-18T13:30:00+03:00",
      "timezone": "Asia/Damascus"
    },
    "tasks": [
      {
        "key": "transfer_differences_awaiting_review",
        "count": 1,
        "destination": "stock-transfers",
        "items": [
          {
            "id": 42,
            "reference": "TR-0042",
            "label": "Mosaic Mirror",
            "location": "Damascene Art Downtown",
            "destination": "stock-transfers",
            "options": { "transferId": 42 }
          }
        ]
      },
      {
        "key": "settlements_with_shortfalls",
        "count": 1,
        "destination": "branch-settlements",
        "items": [
          {
            "id": 9,
            "reference": "BS-0009",
            "label": "Damascene Art Downtown",
            "location": "Damascene Art Downtown",
            "destination": "branch-settlements",
            "options": { "settlementId": 9 }
          }
        ]
      }
    ],
    "metrics": [
      {
        "key": "today_online_sales",
        "amount": 380,
        "destination": "financial-reports",
        "options": { "tab": "sales", "filters": { "date": "2026-11-18" } }
      },
      {
        "key": "today_branch_pos_sales",
        "amount": 150,
        "destination": "financial-reports",
        "options": { "tab": "sales", "filters": { "date": "2026-11-18" } }
      }
    ],
    "sites": [
      {
        "store_id": 2,
        "store_name": "Damascene Art Downtown",
        "kind": "branch",
        "sales_amount": 150,
        "refunds_amount": 20,
        "treasury_balance": 1080,
        "receivable_amount": 130
      }
    ]
  }
}
```

### GET `/admin/analytics`

Return platform-level analytics.

Integration note: use on the admin analytics page.

Body: none

Success `200`:

```json
{
  "message": "Analytics retrieved successfully.",
  "data": {
    "monthly_revenue": [],
    "orders_by_status": [],
    "top_products": [],
    "recent_activities": []
  }
}
```

### GET `/admin/financials`

Return revenue, refunds, average order value, and transactions.

Integration note: use on the admin financial page and transaction table.

Body: none

Success `200`:

```json
{
  "message": "Financial data retrieved successfully.",
  "data": {
    "summary": {
      "total_revenue": 12000,
      "refunds_total": 450,
      "average_order_value": 230,
      "completed_transactions": 31
    },
    "transactions": []
  }
}
```

### Admin user management

Routes:

- `GET /admin/users`
- `POST /admin/users`
- `GET /admin/users/{user}`
- `GET /admin/users/{user}/disable-impact`
- `PUT /admin/users/{user}`
- `POST /admin/users/{user}/status`
- `POST /admin/users/{user}/reset-password`

Integration note: use on the admin user list, user details drawer, create-user modal, and quick status actions.

Query params for `GET /admin/users`:

- `search` optional text filter over first name, last name, and email
- `role` optional role filter, for example `admin`, `customers`, `store-manager`, or `online-manager`
- `status` optional status filter

Accepted roles are `admin`, `store-manager`, `online-manager`, and `customers`. Creating an `online-manager` automatically assigns its manager profile to the unique Online store; do not supply `store_id` for this role. When the Online store already has a manager, creating a second one, or changing another account's role to `online-manager`, returns `422` with `errors.role` (`An online manager is already assigned.`) and saves nothing of the request. A store manager who still runs a branch cannot become the online manager: `422` with `errors.role` (`Clear this manager's branch before making them the online manager.`); clear its store first. Admin store lists contain physical branches only.

Create body for `POST /admin/users`:

```json
{
  "first_name": "New",
  "last_name": "Customer",
  "email": "new-customer@example.com",
  "password": "password123",
  "password_confirmation": "password123",
  "phone": "0999000005",
  "address": "Aleppo",
  "role": "customers",
  "status": "active",
  "store_id": null
}
```

Update body for `PUT /admin/users/{user}`:

```json
{
  "first_name": "Updated",
  "last_name": "User",
  "role": "store-manager",
  "status": "active",
  "store_id": 2
}
```

Every field is optional. A field left out keeps its value; `phone` and `address` sent as `null` or `""` are cleared. An `email` that another account has, in any letter case, returns `422` with `errors.email`, on create too. A new `email` counts at once, without the customer's confirmation, and ends a change that the customer asked for and has not confirmed ([ADR 0055](../decisions/0055-account-activation-by-email.md)). On create and update, `status` is `active` or `disabled`; any other value returns `422` with `errors.status`. For a store manager, `store_id` moves the manager to that store and releases any store it managed before; `"store_id": null` («بدون متجر») leaves the manager without a store. A branch that already has a manager takes the new one, and the old manager keeps the account without a store. `store_id` must name a physical branch: the Online store, the central warehouse or a missing id returns `422` with `errors.store_id`. Other roles ignore `store_id`. A store manager whose role changes to `admin` or `customers` releases its branch, and a role change to `store-manager` keeps the `store_id` sent in the same request.

Each user in `GET /admin/users`, `GET /admin/users/{user}` and the other user responses carries `no_defect_refusals`: for a customer, how many of their orders were refused at delivery with reason `no_defect` (#303; `0` when none); `null` for staff. The «عرض بيانات المستخدم» window reads it from the list row. To stop a repeat refuser, the Admin disables the account with `POST /admin/users/{user}/status` (#194); there is no automatic block.

Status body for `POST /admin/users/{user}/status`:

```json
{
  "status": "disabled"
}
```

Disabling an account, a new password from the admin and a change of role all end every session of the account, cut its paired phones off and cancel its unused password-reset and e-mail-change links. Enabling it again brings none of them back. A manager who is disabled keeps the store, and its work stays where it is. `GET /admin/users/{user}/disable-impact` says it beforehand, in `data.impact`: `open_sessions`, `paired_phones`, and `waiting`, the counts of the manager's own home page (`workbench.counts`), or `null` for other roles and for a manager without an active store.

Reset password body for `POST /admin/users/{user}/reset-password`:

```json
{
  "password": "new-password123",
  "password_confirmation": "new-password123"
}
```

A new password, `disabled` and another `role` each end every session of the account, and a customer's new email that waits (`pending_email`).

An admin cannot do these three to their own account here: `409` with `code: "own_account"`. They change their password on their profile page.

Success shape:

```json
{
  "message": "Users retrieved successfully.",
  "data": {
    "users": [
      {
        "id": 7,
        "full_name": "Rama Ali",
        "email": "customer@example.com",
        "role": "customers",
        "role_label": "عميل",
        "status": "active",
        "status_label": "نشط",
        "store": null
      }
    ]
  }
}
```

### Admin store management

Routes:

- `GET /admin/stores`
- `POST /admin/stores`
- `GET /admin/stores/{store}`
- `PUT /admin/stores/{store}`
- `POST /admin/stores/{store}/status`

Integration note: use on the admin store list, create/edit store form, and status toggle actions.

Create body for `POST /admin/stores`:

```json
{
  "name": "Damascene Art",
  "description": "Main Damascus branch",
  "manager_id": 1,
  "phone": "+963 900000001",
  "landline": "0112245001",
  "address": "Damascus",
  "visit": {
    "lat": 33.5128,
    "lng": 36.298,
    "opens": "10:00",
    "closes": "22:00",
    "off": [5],
    "name_en": "Damascene Art",
    "address_en": null,
    "description_en": null
  },
  "status": "active"
}
```

`manager_id` is the manager record's `store_manager_id` (from the user list), not its user `id`. It must belong to an account whose role is `store-manager`; a disabled one is allowed. The online manager, an account whose role changed, or a missing id returns `422` with `errors.manager_id`. The role is checked inside the store write, with the manager's account locked, so a role change saved after the request was sent but before the write still gets this `422`. A branch has one manager and a manager runs one branch, so choosing a manager who runs another branch releases that branch.

Update body for `PUT /admin/stores/{store}` is the same, but all fields may be partial. A field left out keeps its value, and `description`, `email`, `phone`, `landline`, and `address` sent as `null` or `""` are cleared. `landline` is optional and validated like `phone` (a string of up to 255 characters); responses return it beside `phone`, and the public branch directory shows it too. The status toggle changes only `status`.

The list (`data.stores[]`) and single-store responses (`data.store` on create, show, update and status change) include the editable `visit` object and `has_location` boolean. The branch form omits the legacy email field.

- `visit` is optional. On edit, omitted members retain their values. Supply `lat` and `lng` together in the inclusive ranges −90 to 90 and −180 to 180, or set both to null to clear the pin.
- Use same-day `HH:mm` times with closing strictly after opening. A partial edit uses the other saved time. The `off` list accepts 0 to 6 distinct weekday integers (Sunday 0 through Saturday 6). New branches default to 10:00–22:00 with Friday off (`[5]`).
- `name_en` (up to 255 characters), `address_en` and `description_en` contain only staff input. Send null or an empty string to clear a field.
- Invalid input returns 422 without saving, with every invalid field in one answer (closing at or before opening included). The `errors` object uses dotted keys such as `visit.lat`, `visit.lng`, `visit.closes` and `visit.off`. Map both coordinates to the single location control. Visit messages support Arabic and English via `Accept-Language`.

Status body for `POST /admin/stores/{store}/status`:

```json
{
  "status": "disabled"
}
```

`status` takes only `active` or `disabled`; any other value, an empty one or a missing key answers 422 with `errors.status` and changes nothing. The route changes only the branch's status: its details, its manager and the manager's own account status stay as they were. A missing store, the Online store and the central warehouse answer 404 `Store not found.`

Success shape:

```json
{
  "message": "Stores retrieved successfully.",
  "data": {
    "stores": [
      {
        "id": 1,
        "name": "Damascene Art",
        "has_location": true,
        "visit": {
          "lat": 33.5128,
          "lng": 36.298,
          "opens": "10:00",
          "closes": "22:00",
          "off": [5],
          "name_en": "Damascene Art",
          "address_en": null,
          "description_en": null
        },
        "status": "active",
        "status_label": "نشط",
        "manager": {
          "id": 2,
          "name": "Store Manager"
        },
        "products_count": 18,
        "orders_count": 11,
        "monthly_revenue": 3200
      }
    ]
  }
}
```

### Admin product management

Routes:

- `GET /admin/products`
- `POST /admin/products`
- `GET /admin/products/{product}`
- `PUT /admin/products/{product}`
- `DELETE /admin/products/{product}`
- `POST /admin/products/{product}/status`

Integration note: use on the admin catalog page, product details screen, and product create/edit forms.

Query params for `GET /admin/products`:

- `search` optional text filter by product name
- `store_id` optional store filter: products with a balance row at that store, even at 0 ([ADR 0043](../decisions/0043-catalog-wide-categories-stock-location.md))
- `category` optional category-name filter
- `status` optional product status filter

Each row also carries `english_name` and `category_english_name`, which the English QR label prints, or `null` for the Arabic names ([ADR 0038](../decisions/0038-product-names-in-the-interface-language.md)). `GET /store-manager/products` and `GET /online-manager/products` carry them too.

Create body for `POST /admin/products`:

```json
{
  "name": "Mosaic Mirror",
  "store_id": 1,
  "category_name": "Handmade Decor",
  "price": 120,
  "old_price": 130,
  "new_price": 120,
  "quantity": 6,
  "status": "active",
  "average_rate": 4.7
}
```

Notes:

- Categories are catalog-wide: `category_id` picks one, otherwise `category_name` reuses the category of that name or creates it under the rules of `POST /admin/categories` (`422` on `category_name`, with `codes.category_name`, otherwise); with neither the product is uncategorized.
- `store_id` is optional and never inferred from the category. With it, `quantity` becomes the product's balance at that store; without it, `quantity` is legacy stock (`products.amount`), which sells through the online store.
- Admin and online-manager product lists, Admin details and both update responses return `max_quantity_per_order`, a nullable integer. Both product updates and `POST /admin/products` accept 1 through the [global limit](../backend/config/cart.php). Omission preserves a saved value, and an empty string or `null` restores the global limit. A saved override above a newly lowered global limit may be resubmitted unchanged. Invalid values return `422` with `errors.max_quantity_per_order` and `global_order_limit`.
- Both product updates accept `details` and `details_en`, the Arabic and the English description, each up to 10,000 characters. Omission preserves the saved text, and an empty string or `null` removes it. Both product lists, Admin details and both update responses return them.
- `PUT /admin/products/{product}` rejects `store_id` with `422`: stock moves through intake and transfers, not a card edit.
- `PUT /admin/products/{product}` with `category_id` moves the card to that category, an inactive one included; an empty value or `null` leaves it uncategorized, and omitting the field keeps the current category.
- Photos are sent as multipart `images[]` (1–5 JPEG, PNG or WebP files, max 5 MB each); the first becomes the primary.
- `POST /admin/products` and `PUT /admin/products/{product}` both reject an `image` field with `422`. The primary image is managed through the gallery routes below; `image` in product responses is a read-only mirror of the gallery primary. The update still accepts `images[]` uploads, which are appended to the gallery.

Status body for `POST /admin/products/{product}/status`:

```json
{
  "status": "hidden"
}
```

Success shape:

```json
{
  "message": "Products retrieved successfully.",
  "data": {
    "products": [
      {
        "id": 1,
        "name": "Mosaic Mirror",
        "price": 120,
        "stock": 6,
        "status": "active",
        "status_label": "نشط",
        "rating": 4.7,
        "category": {
          "id": 3,
          "name": "Handmade Decor"
        }
      }
    ]
  }
}
```

### Admin category management

Categories belong to the whole catalog ([ADR 0043](../decisions/0043-catalog-wide-categories-stock-location.md)). Integration note: use on the Admin «التصنيفات» page.

Routes:

- `GET /admin/categories`: every category in the saved order with `products_count` (all its products, hidden ones included), `shop_products_count` (those customers find in it now: shown and in stock, 0 while the category is hidden), up to four `preview_products` with their `image`, plus `uncategorized_count`, `uncategorized_shop_count`, `uncategorized_preview_products` and `total_products_count`. «غير مصنف» is not a stored category.
- `POST /admin/categories` and `PUT /admin/categories/{category}`: `name` (Arabic, required, 2 to 100 characters, unique), `name_en` (optional, at most 100, unique, empty saves `null`) and `is_active` (optional boolean, default `true` on create). A new category goes last. Neither name may be «غير مصنف» or `Uncategorized` (`422` with `codes.<field>: "category_name_reserved"`). Duplicates return `422` with `codes.<field>: "category_name_taken"`. `codes` is the stable key; `errors` keeps Laravel's messages.
- `PUT /admin/categories/reorder`: `category_ids`, every category id exactly once, in the new order. Positions are saved in one transaction. A list that misses, repeats or adds an id returns `422` on `category_ids` with `codes.category_ids: "category_order_stale"` and changes nothing.
- `DELETE /admin/categories/{category}`: optional `target_category_id`, another existing category; omitted or `null` leaves the products uncategorized. One transaction moves the products, then deletes the category. The products of a hidden category stay hidden from customers wherever they move: each gets its own online switch turned off, and `products_stay_hidden` is `true`. Returns `deleted_id`, `moved_products_count`, `target_category_id` and `products_stay_hidden`. Deleting a category row by any other path also leaves its products uncategorized: the database never deletes a product with its category.

### Product image galleries

`product_images` is the source of truth for a product's one to five images; `products.image` mirrors the primary image's URL. The same routes exist for the Admin (`/admin/...`) and the Online Manager (`/online-manager/...`), both under the staff cookie session (ADR 0014):

| Method | Path | Body | Purpose |
| --- | --- | --- | --- |
| `GET` | `/{role}/products/{product}/images` | none | Current gallery plus `fingerprint`. |
| `POST` | `/{role}/products/{product}/images` | `multipart/form-data`: `images[]` (1–5 JPEG/PNG/WebP files, max 5 MB each) | Append uploads in the given order. The first image of an empty gallery becomes primary. |
| `POST` | `/{role}/products/{product}/images/reorder` | `{ "order": [imageId, ...] }`, every image exactly once | Store the staff order. The primary flag does not change. |
| `POST` | `/{role}/products/{product}/images/{image}/primary` | none | Mark one image as primary without moving it. |
| `DELETE` | `/{role}/products/{product}/images/{image}` | optional `{ "replacement_image_id": id }` | Delete one image. Deleting the primary promotes `replacement_image_id` when given, otherwise the first remaining image by `sort_order`. The last image cannot be deleted (`422`). |

A marketing scene for an existing card is added through `POST /staff/scene/marketing` and `POST /staff/scene/marketing/{draft}/save`.

Every route returns `data.images` in staff order (`sort_order`), with the primary marked by `is_primary`. `image_url` is the public-disk URL (`APP_URL/storage/...`):

```json
{
  "data": {
    "images": [
      { "id": 7, "product_id": 3, "image_path": "product-images/3/a.png", "image_url": "http://localhost/storage/product-images/3/a.png", "source": "uploaded", "created_by_user_id": 1, "is_primary": false, "sort_order": 0, "created_at": "…" },
      { "id": 8, "product_id": 3, "image_path": "product-images/3/b.png", "image_url": "http://localhost/storage/product-images/3/b.png", "source": "marketing_scene", "created_by_user_id": 1, "is_primary": true, "sort_order": 1, "created_at": "…" }
    ]
  }
}
```

Customer product responses (`images`) list the primary first, then the remaining images by `sort_order`.

#### Direct addition of a new card

`POST /admin/product-requests/direct-add` (`store_id` required) and `POST /online-manager/product-requests/direct-add` (always the Online store) accept `multipart/form-data`:

| Field | Rules |
| --- | --- |
| `store_id` | Admin only, required: an active location, a physical branch or the central warehouse (the list from `GET /admin/product-requests/locations`). A disabled, closed or unknown-status location returns `422` on `store_id`, and nothing is written. The Online Manager route checks the Online store the same way |
| `product_id` | existing product id; adds stock only. Cannot be combined with `images`. |
| `quantity` | required integer, at least 1 |
| `name`, `details`, `price` | required without `product_id` |
| `category_id` | optional catalog-wide category of a new card, chosen from the staff category list; an inactive category is accepted. Empty or missing leaves the card «غير مصنف». Unknown ids return `422`. Cannot be combined with `product_id` |
| `max_quantity_per_order` | Optional on a new card for either role, from 1 through the global limit. Empty uses the global limit. Cannot be combined with `product_id`. |
| `name_en` | Optional English name of a new card for either role, at most 70 characters. Cannot be combined with `product_id` ([ADR 0038](../decisions/0038-product-names-in-the-interface-language.md)) |
| `details_en` | Optional English description of a new card for either role, up to 10,000 characters. Cannot be combined with `product_id` |
| `images[]` | new card gallery in display order: 1–5 JPEG/PNG/WebP files, max 5 MB each |
| `primary_index` | optional 0-based gallery position; defaults to the first upload (`0`, or `1` when `scene_index` is `0`), never the scene. Without a scene it indexes `images[]`; with `scene_draft_id` it counts over the combined order (uploads plus the scene) and may point at the scene |
| `scene_draft_id` | optional UUID of the actor's own pending product-less draft from `POST /staff/scene/marketing`. Cannot be combined with `product_id`. The scene counts toward the five-image limit (`422` on `images` when uploads plus the scene exceed five) |
| `scene_index` | optional 0-based position of the scene in the gallery; defaults to last |
| `image` | refused with `422`: send the photo in `images[]` |
| `qr_enabled` | optional boolean |

A new card needs `images[]`. With `scene_draft_id` the direct addition is the scene's approval (ADR 0011): the draft is bound to the new card and approved in the card's transaction, then copied to public storage after commit, placed at `scene_index`, and made primary only when `primary_index` names it. If that publication fails, the card keeps its uploaded primary, the response's `request.scene_publication_pending` is `true`, and `POST /staff/scene/marketing/{draft}/save` retries it at the arranged `scene_index`, clamped to the gallery at that time, without making it primary. A used, foreign or expired draft returns `422` on `scene_draft_id`. The response's `request.proposal.image` and `request.resolved_product.image` point at the chosen primary. The Online Manager response hides warehouse stock (`impact` and `preview_quantity` are `null` for warehouse requests, ADR 0006).

#### Online order limit in product reviews

`POST /admin/product-requests/{productRequest}/review` and `POST /online-manager/product-requests/{productRequest}/review` accept optional `max_quantity_per_order` when `approve` or `edit` creates a new product. An integer from 1 through the [global limit](../backend/config/cart.php) sets the product limit. Omission, `null` or a blank value saves `null` and uses the global limit. Out-of-range values return `422` with `errors.max_quantity_per_order` and `global_order_limit`. Linking or reviewing an existing product rejects a nonempty limit with `422`. Branch submissions and rejections ignore the field.

The same review routes accept `name_en` only when approval creates a new card. Linking and existing-card reviews reject a nonempty `name_en` with `422`. Branch proposals and rejections ignore it. Both approvers use the same [English name rules](../decisions/0038-product-names-in-the-interface-language.md) as direct add and edit. Invalid names return `422` with `errors.name_en`. `details_en`, the English description, follows the same rule on these routes, with `errors.details_en`.

#### Proposed galleries in product requests

Branch submissions (`POST /store-manager/product-requests`) and reviews (`POST /{role}/product-requests/{productRequest}/review`) take an optional `gallery` field: a JSON string `{ "base_fingerprint": "…", "revision": 0, "entries": [...] }` plus `images[]` uploads. They refuse the old single `image` field with `422`, like the direct addition. Each entry is one of `{ "product_image_id": id }`, `{ "draft_image_id": "uuid" }` or `{ "new_image_index": n }`, with `is_primary` and `removed` booleans. A branch submission may also send `scene_draft_id`, the manager's own pending product-less scene draft: it becomes the request's pending `marketing_scene` (its `draft_image_id` is the draft UUID), so a `{ "draft_image_id": "<that uuid>" }` entry places the scene in the proposed gallery, which the reviewer then approves or edits with the rest of the gallery. The draft is consumed (`status: attached`); reusing it, or sending another user's draft, returns `422` on `scene_draft_id`. Entries keep the submitted order, and exactly one active entry is primary. The request's `proposal.gallery.entries` return in that order with `sort_order`, `status` (`added`, `deleted` or `null`) and `image_url`; `proposal.image` is the active primary's URL.

On review, `approve_scene: true` approves a pending marketing scene. With `decision: approve` and no `gallery` manifest, the scene joins the proposed gallery as a non-primary entry before publication. With `decision: link`, it is appended to the linked card's gallery without changing that card's primary (ADR 0008); the call fails with `422` if that gallery is full. `POST /{role}/product-requests/{productRequest}/gallery/scene` adds the generated scene to the proposed gallery before review.

#### Suggested category in product requests

A branch addition or card-edit request (`POST /store-manager/product-requests`) may send `category_id`: nullable, an existing category id, inactive ones included. It is a suggestion stored in `proposal.category_id`; the product's category does not change while the request is pending. `null` (or `''` in a multipart body) suggests «غير مصنف»; leaving the key out on a card edit suggests no category change. The branch edit form sends the key only when its choice differs from the card's category, and a review reads a pending card edit whose suggestion equals the card's current category as no change. Each request in the lists and responses returns `proposed_category` (`{ id, name, name_en, is_active }`, or `null` for «غير مصنف» or a category deleted since) and, when it names a product, `product.category` with the product's current category in the same shape.

Both reviews (`POST /admin/product-requests/{productRequest}/review` and `POST /online-manager/product-requests/{productRequest}/review`) accept the same optional `category_id` with `decision: approve` or `edit`. It replaces the suggestion; an explicit `null`, or `''` in a multipart body, approves the product as «غير مصنف». Approval gives a new product the final category; a card edit applies it only when the request or the reviewer named one. `decision: link` keeps the linked product's category and ignores the suggestion. A suggested category deleted before the review leaves a new product «غير مصنف» and leaves a card edit's category unchanged; the approved request then stores `proposal.category_id` as `null` for the new product and drops it for the card edit. A category the reviewer sends still applies.

### Admin order management

Routes:

- `GET /admin/orders`
- `GET /admin/orders/{order}`
- `POST /admin/orders/{order}/status`

Integration note: use on the admin orders table, order details page, and fulfillment workflow actions.

Query params for `GET /admin/orders`:

- `search` optional order-number or customer-name search
- `status` optional order status filter
- `payment_method` optional payment filter

Admin and store status updates return `409` when asked to start preparation, dispatch an order, or complete it before shipment, even without allocations. For an allocated order that has shipped, the status body for `POST /admin/orders/{order}/status` is:

```json
{
  "status": "completed"
}
```

On an online order (one with allocations) the Admin records «تم التسليم» only (FR-014, #297): `{ "status": "completed" }` on a `shipped` order saves who delivered it and when, under the online manager's rule; any other change, a second delivery included, answers `409`. Refusing a parcel belongs to the online manager, so `refused` answers `409` for every order. Legacy branch orders keep their other status changes.

Recording a delivery emails the customer one request to rate the store, and cancelling a legacy order emails that it is cancelled. Both also apply to the store manager's status route. Repeating a status sends nothing, and neither do refusals and returns ([ADR 0054](../decisions/0054-store-emails-through-gmail.md)).

Each order also carries `delivered_at` (the delivery date, `null` before delivery and on legacy orders), `delivered_by` (`{ "id", "name" }` or `null`), `refusal` (see [Online order outcome](#online-order-outcome-deliver-and-refuse)) and `can_deliver` (`true` on a shipped order the Admin can deliver). Each item carries `returned_ordinals`, the unit ordinals a branch accepted back; the online manager's order items carry the same field.

Success shape:

```json
{
  "message": "Orders retrieved successfully.",
  "data": {
    "orders": [
      {
        "id": 12,
        "order_number": "ORD-20260505-0012",
        "store": "Damascene Art",
        "customer": "Rama Ali",
        "items_count": 2,
        "amount": 175,
        "order_total": 175,
        "payment_method": "cash_on_delivery",
        "payment_method_label": "الدفع عند الاستلام",
        "payment_method_label_en": "Cash on delivery",
        "status": "processing",
        "status_label": "قيد التجهيز",
        "shipping": {
          "shipping_type": "standard"
        },
        "items": []
      }
    ]
  }
}
```

### Admin coupon management

Routes:

- `GET /admin/coupons`
- `POST /admin/coupons`
- `PUT /admin/coupons/{audience}/{coupon}`
- `DELETE /admin/coupons/{audience}/{coupon}`

Integration note: use on the admin coupons page for public campaigns and VIP customer-targeted offers. The online manager has the same routes under `/online-manager/coupons` with the same rights; branch managers have none.

Notes:

- `audience` path parameter must be `public` or `vip`. It comes from the path and cannot change on edit.
- A VIP coupon belongs to exactly one customer: `customer_ids` must hold one id. `GET /admin/coupons/customers` lists the active customers as `{ id, name, email }`, sorted by name.
- `code` is 3 to 20 Latin letters, digits, `_` or `-`, and unique across public and VIP coupons, ignoring case. A code outside that pattern or already taken returns `422` with `errors.code`.
- `value` must be greater than 0, and from 1 to 100 for a `percentage` coupon. `PUT` accepts any subset of the fields; switching to `percentage` checks the stored value too.
- `uses` counts the orders and branch sales the coupon was used in, without the cancelled and the refused, and `discount_given` is what it took off them in dollars. An order keeps only the code, so after a change of the code its older orders are no longer counted.

Create body for `POST /admin/coupons`:

```json
{
  "name": "Welcome 10",
  "code": "WELCOME10",
  "type": "percentage",
  "value": 10,
  "audience": "public",
  "customer_ids": [],
  "is_active": true
}
```

Success shape:

```json
{
  "message": "Coupons retrieved successfully.",
  "data": {
    "coupons": [
      {
        "id": 1,
        "resource_type": "public",
        "name": "Welcome 10",
        "code": "WELCOME10",
        "type": "percentage",
        "value": 10,
        "audience": "public",
        "customer_ids": [],
        "customers": [],
        "is_active": true,
        "uses": 12,
        "discount_given": 84.5
      }
    ]
  }
}
```

### Admin messages

Routes:

- `GET /admin/messages`
- `POST /admin/messages/{kind}/{message}/status`

Integration note: use on the admin inbox for contact-us tickets. Custom orders and wholesale requests are on `/admin/special-requests`, not here.

Query params for `GET /admin/messages`:

- `search` optional sender/subject/preview search
- `type` optional type filter such as `inquiry`
- `unread` optional boolean filter
- `status` optional message status filter

Path notes:

- `kind` is `contact`; any other kind gets `404`

Update body for `POST /admin/messages/{kind}/{message}/status`:

```json
{
  "status": "replied",
  "reply": "We will contact you today."
}
```

Success shape:

```json
{
  "message": "Messages retrieved successfully.",
  "data": {
    "messages": [
      {
        "id": 4,
        "kind": "contact",
        "type_key": "inquiry",
        "type": "استفسارات",
        "sender": "Rama Ali",
        "subject": "Question about my order",
        "preview": "Please call me back.",
        "store_id": 1,
        "store": "Damascene Art",
        "status": "new",
        "status_label": "جديد",
        "unread": true,
        "urgent": false,
        "reply": null
      }
    ]
  }
}
```

### Admin custom orders and wholesale requests

Routes (admin only; the online and branch managers get `403`):

- `GET /admin/special-requests`
- `GET /admin/special-requests/log?period=` (#263, see below)
- `GET /admin/special-requests/{specialOrder}`
- `GET /admin/special-requests/{specialOrder}/pictures/{original|marked|proposal}`: a JPEG of a restoration request (#415), `Cache-Control: no-store, private`; `404` when the request has no such picture
- `PATCH /admin/special-requests/{specialOrder}/read` with `{ "read": true }` or `{ "read": false }`
- `POST /admin/special-requests/{specialOrder}/quote` with `{ "price", "message"? }`: «أرسل السعر للعميل» (round 4, see below)
- `POST /admin/special-requests/{specialOrder}/accept` with `{ "price" }`
- `POST /admin/special-requests/{specialOrder}/reject` with `{ "reason"? }`
- `POST /admin/special-requests/{specialOrder}/close` with `{ "note"? }`
- `POST /admin/special-requests/{specialOrder}/advance` with `{ "status": "shipped" }` or `{ "status": "completed", "amount" }`
- `POST /admin/special-requests/{specialOrder}/cancel` with `{ "reason"? }`

Integration note: the board of spec #245. The list holds every request, latest first; the board shows the stages before the decision and the accepted requests being executed (it filters in the browser, so delivered, rejected, closed and cancelled requests leave it for the log). A notification opens one request through `?request={id}`. An accepted request stays a special order that the admin takes to the end without a branch ([ADR 0035](../decisions/0035-accepted-special-requests-stay-with-the-admin.md)).

Stage moves (#260):

| From | Route | To |
| --- | --- | --- |
| any of the five | `quote` | `awaiting_customer`; see «Sending the price» below |
| any of the five | `accept` | `processing`; `price` is required, in USD, above 0, at most two decimals (`422` on `price`) |
| any of the five | `reject` | `rejected` (the store declined the order) |
| any of the five | `close` | `closed` (the inquiry ended, or the customer chose not to go on) |
| `processing` | `advance` `shipped` | `shipped` |
| `shipped` | `advance` `completed` | `completed` (the end: nothing moves after delivery, and there are no returns); `amount` is required: the USD actually collected, above 0, at most two decimals (`422` on `amount`). The `shipped` step ignores `amount` |
| `processing`, `shipped` | `cancel` | `cancelled`; the acceptance record stays |

`accept`, `reject` and `close` also mark the request read (`unread: false`); `advance` and `cancel` leave it. `accept`, `reject` and `close` store the decision time and the admin; `reason` and `note` are optional, at most 300 characters. `cancel` stores its own time, admin and reason. `advance` to `completed` stores the collected amount with its time and admin. A move the current stage does not allow answers `409` `{ "message", "code" }`, and the board shows its own text for each code:

- `request_decided`: `quote`, `accept`, `reject` or `close` on a request no longer in a follow-up stage
- `request_not_in_execution`: `advance` or `cancel` on a request not at `processing` or `shipped`
- `stage_skipped`: `advance` to anything but the next step, including a step already made

Sending the price (#245, prototype round 4): `POST …/quote` with `{ "price", "message"? }`:

- `price` is required, in USD, above 0, at most two decimals (`422` on `price`). `message` is optional, at most 5000 characters (`422` on `message`); without it the server writes `السعر المقترح لطلبك المخصص #{id}: ${price}. إن كان مناسباً، ردّ علينا بموافقتك لنبدأ التجهيز.` (`لطلب الجملة` for a wholesale request, `لطلب الترميم` for a restoration request), with digits 0-9
- In one transaction: the message goes into the request's support conversation as the admin (the one `support_conversation` names; a new one starts when there is none or it is closed), the quote is stored with its time and admin, and the request moves to `awaiting_customer` and is read. A new price on a request already at `awaiting_customer` replaces the quote
- `409` `request_decided` when the request is past the follow-up stages; nothing is sent. `422` when the request's customer has no account to message
- The answer is the request, with `support_conversation` and `quote: { "price", "at", "by" }`. `quote` is admin only (the customer reads the price in the conversation) and stays apart from `agreed_price`, which only `accept` sets

Stages that move by themselves (#245, prototype round 4): the board has no stage picker, so the follow-up stages follow what the admin and the customer do; no route sets one by hand. Each rule moves a request forward only.

- `PATCH read` with `{ "read": true }` (the admin opens the request) moves `new` to `in_progress`. `{ "read": false }` leaves the stage
- A message from the admin in a support conversation linked to the request (`POST /staff/support-conversations` or its `/messages`) moves `new` and `in_progress` to `replied` («تم الرد»)
- A message from the customer in such a conversation (a new linked conversation or a reply) moves `replied` to `awaiting_quote` («بانتظار التسعير»): the turn is the store's again, and the next step is a price. On `awaiting_customer` the stage stays; the board shows the conversation's unread count

Each request is the customer shape of `POST /customers/special-orders` plus `status` (the internal stage) and:

```json
{
  "unread": true,
  "reply": null,
  "support_conversation": { "id": 31, "status": "open", "unread": 1, "last_message_at": "2026-12-11T10:00:00.000000Z" },
  "customer": { "id": 4, "user_id": 7, "name": "Rama Ali", "email": "customer1@example.com", "phone": "0999000004" },
  "decision": null,
  "cancellation": null,
  "collection": null,
  "quote": null
}
```

- `support_conversation` is the site conversation about the request (#262): the newest open one linked to it, else the newest, with the admin's unread count; `null` when there is none. A customer can link several conversations to one request from the support page
- `customer.user_id` is the account to message: `customer_user_id` in `POST /staff/support-conversations`
- `decision` is `null` until the request is accepted, rejected or closed, then `{ "kind": "accepted" | "rejected" | "closed", "at", "price", "reason", "by" }`; `reason` is the rejection reason or the closing note, both optional. A rejected or closed request from before #258 has `at: null`. A cancelled request keeps its `accepted` decision
- `cancellation` is `null` unless the status is `cancelled`, then `{ "at", "reason", "by" }`
- `restoration` is the customer shape's, with the admin's own picture addresses (`/api/admin/special-requests/{id}/pictures/…`)
- `notes` is the customer's note of «أخرى» on a wholesale request, shown under «ملاحظات العميل»; the admin shape has no `rejection_reason` (it is `decision.reason`)
- `collection` is `null` until delivery, then `{ "amount", "at", "by" }`: the collected amount in USD, recorded at `completed`. The customer's shape never has it
- `quote` is `null` until the admin sends a price, then `{ "price", "at", "by" }`, the last price sent; the accept dialog starts from it. The customer's shape never has it

To message the customer about a request, an admin starts a support conversation with `POST /staff/support-conversations`, sending `linked_type` `special_order` and the request's id as `linked_id`, plus `body` or `image`. `subject` may be left out: the server names the conversation `طلب مخصص #{id}`, `طلب جملة #{id}` or `طلب ترميم #{id}` by the kind of request, and ignores a sent subject. The online manager gets `403` for that link, whatever the id. A conversation linked to a request, whoever started it, is the admin's alone ([ADR 0015](../decisions/0015-realtime-reverb-broadcasting.md)): the online manager does not list it, gets `404` on its show, read, attachment, message, claim, release and status routes, cannot authorize its channel, and gets no broadcast or notification about it. Its `linked_record` carries `order_type` (`custom`, `wholesale` or `restoration`). In the customer's `GET /customers/support-conversations/linkables`, each `return_requests` entry carries the `order_number` of its order, and each `special_orders` entry carries `order_type` and `customer_status` (as in `GET /customers/special-orders`), never the internal stage.

In every staff answer about support conversations `unread_count` and `total_unread_count` count only what customers wrote since the reader last read. A colleague's answer is not new to the staff.

The list has no type filter: the board filters by `type` in the browser, because its type chips count both types (`frontend/shared/specialRequests/requestsModel.js`, `filterRequests` and `countRequests`).

Success shapes: `{ "data": { "requests": [...] } }` for the list, `{ "data": { "request": {...} } }` for one request, for `read` and for every stage move.

#### The requests log (#263)

`GET /admin/special-requests/log?period=` answers one week or calendar month in the site's time zone (`config('app.site_timezone')`, `Asia/Damascus`; stored times stay UTC):

- `period` is a month `2026-12` or a week `w2026-12-05`, named by its first day, a Saturday: a week runs Saturday to Friday. Without it, the current month
- `period.switch_key` selects the other unit containing today for the current period, or the last day for a past period. Each event's `business_date` identifies its day in the site timezone.
- `422` on `period` for a malformed key, a week key that is not a Saturday, or a period after the current one. Any earlier period answers, empty or not

A request shows in every period where something happened to it (owner, 12 Dec 2026), one row per event:

| `event` | In the period of | `amount` |
| --- | --- | --- |
| `decided` | the decision (`decision.at`): accepted, rejected or closed | the agreed price when accepted; `null` when rejected or closed |
| `collected` | the delivery (`collection.at`) | the collected amount |
| `cancelled` | the cancellation (`cancellation.at`) | `null` |

A request accepted in November and collected in December has a `decided` row in November and a `collected` row in December, so a period's `totals.collected` is the sum of its `collected` rows' amounts. A cancelled request keeps its `decided` row as accepted.

```json
{
  "data": {
    "timezone": "Asia/Damascus",
    "period": { "unit": "month", "key": "2026-12", "start": "2026-12-01T00:00:00+03:00", "end": "2027-01-01T00:00:00+03:00", "current": true, "switch_key": "w2026-12-05", "previous": "2026-11", "next": null },
    "totals": { "collected": 630, "collected_count": 2, "accepted": 2, "rejected": 1, "closed": 0, "cancelled": 1, "agreed": 850 },
    "pending": { "amount": 900, "count": 2 },
    "rows": [ { "event": "collected", "at": "2026-12-08T09:00:00.000000Z", "business_date": "2026-12-08", "amount": 250, "request": { "id": 7, "...": "the admin shape above" } } ],
    "periods": [ { "unit": "month", "key": "2026-12", "start": "…", "end": "…", "current": true, "rows": 4, "collected": 630, "collected_count": 2, "accepted": 2, "rejected": 1, "closed": 0, "cancelled": 1, "agreed": 850 } ]
  }
}
```

- `rows`: newest event first; on the same instant, cancelled, then collected, then decided
- `totals`: `collected` sums the `collected` rows and `collected_count` counts them; `accepted`, `rejected` and `closed` count the `decided` rows by kind; `cancelled` counts the `cancelled` rows; `agreed` sums the agreed price of the accepted ones
- `pending`: money still to collect as of now, in no period (owner, round 5): the agreed prices (`amount`) and number (`count`) of every accepted request not yet delivered and not cancelled, whenever it was accepted. The same for every `period`
- `periods`: the side rail, every period of the same unit from the one holding the earliest event to the current one, newest first, each with its totals; only the current one when nothing happened yet
- `next` is `null` for the current period. A request without a decision date fits no period. No link to the management treasury yet (#256)
- Each row's `request` is the admin shape above, with `support_conversation` (round 4), so a log row opens the request's conversation as a board card does

### Admin reviews

Routes:

- `GET /admin/reviews`
- `POST /admin/reviews/{source}/{review}/status`
- `POST /admin/reviews/{source}/{review}/reply` (private email to the customer: `{ "subject", "message" }`)
- `POST /admin/reviews/{source}/{review}/public-reply` and `DELETE` on the same path
- `GET /admin/reviews/{source}/{review}/events`

Integration note: use on the admin moderation page for both product reviews and store ratings. The online manager has the same routes under `/online-manager/reviews`; branch managers have none, and they get `403` on both. The rules are in [ADR 0031](../decisions/0031-review-moderation-policy.md); emotion analysis is in [ADR 0033](../decisions/0033-review-emotion-analysis.md).

Query params for `GET /admin/reviews`:

- `search` optional customer/product/text search
- `status` optional review status filter
- `rating` optional exact rating filter

Path notes:

- `source` is `product` or `customer` (a store rating, whose `product` is `null`)

Update body for `POST /admin/reviews/{source}/{review}/status`:

```json
{
  "status": "rejected",
  "reason": "personal_data"
}
```

`status` is `published`, `pending` or `rejected` (a stored spelling such as `approved` also works); any other value returns `422` on `status`. `reason` is one of `abuse`, `personal_data`, `off_topic`, `spam` or `fake`. Hiding (`rejected`) without one returns `422` on `reason`; other statuses ignore it. Hiding never changes the customer's text.

The email reply answers `200` with `{ "sent": true }` once the email is queued. It leaves in the background and is tried again for 24 hours if sending fails ([ADR 0054](../decisions/0054-store-emails-through-gmail.md)), so the answer does not mean it was delivered.

Public reply body: `{ "text": "at most 1000 characters" }`. Both reply routes return the updated review. A hidden review takes no new or changed public reply (`422`); its earlier reply can still be removed.

`GET …/events` returns `{ "events": [ { "action", "reason", "actor", "at" } ] }`, oldest first. `action` is `hidden`, `published`, `returned_to_review`, `auto_published`, `reply_added`, `reply_updated`, `reply_removed` or `customer_edit`. `auto_published` marks the moment the 7-day rule made a pending review public; its `actor` is `system`. A `customer_edit` row's `actor` is `customer`; the other rows name the staff member.

To talk to the customer about a review, staff start a support conversation with `POST /staff/support-conversations`, sending `linked_type` `product_review` or `store_rating` and the review's id as `linked_id`. The review must belong to that customer (`403` otherwise). Customers cannot link their own conversations to a review.

Success shape:

```json
{
  "message": "Reviews retrieved successfully.",
  "data": {
    "reviews": [
      {
        "id": 8,
        "source": "product",
        "customer": "Rama Ali",
        "product": "Mosaic Mirror",
        "rating": 5,
        "text": "Excellent quality",
        "status": "pending",
        "status_label": "بانتظار",
        "submitted_at": "2026-12-06T10:00:00+00:00",
        "auto_published": false,
        "decision_due_at": "2026-12-09T10:00:00+00:00",
        "auto_publish_at": "2026-12-13T10:00:00+00:00",
        "overdue": true,
        "moderation": null,
        "public_reply": null,
        "customer_user_id": 41,
        "edited_at": null,
        "support_conversation": null,
        "analysis": {
          "status": "analysed",
          "emotions": [ { "key": "anger", "probability": 0.91 }, { "key": "disgust", "probability": 0.58 } ],
          "model": { "id": "model-id", "version": "model-version" },
          "analysed_at": "2026-12-06T10:00:05+00:00"
        }
      }
    ],
    "rules": { "public_reply_max": 1000, "email_reply_min": 10, "conversation_subject_max": 255, "conversation_body_max": 5000, "auto_publish_days": 7 },
    "analysis": {
      "service": "unavailable",
      "emotions": [
        { "key": "anger", "follow_up": true },
        { "key": "disgust", "follow_up": true },
        { "key": "sadness", "follow_up": true },
        { "key": "fear", "follow_up": false },
        { "key": "surprise", "follow_up": false },
        { "key": "joy", "follow_up": false }
      ]
    }
  }
}
```

- `rules` holds the public reply's maximum length, the email reply's minimum length, the support conversation's subject and first-message limits, and the days after which a waiting review publishes itself. The moderation board and the email reply form read them from here; the same values drive the validation of `public-reply`, `reply` and the support conversation routes.
- `customer` is the customer's name, or `null` when the review has no customer account. `product` is the product's name, or `null` for a store rating or a deleted product. Each screen names a missing one in its own language.
- `status` is the one customers see: a pending review sent 7 or more days ago shows as `published`, with `auto_published: true`. The `status` filter uses it too.
- `overdue` is true for a pending review past `decision_due_at`, 72 hours after `submitted_at`.
- `auto_publish_at` is when a pending review publishes itself, 7 days after `submitted_at`. It is `null` for a decided review and for one that never publishes itself because no received order stands behind it (a product review with no customer, a store rating with no order).
- `moderation` is the last staff decision, `{ "action", "reason", "by", "at" }`, or `null`.
- `public_reply` is `{ "text", "by", "at" }`, or `null`.
- `customer_user_id` is the customer's account, for starting a support conversation; `null` when the review has no customer behind it.
- `edited_at` is when the customer last edited the review, or `null`.
- `support_conversation` is `{ "id", "status", "last_message_at" }` for the newest conversation staff opened about this review, or `null`.
- `analysis` on a review is its stored emotion analysis ([ADR 0033](../decisions/0033-review-emotion-analysis.md)). `status` is `analysed`, `pending` (saved, waiting for the analyser) or `no_text` (stars only; never analysed, and no emotion is read from the stars). Only an `analysed` one has `emotions`, the active emotions strongest first with their `probability` from 0 to 1, the `model` that found them and `analysed_at`. An empty `emotions` list means neutral. Every route that returns a review (`status`, `public-reply`) includes it.
- `analysis` on the list is the emotion catalogue the screens render from: each emotion's `key` in display order, and `follow_up` when a review with it needs a team member to contact the customer. Both come from `backend/config/review_analysis.php`. `service` is `unavailable` when no analyser is configured or a call met an outage in the last minute ([ADR 0052](../decisions/0052-laravel-calls-jev-for-review-emotions.md)), otherwise `available`; stored results stay valid either way. Customer routes never carry any analysis field.

### Admin notifications

Routes:

- `GET /admin/notifications?per_page=25&cursor=&read=0&category=order`
- `POST /admin/notifications/{notification}/read`
- `POST /admin/notifications/read-all`

Integration note: use on the admin notification bell dropdown and notifications center page. The bell asks for `per_page=8`, the page for the lists that it shows.

Any query parameter gives one page of the list, the latest first; without one the answer holds every notification and `page` is `null`. All three roles take the same parameters:

- `per_page`: 1 to 50, 25 when it is left out.
- `cursor`: `next_cursor` of the page before. The next page goes on after the last row, so what is read or arrives in between neither hides a row nor brings one twice.
- `read`: `0` for the ones that nobody has read yet, `1` for the ones that were read.
- `category`: `order`, `alert`, `message`, `financial` or `user`. `other` is every type that is none of these.

Body for `POST /admin/notifications/read-all`: none

Success shape:

```json
{
  "message": "Notifications retrieved successfully.",
  "data": {
    "notifications": [
      {
        "id": 3,
        "type": "order",
        "type_label": "طلب",
        "title": "طلب جديد ORD-20260505-0012",
        "description": "من سارة الأحمد بقيمة $185.50.",
        "translation": {
          "key": "new_order",
          "order_number": "ORD-20260505-0012",
          "customer": "سارة الأحمد",
          "amount": "185.50"
        },
        "timestamp": "2026-05-05T09:20:00.000000Z",
        "read": false,
        "link": "/admin/orders/12"
      }
    ],
    "page": {
      "per_page": 8,
      "unread_count": 30,
      "remaining": 1232,
      "next_cursor": "1777972800_3"
    }
  }
}
```

`unread_count` counts every notification that waits to be read, whatever the filters are; `remaining` counts the ones that fit the filters and follow this page. `next_cursor` is `null` on the last page.

The newest `timestamp` comes first. A stock transfer has one notification per location and title: each later step writes over it, marks it unread and gives it the time of that step.

`title` and `description` are the Arabic text. In every staff notification list (Admin, store manager and online manager), `translation` is `{key, ...values}` for every kind in [`StaffNotificationKind`](../backend/app/Support/StaffNotificationKind.php), which lists the values of each; the English interface writes its own sentence from them ([`staffNotificationText.mjs`](../frontend/shared/staffNotificationText.mjs)). It is absent on older rows, which show the Arabic text.

### Admin profile and password

Routes:

- `GET /admin/profile`
- `PUT /admin/profile`
- `PUT /admin/profile/password`

Integration note: use on the admin account settings page.

Profile update body:

```json
{
  "first_name": "Admin",
  "last_name": "User",
  "email": "admin@example.com",
  "phone": "0999000001",
  "address": "Damascus"
}
```

Password update body:

```json
{
  "current_password": "password123",
  "password": "new-password123",
  "password_confirmation": "new-password123"
}
```

Success shape:

```json
{
  "message": "Profile retrieved successfully.",
  "data": {
    "profile": {
      "id": 1,
      "full_name": "Admin User",
      "email": "admin@example.com",
      "role": "admin",
      "status": "active"
    }
  }
}
```

## Store Manager Portal APIs

All endpoints in this section require the staff cookie session for a physical store manager:

```http
Cookie: staff session cookie
```

The session must belong to a user with actor type `store-manager` assigned to a physical store. Mutations also require the URL-decoded `XSRF-STAFF` cookie in `X-XSRF-TOKEN`.

Important:

- The authenticated store manager must be assigned to a store
- All product, order, review, message, inventory, and notification data is automatically scoped to that assigned store

### GET `/store-manager/pos/products`

Return up to 50 visible products, ordered by name and then ID, with their available quantities at the manager's branch. `total` counts all that match, and `page` brings the next 50. With no search term, the catalog includes products with positive available stock. A name search can also return matching products with zero available stock. Looking up products and composing an invoice leave stock and cash unchanged.

The POS uses this endpoint for the initial catalog and product-name search.

Query params:

- `search` is optional. When provided, it must be a non-blank product name or partial name of up to 100 characters. Spellings of one letter count as the same (`ة` and `ه`, `أ` and `ا`), and vowel signs are not needed.
- `page` is optional and starts at 1.

Success `200`:

```json
{
  "message": "POS products retrieved successfully.",
  "data": {
    "products": [
      {
        "id": 5,
        "name": "Mosaic Mirror",
        "category": "Handmade Decor",
        "category_english_name": "Handmade Decor",
        "qr_enabled": true,
        "qr_code": "QR-DA-005",
        "image": "mosaic-mirror.jpg",
        "price": 120,
        "available_quantity": 3
      }
    ],
    "total": 1
  }
}
```

The `image` field contains the product image reference or `null`. `category` and `category_english_name` are `null` for a product without a category; `category_english_name` is also `null` when the category has no English name.

### Paired phone scanner and POS draft

All `/store-manager/pos/...` routes below require the staff cookie, staff CSRF for mutations, and a physical branch manager. Their responses are direct JSON, rather than the usual `data` wrapper. The server derives the branch from the staff account.

- `POST /store-manager/pos/pairing-codes` returns an `id`, a one-use `code`, and `expires_in: 120`. The code is a secret; place it in the phone scanner URL fragment, never in a query string or server log. Generating a new code invalidates the previous unused code for the branch.
- `GET /store-manager/pos/pairing-codes/{id}` returns `pending`, `consumed`, or `expired` for the issuing session.
- `GET /store-manager/pos/phones` lists active paired grants and their labels, optional automatic `device_name`, expiry, last scan, last heartbeat and scan count, plus `pos_ready` for the current validated branch POS lease. `PATCH /store-manager/pos/phones/{id}` updates `label`; `DELETE` on that path or on `/store-manager/pos/phones` revokes one or all branch phones.
- `POST /store-manager/pos/draft/lease` accepts a UUID `tab_id` and boolean `realtime_ready`. It acquires or renews the exclusive 15-second lease and returns the draft state, generation, revision, lines, product details, optional `coupon` (ID, code, type and value) and a saved receipt when present. `DELETE` releases it. A different active tab receives `409`.
- `PUT /store-manager/pos/draft/coupon` takes `tab_id`, `revision` and `coupon_code` (null removes). An accepted edit advances the revision and returns the selected coupon or null. A stale edit returns 409 and an unavailable public code returns 422. No usage is spent before confirmation.
- `PUT /store-manager/pos/draft/line` accepts `tab_id`, `revision`, `product_id`, and `quantity` (zero removes the line); stale revisions or unavailable quantities return `409`. `POST /store-manager/pos/draft/review` freezes the current revision; `POST /store-manager/pos/draft/edit` returns a review to editing or starts a fresh invoice after a receipt.
- `POST /store-manager/pos/draft/scans/{id}/ack` accepts `tab_id` and atomically applies an eligible pending scan once. `POST /store-manager/pos/draft/sale` confirms the frozen draft with `tab_id`, `revision`, `confirmation_key`, `prices` (product ID and optional overridden unit price entries), and optional `final_total`. For a coupon sale send `coupon_code`, an empty `prices` array and no manual total. The code must match any applied draft coupon. Confirmation rechecks availability, terms and POS limits, then returns `sale.coupon_code`, `sale.coupon_discount` and the net `sale.total`. An identical retry is idempotent. A different code with that confirmation key returns 409.

The phone first exchanges `{ "code": "…", "label": "…", "device_name": "…" }` at `POST /pos/phone-pairings`; this returns a seven-day bearer token with `pos:scan` only. The optional `device_name` (up to 80 characters) describes the model or device family separately from the editable label. Subsequent phone endpoints require that persisted device token, not a staff or customer cookie: `GET /pos/phone`, `POST /pos/phone/heartbeat`, `DELETE /pos/phone`, `PUT /pos/phone/coupon`, `POST /pos/phone/scans`, and `GET /pos/phone/scans/{request_id}`. When ready, the phone status and heartbeat include `generation`, `revision` and `coupon_code`. PUT the generation, revision and a public coupon code (or null) to the phone coupon endpoint. Only the code and new revision are returned. The endpoint rejects stale or non-editable drafts with 409. A scan includes a UUID `request_id` and product `code`; the result contains only its outcome and nonfinancial product/quantity feedback. A rejected scan returns HTTP 409 with `readiness` set to one of `away`, `logged_out`, `review`, `receipt`, `offline`. A conflicting request ID returns 409 without a readiness reason. When somebody else writes for longer than the database waits, a phone endpoint returns `503` with `Retry-After: 1`: nothing was saved, and the same request can be sent again. Unacknowledged requests expire without replay. Camera access on a phone requires HTTPS. See [ADR 0016](../decisions/0016-phone-scanner-draft-and-readiness.md) for the lease, revocation and in-flight boundaries.

### GET `/store-manager/dashboard`

Return tasks and financial metrics for the authenticated manager's assigned active physical branch. The response does not include other branches' records. Daily POS sales use `InStoreSale.total` by `confirmed_at`; return refunds use actual `customer_return_refund` treasury movements by `posted_at`; current treasury is the branch's signed movement balance; receivable follows confirmed actual-paid amounts less counted settlement receipts, and the `branch_receivable` metric is what the branch is still owed: that receivable less settlement money still in transit, floored at zero (an under-review shortfall stays owed). Report metric options include a tab and date only; the API derives the branch from the authenticated manager.

Integration note: use on the store manager dashboard home.

Body: none

Success `200`:

```json
{
  "message": "Dashboard retrieved successfully.",
  "data": {
    "scope": "branch",
    "as_of": "2026-11-18T13:30:00+03:00",
    "business_date": "2026-11-18",
    "workbench": {
      "role": "branch",
      "business_date": "2026-11-18",
      "as_of": "2026-11-18T13:30:00+03:00",
      "timezone": "Asia/Damascus"
    },
    "tasks": [
      {
        "key": "outgoing_transfers_awaiting_dispatch",
        "count": 1,
        "destination": "stock-transfers",
        "items": [
          {
            "id": 17,
            "reference": "TR-0017",
            "label": "Mosaic Mirror",
            "destination": "stock-transfers",
            "options": { "transferId": 17 }
          }
        ]
      },
      {
        "key": "branch_settlements_awaiting_receipt",
        "count": 0,
        "destination": "settlements",
        "items": []
      }
    ],
    "metrics": [
      {
        "key": "today_pos_sales",
        "amount": 150,
        "destination": "financial-reports",
        "options": { "tab": "sales", "filters": { "date": "2026-11-18" } }
      },
      {
        "key": "branch_receivable",
        "amount": 120,
        "destination": "financial-reports",
        "options": { "tab": "settlements", "filters": { "date": "2026-11-18" } }
      }
    ]
  }
}
```

### Store manager product management

Routes:

- `GET /store-manager/products`
- `GET /store-manager/products/{product}`

Integration note: use on the store manager catalog page. Branch managers change products through product requests, not directly.

Both manager product lists include the full catalog. Filter inventory by `has_site_balance`, which is true when the manager’s own location has a balance row, even at 0. Products without a row are still eligible for restock requests.

Query params for `GET /store-manager/products`:

- `search` optional product-name search
- `category` optional category-name filter
- `status` optional product status filter

Success shape:

```json
{
  "message": "Products retrieved successfully.",
  "data": {
    "products": [
      {
        "id": 2,
        "name": "Copper Tray",
        "price": 90,
        "stock": 8,
        "has_site_balance": true,
        "status": "active"
      }
    ]
  }
}
```

### Store manager product requests

Every branch request sends a staff notification after commit (`type: alert`) to its reviewers: Admin for all three types, linking to `/admin/products?tab=requests&request=<id>`, and the online manager for `addition` and `modification`, linking to `/store/products?tab=review-requests&request=<id>`. The titles are «طلب إضافة جديد», «طلب تعديل جديد» and «طلب تعبئة جديد». Their `translation` key is `product_request` (see [Admin notifications](#admin-notifications)). An online manager's own restock request notifies no one.

The four lists of product requests (`GET /admin/product-requests`, `/store-manager/product-requests`, `/online-manager/product-requests` and `/online-manager/product-requests/mine`) take the same optional filters. Without one, the answer holds every request with `page: null`.

| Filter | Values |
| --- | --- |
| `state` | `open`: only requests that still wait (`pending`, `processing`, `partially_fulfilled`, `awaiting_purchase`). A restock is open while one of its lines waits. |
| `request` | One request in any state, by its `id`: `34`, or `restock-12` for a restock. An unknown one gives an empty list. |
| `page`, `per_page` | One page of the whole list, `10`, `25` (default) or `50` rows. |
| `q` | With `page`: every typed word stands in the number, the product names, the QR code, the location or the requester. Letters are folded as in the shop's search. |
| `sort` | With `page`: `newest` (default), `oldest`, or `name` (one row for each product asked for, so what two places ask for stands together; `q` then looks at that product alone). |
| `type`, `status` | `restock`, `addition` or `modification`; one request status (without `page` only). |

With `page`, `data.page` holds `page`, `per_page`, `total` (rows that match), `counts` (`all`, `restock`, `addition`, `modification`, before the search and the type) and `rows` in their order (`request_id`, and `line_id` when the row is one line of a restock). `data.requests` holds only the requests of these rows.

`GET /store-manager/product-requests` returns requests belonging to the authenticated manager's assigned branch. Restocks are grouped into a parent request with stable `id`/`number` and `lines`, each containing a product, line status, optional requested quantity, and current branch balance. Restock lines also include allocated, actually received, outstanding, remaining, and closed quantities; linked transfers and their receipt/shortage events; reviewer decisions, actor, time, and any closure reason. This history is read-only for branch managers.

Submit a multi-item restock with `POST /store-manager/product-requests`:

```json
{
  "type": "restock",
  "items": [
    { "product_id": 11, "quantity": 5 },
    { "product_id": 12, "quantity": null }
  ]
}
```

`items` must contain 1 to 100 distinct existing product ids. `quantity` is optional or `null`; when supplied it must be a positive integer. A blank quantity means the manager will estimate it during the separate review workflow, and is stored as `null`, not zero. Submission is atomic. It does not change product or location stock. The response is `201` and includes the grouped request with product images and current balances.

### Admin restock review

Only Admin sessions can read comparisons or make restock review decisions. Branch and Online Managers can read their own restock history but receive `403` for these Admin routes.

`GET /admin/product-requests/restock/{productRequest}/comparison?days=30` accepts `days=7`, `30`, or `90` (default `30`) and returns the requested product's balances and sales at each active location. `available_quantity` is the balance's current available quantity minus outgoing transfers still in `awaiting_sender`. Transfers in transit or with a shortage are already represented by reserved stock and are not subtracted again. Sales include confirmed point-of-sale quantities and received Online allocations within the selected window, leaving out cancelled, returned and refused orders. The response identifies the requesting location and the recommended source; each comparison is specific to the line's product.

Create a split allocation with `POST /admin/product-requests/restock/{productRequest}/allocations`:

```json
{
  "source_store_id": 7,
  "quantity": 3,
  "idempotency_key": "restock-review-action-uuid"
}
```

`quantity` must be a positive integer. It may exceed what a known-quantity line still needs (the reviewer is warned in the UI and decides); the line's `remaining_quantity` then reads `0`. The only cap is the source's current available stock, which also accounts for other outgoing transfers awaiting sender confirmation. The source balance and line are locked while capacity is checked and the transfer and allocation are created. The response includes the linked transfer reference and status. Reusing the same key and payload returns the existing allocation; reusing it with different values returns `409`.

A cancelled transfer counts toward none of the line's `transferred_quantity`, `received_quantity` or `outstanding_quantity`, so `remaining_quantity` includes what it would have brought.

Review actions use a unique `idempotency_key` (string, max 120 characters). `awaiting-purchase` moves an open line to awaiting purchase, and `reopen` returns it to partially fulfilled when a transfer that was not cancelled is linked, otherwise to pending. `complete` is only valid for a partially fulfilled manager-estimate line (at least one linked transfer was created); it does not require shipment or receipt, and later shipment and receipt leave the line fulfilled. A line awaiting purchase must be reopened first. A known-quantity line is marked fulfilled automatically when its requested quantity is received. `close` accepts an optional `reason` (string, max 2000 characters), stores the unfulfilled remainder, and exposes the reason in requester history. Review decisions do not move stock. Only sender shipment and recipient receipt actions apply the existing transfer balance rules.

### Store manager order management

Routes:

- `GET /store-manager/orders`
- `GET /store-manager/orders/{order}`
- `POST /store-manager/orders/{order}/status`

Integration note: use on the store manager orders list, order details page, and fulfillment controls.

Query params for `GET /store-manager/orders`:

- `search` optional order-number or customer-name search
- `status` optional status filter
- `payment_method` optional payment method filter

Status body for `POST /store-manager/orders/{order}/status`:

```json
{
  "status": "shipped"
}
```

Success shape:

```json
{
  "message": "Orders retrieved successfully.",
  "data": {
    "orders": [
      {
        "id": 12,
        "order_number": "ORD-20260505-0012",
        "store": "Main Store",
        "customer": "Rama Ali",
        "items_count": 1,
        "amount": 120,
        "status": "processing",
        "status_label": "قيد التجهيز"
      }
    ]
  }
}
```

### Store manager reviews

Branch managers have no review routes: `/store-manager/reviews…` returns `404`. The admin and the online manager moderate reviews; see [Admin reviews](#admin-reviews).

### Store manager messages

`GET /store-manager/messages` and `POST /store-manager/messages/{kind}/{message}/status` always answer `403`: customers' contact messages are for the admin and the online manager. Branch managers have no access to custom orders or wholesale requests either.

### Store manager notifications

Routes:

- `GET /store-manager/notifications`, with the parameters and the `page` of [the admin's list](#admin-notifications)
- `POST /store-manager/notifications/{notification}/read`
- `POST /store-manager/notifications/read-all`

Integration note: use on the store manager notification bell and notification center.

Success shape:

```json
{
  "message": "Notifications retrieved successfully.",
  "data": {
    "notifications": [
      {
        "id": 3,
        "type": "alert",
        "type_label": "تنبيه",
        "title": "Low stock",
        "description": "Mosaic Mirror is below the minimum quantity.",
        "read": false,
        "link": "/store/products/5"
      }
    ],
    "page": null
  }
}
```

### Store manager profile and password

Routes:

- `GET /store-manager/profile`
- `PUT /store-manager/profile`
- `PUT /store-manager/profile/password`

Integration note: use on the store manager account settings page.

Profile update body:

```json
{
  "first_name": "Store",
  "last_name": "Manager",
  "email": "manager@example.com",
  "phone": "0999000002",
  "address": "Damascus"
}
```

Password update body:

```json
{
  "current_password": "password123",
  "password": "new-password123",
  "password_confirmation": "new-password123"
}
```

Success shape:

```json
{
  "message": "Profile retrieved successfully.",
  "data": {
    "profile": {
      "id": 2,
      "full_name": "Store Manager",
      "email": "manager@example.com",
      "role": "store-manager",
      "status": "active",
      "store": {
        "id": 1,
        "name": "Main Store"
      }
    }
  }
}
```

## Online Manager Portal APIs

All endpoints in this section require the staff cookie session for a user with actor type `online-manager`, assigned to the unique Online store. Physical store-manager sessions cannot use these routes.

The online manager can configure physical branches and warehouse as sales sources. Its product response lists branch location quantity and, for the warehouse, `offered_quantity` (what the warehouse offers online now) beside the grant's stored totals, but omits the raw physical warehouse quantity. Customer availability is the online store's own stock plus enabled sources selected for that product; a warehouse source contributes no more than the allowance remaining after consumption. Disabling a source globally does not change the product-specific `visible` setting.

`PUT /online-manager/products/{product}/online-visibility` with `{ "visible": false }` hides a product from the online store only (#86 «إخفاء/إظهار المنتج»): it leaves the customer catalog, its online availability reads 0 and checkout refuses it, while branches keep selling it in person. `online_visible` in the product response reports the setting. Only the Online Manager can change it.

`PUT /online-manager/products/{product}` edits a catalog card directly (#59). Optional fields include `name`, `name_en`, `details`, `details_en`, `price`, `max_quantity_per_order` and `category_id` (#325). `category_id` takes an existing category id, an inactive one included. A `null` category leaves the card «غير مصنف» and omitting it keeps the current category. Stock and status are unchanged. An omitted `name_en` keeps the manual name, while a blank or null value clears it and allows queued translation. Each row of `GET /online-manager/products` returns `name_en` (manual), `english_name` (display), `category` (the category's name), `category_id` and the nullable `max_quantity_per_order`.

The stores manager has the same online-visibility actions in the Admin Products tab (#59 comment 7133954258), over the same preferences: `GET /admin/online-catalog` (the Online Manager's `sources` and `products`), `PUT /admin/online-sources/{store}/status` (`enabled`), `PUT /admin/online-sources/order` (`store_ids`), `PUT /admin/products/{product}/online-sources/{store}` (`visible`) and `PUT /admin/products/{product}/online-visibility` (`visible`). `PUT /admin/products/{product}` also accepts `details`.

### The order's journey

`GET /admin/orders/{order}` and `GET /online-manager/orders/{order}` return `order.journey` (#404): what happened to the order, who did it and when, read from the order, its allocations, its refusal and its return visits. Each entry has `step`, `at` and `by` (`{ id, name }`), and both are `null` when the step happened but no date or person was kept. The steps are `placed`, `own_stock`, `shortage`, `missing` (handed over and not counted), `found` (its place found what it had reported missing, and prepares it again), `replaced`, `handed_off`, `handoff_undone`, `received`, `shipped`, `delivered`, `refused`, `parcel_received`, `refunded` and `cancelled`. A step about pieces adds `place`, `place_kind`, `quantity` and `piece` (the allocation's id), and `replaced` adds `to`. `shipped` adds the agreed shipping price as `amount`. `refunded` adds the cash given back as `amount`, with the part of it for shipping in `shipping`. The lists leave `journey` out. Each item of an Admin order also has `pieces` (`id`, `source`, `quantity`, `status`), to read where its allocations stand; the Admin does not act on them.

### Online order outcome: deliver and refuse

A domestic shipped parcel ends in one of two ways (#297). The Admin and online order payloads expose `is_domestic`. For a shipment outside Syria, the online manager sees `can_deliver: true` and `can_refuse: false` while shipped, and a refusal attempt returns `422` on `international_order`. Both answer `409` unless the order is `shipped`, so a second delivery, a refusal after delivery, a delivery after refusal and a second refusal are all refused. Each sends `fulfillment.status.changed` after commit.

- `POST /online-manager/orders/{order}/deliver`, no body: the order becomes `completed`, `delivered_at` is now and `delivered_by` the online manager. For a domestic shipment the 3-day return window starts on this date. A missing order answers `404` to deliver and refuse.
- `POST /online-manager/orders/{order}/refuse`:

```json
{ "reason": "no_defect", "note": "optional, up to 1000 characters", "destination_store_id": 3 }
```

`reason` is `defect` or `no_defect`. `destination_store_id` is where the courier returns the parcel: the Online store or an active branch, never the warehouse (`422` with that field key otherwise). The order becomes `refused`; no stock moves until the parcel is received. A refused order can no longer be cancelled, prepared or shipped (`can_ship` is `false`). When the destination is a branch, that branch's manager gets a staff notification after commit (`type: order`, title «طرد مرفوض عند الاستلام ORD-…», the order number in a Unicode LTR isolate per [ADR 0039](../decisions/0039-user-text-direction.md); `translation` key `refused_parcel`, see [Admin notifications](#admin-notifications)), linking to `/store/returns?section=parcels&open=<refusal id>`; a parcel coming back to the Online store notifies no one.

A refused order is not a sale, like a cancelled one ([ADR 0044](../decisions/0044-refused-delivery.md)): the financial reports, the online and Admin dashboards' online sales, restock sales in the comparison, the Admin's `/admin/analytics` monthly revenue and product sales counts and `/admin/financials` leave it out. Cash on delivery was never paid, so `/admin/financials` lists no transaction for it and counts it in neither revenue nor refunds. It is not a received order: product reviews, the store rating and return requests answer it as for an undelivered order.

Both answer `{ "message": "…", "data": { "order": { … } } }` with the online order. An opened online order (`GET /online-manager/orders/{order}` and the answers of its actions) carries the fields below. A row of the list has `is_domestic`, `can_deliver` and `can_refuse` of them, and of a `refusal` its `id`, `destination` (`name`, `kind`) and `received_at`, which say whose turn it is.

```json
{
  "delivered_at": "2026-12-19T10:00:00.000000Z",
  "delivered_by": { "id": 5, "name": "Online Manager" },
  "refusal": {
    "id": 12,
    "reason": "no_defect",
    "note": "العميل غيّر رأيه",
    "destination": { "store_id": 2, "name": "Damascene Art Downtown", "kind": "physical" },
    "refused_at": "…",
    "refused_by": { "id": 5, "name": "Online Manager" },
    "received_at": null,
    "received_by": null,
    "units": [
      { "product_cart_id": 91, "unit_ordinal": 1, "product_id": 3, "product_name": "Mosaic Mirror", "product_image": null, "unit_price": "120.00", "condition": null, "note": null }
    ]
  },
  "can_deliver": false,
  "can_refuse": false,
  "refusal_destinations": [
    { "store_id": 7, "name": "المتجر الإلكتروني", "kind": "online" },
    { "store_id": 2, "name": "Damascene Art Downtown", "kind": "physical" }
  ]
}
```

`refusal` is `null` unless the order was refused. `refusal_destinations` lists the Online store first, then active branches by name. The customer's order shows only the `refused` status and its tracking step, never the reason or the note. `refusal.units` lists every purchased unit (an order line and its one-based ordinal, [ADR 0011](../decisions/0011-online-return-receipt-and-damaged-custody.md)) with the saved product name, image and gross unit purchase price (`unit_price`, the amount a damaged unit records); `condition` and `note` stay `null` until the parcel is received. The Admin's order carries the same `refusal`.

### Refused parcels: receive and inspect

Only the location chosen at refusal receives the parcel (#302). `GET /online-manager/refused-parcels` lists every parcel; `GET /store-manager/refused-parcels` lists those sent to the assigned branch. Both put pending parcels (`received_at` is `null`) first, newest first in each group:

```json
{
  "parcels": [
    { "order_id": 42, "order_number": "ORD-20261218-0042", "id": 12, "reason": "defect", "note": null,
      "destination": { "store_id": 2, "name": "Damascene Art Downtown", "kind": "physical" },
      "refused_at": "…", "refused_by": { "id": 5, "name": "Online Manager" },
      "agreed_shipping_price": "12.50", "courier_paid": null, "courier_paid_max": "999999999999.99",
      "received_at": null, "received_by": null, "units": [ … ], "can_receive": true }
  ]
}
```

Each item adds the order ID and number, `can_receive` (pending and sent to the caller's location), and three USD values to the order's `refusal`. `courier_paid_max` is the maximum payment accepted at receipt. The agreed dispatch price `agreed_shipping_price` is a reference only and may be null for older orders. The receiving location sees the current approved `courier_paid` as a two-decimal string, including `"0.00"` for an explicit zero. This field is null before receipt, on older receipts without a recorded answer, and for another location's parcels.

`POST /{online-manager|store-manager}/refused-parcels/{refusal}/receive` requires the amount the receiving location paid the courier and one entry for each purchased unit.

```json
{ "courier_paid": "10.05", "units": [
  { "product_cart_id": 91, "unit_ordinal": 1, "condition": "intact" },
  { "product_cart_id": 91, "unit_ordinal": 2, "condition": "damaged" },
  { "product_cart_id": 91, "unit_ordinal": 3, "condition": "missing", "note": "required, up to 1000 characters" }
] }
```

- `404`: the parcel was sent to another location.
- `422` on `courier_paid` if missing or invalid. Enter a decimal USD amount from 0 through the parcel’s `courier_paid_max` (a decimal USD string) with at most two fractional digits. The receipt form starts empty.
- `409`: the order is no longer `refused`, or an intact or damaged unit's product card no longer exists.
- `422`: a unit is missing, repeated or out of range (`units`), a `condition` is not `intact`, `damaged` or `missing`, or a missing unit has no note (`units.<i>.note`).

Under the [ADR 0011](../decisions/0011-online-return-receipt-and-damaged-custody.md) lock order (receiving store, then order, then refusal) each unit takes effect once. An intact unit adds 1 to the receiving location's balance. A product that still has no balance row anywhere ([ADR 0043](../decisions/0043-catalog-wide-categories-stock-location.md)) goes back to `products.amount` when the online store receives it; when a branch receives it, its `products.amount` first moves once into an online-store row, so the shop keeps the same stock. A damaged unit enters damaged inventory at that location in the receiver's custody, with `classification_reason` `refused_delivery` and the gross purchase price as its amount. A missing unit moves no stock. The parcel saves `received_by` and `received_at`, the order sends `fulfillment.status.changed`, and each intact unit appears in that location's daily log as a `refusal_restock` row. A second receipt changes nothing and answers the stored result. The response is `{ "data": { "parcel": { … } } }`.

The receipt transaction creates one linked `transport` expense and one treasury debit at the receiving location for a positive payment. Zero creates neither. Replaying a receipt returns its saved result. The daily log's `refused_parcel` entry includes `courier_paid` without a sale or refund `amount`. Only the `expense` entry counts the payment. The parcel stays on the receipt day and reflects [later corrections](#admin-correction-endpoints). A new expense created by correction appears on the correction day.

`customer_no_defect_refusals` («مرات الرفض بلا عيب», #303) is how many of the order's customer's orders were refused with reason `no_defect`; a `defect` refusal does not count, and `0` means none. It is on every online order row and on the Admin's `GET /admin/orders` and `GET /admin/orders/{order}` rows (`null` on a branch manager's store-scoped rows and for an order with no customer). The customer never receives it. A list counts every row's customer in one grouped query.

### GET `/online-manager/dashboard`

Return role-scoped incoming order allocations, orders ready to ship, today's online sales/refunds, the Online store's current treasury balance, and physical-branch receivables. The manager's store is derived from authentication. In-transit allocations may originate from any branch or warehouse because the Online manager receives the handed-off allocation.

Online sales use saved `Cart.total_price_after_coupon` at `COALESCE(placed_at, created_at)`, excluding cart, cancelled and refused states. A refused order is never ready to ship. Return refunds use actual `customer_return_refund` treasury movements by `posted_at`; they remain separate from sales. The `branch_receivables` metric is the sum of what each branch is still owed: its settlement receivable less money in transit, floored at zero; each `workbench.receivables` row keeps the raw `receivable_amount`. Metric navigation options include a tab and business date, while task options identify the order and allocation detail.

Integration note: use on the online manager dashboard home.

Body: none

Success `200`:

```json
{
  "message": "Dashboard retrieved successfully.",
  "data": {
    "scope": "online",
    "as_of": "2026-11-18T13:30:00+03:00",
    "business_date": "2026-11-18",
    "workbench": {
      "role": "online",
      "business_date": "2026-11-18",
      "as_of": "2026-11-18T13:30:00+03:00",
      "timezone": "Asia/Damascus"
    },
    "tasks": [
      {
        "key": "incoming_order_allocations",
        "count": 1,
        "destination": "online-orders",
        "items": [
          {
            "id": 31,
            "reference": "DA-0031",
            "label": "Copper Tray",
            "destination": "online-orders",
            "options": { "orderId": 31, "allocationId": 58 }
          }
        ]
      },
      {
        "key": "orders_ready_to_ship",
        "count": 0,
        "destination": "order-fulfillment-tasks",
        "items": []
      }
    ],
    "metrics": [
      {
        "key": "today_online_sales",
        "amount": 380,
        "destination": "financial-reports",
        "options": { "tab": "sales", "filters": { "date": "2026-11-18" } }
      },
      {
        "key": "branch_receivables",
        "amount": 120,
        "destination": "financial-reports",
        "options": { "tab": "settlements", "filters": { "date": "2026-11-18" } }
      }
    ]
  }
}
```

### GET `/online-manager/profile`

Return the signed-in online manager's profile and Online-store assignment.

### GET `/online-manager/products`

Return products with source availability and manager-editable visibility choices.

Success `200` contains `sources` for global source status, `products` with a per-product `sources` array and their `category` name (or `null`), and `categories`: the staff category list for the add window's category picker, every category in the saved order as `{ id, name, name_en, is_active }`, inactive ones included. `images` lists the product's gallery URLs, primary first, as in the other staff product lists:

```json
{
  "message": "Products retrieved successfully.",
  "data": {
    "sources": [
      {
        "store_id": 2,
        "name": "Damascene Art Downtown",
        "kind": "physical",
        "enabled": true
      }
    ],
    "products": [
      {
        "id": 11,
        "name": "Copper Tray",
        "images": [
          "http://localhost/storage/product-images/11/front.png",
          "http://localhost/storage/product-images/11/side.png"
        ],
        "qr_code": "QR-DA-011",
        "status": "active",
        "online_visible": true,
        "own_stock": 0,
        "has_site_balance": true,
        "available_quantity": 8,
        "sources": [
          {
            "store_id": 2,
            "name": "Damascene Art Downtown",
            "kind": "physical",
            "enabled": true,
            "visible": true,
            "available_quantity": 3,
            "location_quantity": 3
          },
          {
            "store_id": 1,
            "name": "المستودع المركزي",
            "kind": "warehouse",
            "enabled": true,
            "visible": true,
            "available_quantity": 2,
            "granted_quantity": 2,
            "warehouse_allowance_remaining": 2,
            "offered_quantity": 2
          }
        ]
      }
    ]
  }
}
```

`status` is the card's own state: `active`, `hidden` (sold nowhere) or `out_of_stock`. Warehouse source objects do not include `physical_quantity`. `available_quantity` is zero when a source is disabled globally or hidden for that product.

### Online Manager product requests

`GET /online-manager/product-requests` returns only addition and card-edit requests for the online review queue. It does not include restock requests. Use `POST /online-manager/product-requests/restock` to submit a restock for the assigned Online store, with the same JSON shape and validation rules as the branch endpoint above. Use `GET /online-manager/product-requests/mine` to read the signed-in manager's own request history, including grouped restocks, line allocations, actual receipt/shortage events, reviewer decisions, and any closure reason. Review actions remain Admin-only.

### PUT `/online-manager/sources/{store}/status`

Enable or disable a physical branch or the central warehouse as a global online source. Existing product choices are preserved.

Body:

```json
{
  "enabled": false
}
```

### PUT `/online-manager/products/{product}/sources/{store}`

Save the product-specific visibility for a physical branch or warehouse source. This setting may be changed while the source is globally disabled.

Body:

```json
{
  "visible": false
}
```

Both update routes return the saved `source` inside the standard `{message, data}` envelope. Invalid source or product ids return `404`; invalid request bodies return `422`.

## Store Expenses and Vendor Invoices

Physical store-manager endpoints require the staff cookie session for a `store-manager` assigned to a physical store. Ledger reads and writes are scoped to that assigned store. Invalid or foreign-store record ids return `404`. Admin review and corrections require the staff cookie session for an `admin`; the admin ledger may be filtered with `GET /admin/expenses-vendors?store_id={store}`.

Amounts must be positive numbers with at most two decimal places, except for a courier payment correction to zero. Expense categories are `supplies`, `staff`, `transport`, and `misc`. Creation endpoints accept a UUID `request_key`; repeating a key with the same data returns the original record without creating another entry, while reusing it with different data returns `409`.

### POST `/store-manager/expenses`

Body:

```json
{
  "request_key": "3598b56c-077d-40ad-925b-c6759899d40a",
  "description": "Packing material",
  "category": "supplies",
  "amount": 85000
}
```

Returns `data.expense` with the paid date and store. The same transaction records one negative treasury movement for the actual amount paid.

The expense ledger, daily log and financial report expense items expose `order_number` for courier expenses created at [parcel receipt](#refused-parcels-receive-and-inspect) or by correction. The ledger also provides `courier_paid_max` for linked expenses (null otherwise). The generated description stores the order number alone so staff apps can label a courier fee in the selected language. A custom description entered during correction stays as written. Other expenses have a null order number. Manual creation and correction ignore an `order_number` input. A linked expense keeps its original order and `transport` category when an admin corrects the amount or description.

### POST `/store-manager/vendor-invoices`

Body:

```json
{
  "request_key": "5cd3c85b-ae27-4e55-84c0-717d03b464e1",
  "vendor_name": "Cedar Workshop",
  "total_amount": 1000000,
  "received_note": "First half of the order received"
}
```

`vendor_name` is required (maximum 255 characters), `total_amount` must be positive, and `received_note` is optional (maximum 10,000 characters). Vendors with the same normalized name share one vendor record across stores. Receiving goods creates the invoice even if no payment has been made.

### POST `/store-manager/vendor-invoices/{invoice}/payments`

Body:

```json
{
  "request_key": "2ebc4200-9bfe-4361-a277-9d2a276c46d5",
  "amount": 900000,
  "note": "First payment"
}
```

`note` has a maximum of 10,000 characters. It is optional up to the amount still due and required above it, so also for every payment when nothing is due ([ADR 0058](../decisions/0058-vendor-entries-above-the-amount-due.md)). Without it, a payment above the amount due returns `422` with `errors.note` in the language of `Accept-Language` and `amount_due`, the amount still due when the payment was refused. Multiple payments are allowed. The outstanding amount never falls below zero, while `paid_amount` retains the full amount paid. A closed invoice returns `409` until reopened. A valid invoice outside the manager's store returns `404`. Only the amount actually paid creates one negative treasury movement, posted at the payment's original date.

### POST `/store-manager/vendor-invoices/{invoice}/notes`

Body: `{ "request_key": "<uuid>", "body": "Remaining items expected tomorrow" }`. The body is required (maximum 10,000 characters). A note records its creation date and creates no treasury movement. Closed invoices must be reopened before adding a note.

### POST `/store-manager/vendor-invoices/{invoice}/discounts`

Body: `{ "request_key": "<uuid>", "amount": 100000, "reason": "Missing items" }`. The reason is required (maximum 10,000 characters). A discount reduces the outstanding amount without creating a cash movement; a closed invoice must be reopened first. A discount above the amount still due, or any discount when nothing is due, returns `422` with `errors.amount` in the language of `Accept-Language` and `amount_due`, the amount still due when the discount was refused.

### PATCH `/store-manager/vendor-invoices/{invoice}/status`

Body:

```json
{
  "status": "on_hold",
  "hold_reason": "Waiting for the remaining delivery"
}
```

`status` must be `open`, `on_hold`, or `closed`; `hold_reason` is required for `on_hold` and is cleared for the other statuses. Status is manually controlled and stays independent of the invoice balance. Each actual status or hold-reason change records the acting user and before/after values.

### Admin correction endpoints

`PATCH /admin/refused-parcels/{refusal}/courier-payment` takes the refusal ID from `refused_parcel:{id}` and requires both fields.

```json
{ "courier_paid": "0.00", "reason": "The customer paid the courier directly." }
```

The Admin may correct only a received parcel with a recorded answer. The receipt rules apply to `courier_paid` (0 through `courier_paid_max`, at most two fractional digits). Pending or unanswered parcels return `404`. A successful response contains `data.expense` with its corrections, or null if zero was already recorded. Repeating the current amount leaves the ledger unchanged.

- From zero, a positive amount creates a linked transport expense and one debit at the receiving store at correction time.
- Between positive amounts, the original expense and debit change in place. The payment date stays fixed.
- To zero, the expense is voided and its audit records the change to zero. The full treasury retains the original debit and a matching positive `store_expense_reversal` with the correction reason at correction time. The expense and its outflow disappear from active expense ledgers, daily expenses and financial expense totals. A voided expense ID returns `404` on correction, even after a replacement is created.

`PATCH /admin/expenses-vendors/expenses/{expense}/correction` accepts `description`, `category`, `amount`, and required `reason`. A linked courier expense follows the same rules above and stays in `transport`. Other expenses still require at least `0.01`.

`PATCH /admin/expenses-vendors/vendor-payments/{payment}/correction` accepts `amount`, optional `note`, and required `reason`. `PATCH /admin/expenses-vendors/vendor-notes/{note}/correction` accepts `body` and required `reason`. These corrections retain the original date and update an existing debit in place where applicable.

`PATCH /admin/expenses-vendors/vendor-discounts/{discount}/correction` accepts `amount` (at least `0.01`), `discount_reason` (the discount's own reason) and `reason` (why it is corrected), all required. The discount may rise to what the invoice owes without it, and may always keep its present amount or go down ([ADR 0058](../decisions/0058-vendor-entries-above-the-amount-due.md)). A higher amount returns `422` with `errors.amount` in the language of `Accept-Language`, `amount_due` (what the invoice owes without this discount) and `amount_max` (the largest amount accepted). The response contains `data.discount` with its `corrections`. Like the other corrections, it works on a closed or held invoice, and it creates no treasury movement.

All corrections record the actor, reason and before/after values. Text fields and reasons have a 10,000-character maximum, except descriptions (255 characters). Invalid bodies return `422` with field errors. Missing records return `404` and manager accounts receive `403`.

## Branch Return Settlements

Settlement endpoints require the staff cookie session for the stated actor. They are separate from sales and return confirmation. The branch receivable is derived from confirmed `CustomerReturnVisit.actual_paid` values; a send reserves an amount in transit, and only a counted receipt credits branch treasury and reduces the receivable.

### GET `/online-manager/location-stock/{product?}`

Stock per location for the product-request review impact table. `{product}` is a product id; omit it for a card that does not exist yet (every quantity is `0`). Read-only. Rows are the active physical branches, then the Online store, then one warehouse row. The warehouse row has `kind: "warehouse_grant"` and its `quantity` is what the warehouse offers online now (the smaller of available warehouse stock and the unsold part of the grant), never the physical warehouse stock ([ADR 0006](../decisions/0006-location-stock-and-online-manager.md)). Unknown products return `404`; guests `401`; other staff actors `403`.

```json
{
  "data": {
    "locations": [
      { "store_id": 3, "name": "Damascus branch", "kind": "branch", "quantity": 3 },
      { "store_id": 2, "name": "Online store", "kind": "online", "quantity": 5 },
      { "store_id": 1, "name": "Central warehouse", "kind": "warehouse_grant", "quantity": 4 }
    ]
  }
}
```

For the same reason, `GET /online-manager/product-requests` and the review response return `impact` and `preview_quantity` as `null` for requests that belong to the central warehouse.

### GET `/online-manager/settlements`

Returns active branches with `accrued_amount`, `received_amount`, `receivable_amount`, `in_transit_amount`, `shortage_amount`, and `available_amount`, plus the online manager's settlement history.

### POST `/online-manager/settlements`

Send an amount up to the branch's `available_amount`.

```json
{
  "branch_store_id": 12,
  "amount": "200.00",
  "idempotency_key": "settlement-send-2026-001"
}
```

The first request returns `201`; an identical retry returns `200` with `data.replayed: true`. The send records one negative online-store treasury movement and creates a branch notification. Amounts above the available receivable return `422`; reusing the key with different data returns `409`.

### GET `/store-manager/settlements`

Returns only the authenticated branch manager's branch, balance summary, and incoming settlements.

### POST `/store-manager/settlements/{settlement}/receipts`

The branch manager counts and records cash actually received. A receipt may be partial; later cash can be confirmed on the same settlement while its outstanding amount is positive.

```json
{
  "amount": "180.00",
  "idempotency_key": "settlement-receipt-2026-001"
}
```

The first request returns `201`; an identical retry returns `200`. The event records the authenticated recipient and branch, adds one positive branch treasury movement for a positive counted amount, and notifies the online manager. An explicit zero count records a receipt event without a treasury movement and places the full amount under review. A first partial or zero receipt also notifies the administrator; subsequent receipts on that settlement do not repeat the mismatch notice. A different branch manager receives `403`. A receipt above the outstanding amount returns `422`; reusing a key with different data returns `409`.

### GET `/admin/branch-settlements`

Lists all physical branch balances and settlements for administrators.

### POST `/admin/branch-settlements/{settlement}/receipts`

An administrator who is the actual recipient can record a receipt using the same body and amount rules as the branch route. The authenticated administrator and settlement branch are recorded as recipient and receiving location.

### POST `/admin/branch-settlements/{settlement}/shortfall-release`

After reviewing a shortage, an administrator can document an amount that will not arrive and release it for a new send.

```json
{
  "amount": "20.00",
  "reason": "The cash count was audited and the missing amount was confirmed lost.",
  "idempotency_key": "settlement-release-2026-001"
}
```

The release appends a resolution event without creating a treasury movement. It cannot exceed the open shortage and does not permit a later receipt of the released amount. An identical retry returns the original result; a different payload using the same key returns `409`. Only administrators can release a shortfall.

Settlement status is derived as `in_transit`, `shortage`, `received`, or `resolved`. Online manager notification routes are `GET /online-manager/notifications`, `POST /online-manager/notifications/{notification}/read`, and `POST /online-manager/notifications/read-all`; the existing store-manager and administrator notification routes expose their settlement notices.

## Daily log

| Read endpoint | Location scope |
| --- | --- |
| `GET /api/admin/daily-log` | All locations by default. Pass `store_id` for one store or the central warehouse. |
| `GET /api/store-manager/daily-log` | The manager’s assigned physical store. |
| `GET /api/online-manager/daily-log` | The manager’s assigned `online-store`. |

The optional `date` is a Damascus business day (`YYYY-MM-DD`, default today). The server includes local midnight and excludes the next midnight. A valid `store_id` on a manager request cannot change the assigned location. `section` is a client filter. Reads leave stock, balances and statuses unchanged.

- `401` indicates a missing session. `403` covers the wrong role, a missing assignment or an assignment outside the role’s scope, including a branch manager assigned to a warehouse.
- `422` identifies an invalid or empty date or an invalid, empty or nonexistent store ID in `errors`.

The response’s `data` contains `date`, `timezone`, `entries`, `totals` and `movements`. Managers receive `store`. Admins receive `stores` and `selected_store_id` (null for all). Locations contain `id`, `name` and `system_key`. Both activity lists are arrays, empty when there are no results, newest first with natural ID order for ties.

### Totals

`totals` adds up the `amount` of the returned `entries`, as two-decimal USD strings, so no screen calculates them again.

```json
{
  "sales": { "in": "130.00", "out": "12.50", "kinds": [{ "type": "online_return", "amount": "12.50" }] },
  "expenses": { "out": "10.35", "kinds": [{ "type": "supplies", "amount": "10.35" }] }
}
```

In `sales`, `in` is the in-store and online sales and `out` is what was paid back for returns. `kinds` names only the entry types, or the expense categories, that the day has. A refused parcel has no `amount`, so it stands outside both sections; what the courier was paid for it is an expense.

### Activity entries

Each entry includes a stable string `id` (normally `<type>:<source id>`), `type`, ISO 8601 `occurred_at`, `reference` and `store_id`. Amounts are two-decimal USD strings. Each item in `lines` has `name` and `quantity`. The warehouse has no entries. Only the admin’s all-locations view includes management requests, whose `store_id` is null.

Sales, returns and refused parcels include `image_urls` on each line. Transfers and stock intake carry it on the movement itself. This array lists the product’s current gallery URLs, primary first, then by sort order and image ID. It is empty when the product is gone or has no photos. A saved product name can therefore appear beside newer photos. For linked intake, the gallery belongs to the product that received the stock.

| Type | Source and time | Additional fields |
| --- | --- | --- |
| `pos_sale` | Invoice at confirmation | `amount`, `actor`, `lines` with `unit_price` and `line_total`, and the rest of the till’s receipt: `subtotal`, nullable `coupon_code`, `coupon_discount` |
| `online_sale` | Online order at placement, falling back to creation. Excludes carts, cancellations and refusals. | Post-coupon `amount` (zero if missing), `order_id`, `lines` |
| `online_return` | Confirmed visit at the receiving store with at least one accepted unit | `order_number`, `order_id`, actual `amount`, `actor`, accepted `lines` |
| `pos_return` | Refund movement or unpaid receipt as described below | `amount`, `actor`, `invoice_number`, accepted `lines`. An unverified local invoice gives null and an empty list. |
| `refused_parcel` | Refusal at receipt, referenced by order number | `order_id`, `actor`, `lines` grouped by item and `condition` (intact, damaged, missing), `courier_paid` (null for a legacy unknown), `courier_paid_max`. No `amount` or contribution to sales or returns. |
| `expense` | Operating expense at payment | `description`, `category`, current corrected `amount`, `actor`, nullable `order_number` for linked courier payments |
| `custom`, `restoration`, `wholesale` | Special request at creation | Current `status`, nullable `description` and `lines`. A `restoration` request has the customer's note as its `description` and no `lines`, and the page counts it with the custom orders |

A `pos_return` entry uses `pos_return:<movement id>` on the payout day. A confirmed receipt with accepted units and no payout movement uses `pos_return_receipt:<return id>` on the confirmation day with amount `"0.00"`. It adds no treasury movement.

### Stock movements

The stock history remains available in `movements`. Each row includes `id`, `type`, `occurred_at`, `direction`, `quantity_delta`, `product_id`, `product_name`, `store_id`, `store_name`, `actor` and `reference`. Only these types also supply daily log table rows.

- `transfer_out` and `transfer_in` share a transfer reference. Each positive receipt contributes a separate pair at the actual receipt time, scoped to the visible sides. `counterparty` gives the other location’s `name` and `system_key` when available. `product_name` now uses the saved transfer name even after a catalog rename.
- `stock_intake` represents positive approved or linked additions at review, without a counterparty. `actor` now prefers the saved `reviewer_name`, falling back to the reviewer’s account name.

## Financial Reports and Daily Treasury

These endpoints require an authenticated administrator, assigned physical store manager, or assigned online manager. The manager scope comes from the authenticated account; a manager cannot select another `store_id`. Admin report requests may include `store_id` to filter to one site.

### GET financial report

`GET /admin/reports/financial`, `GET /store-manager/reports/financial`, and `GET /online-manager/reports/financial` accept `from` and `to` together in `YYYY-MM-DD` form. Omit both for the current business day. The site timezone determines both midnights, from the start of `from` up to but excluding the day after `to` ([ADR 0040](../decisions/0040-business-day.md)). The response gives the resolved `period.from`, `period.to`, `period.today` and `period.timezone`. Sale and refund rows include their `business_date`.

Online sales use each saved post-coupon order total at `COALESCE(placed_at, created_at)`. Cart, cancelled and refused orders are excluded; the original sale remains on its sale date even after a return. Physical store sales use the confirmed POS total and time. Refunds use the negative `customer_return_refund` treasury movement at its actual posting time and the site that paid it. Sales, refunds, and channel net amounts are returned separately; a branch report exposes its own POS sales and the refunds it paid without exposing the full online-sales total.

Settlement sends, counted receipts, in-transit amounts, and under-review amounts are returned as receivable detail, separate from sales and refunds. Receivable totals and each settlement's status are current balances through `settlement_balances_as_of`, derived from confirmed `CustomerReturnVisit.actual_paid` less counted settlement receipts. The selected date range chooses settlement rows by their send or event date; each row's receipt and status figures include all events through that current cutoff. The `expenses` result includes site-paid expenses and vendor payments posted in the selected period.

Money values are decimal strings with two fractional digits. The response includes `period`, `sales_by_channel`, detailed `sales` and `returns`, `settlements`, `receivables`, `settlement_balances_as_of`, and `expenses`. Expenses and vendor payments belong to the assigned or selected store. An unfiltered admin report includes physical and online stores. Only admin reports include `top_products`, ranked by units sold in that same sales period and store scope.

### GET daily treasury

Omit `date` for the current business day. The response includes the resolved `date` and site `timezone`. Cash counts include their own `business_date` for links to the correct statement.

`GET /admin/treasury?date=YYYY-MM-DD[&store_id=...]`, `GET /store-manager/treasury?date=YYYY-MM-DD`, and `GET /online-manager/treasury?date=YYYY-MM-DD` return `opening_balance`, `incoming_amount`, `outgoing_amount`, `calculated_balance`, posted movement details, and cash counts for the site and date. An administrator without `store_id` receives a `sites` array with one statement per active site.

Every posted movement carries `reference` and a nullable `detail`. An expense and a vendor payment use the numbers of the expenses page, `M-000001` and `F-000001`, and `detail` holds the expense's description or the vendor's name.

The opening balance sums signed movements before the local day's start. A current-day statement includes movements through its `as_of` timestamp; a past-day statement includes the full local day. A statement is calculated from treasury movements and does not write a movement. Store-manager and online-manager statements also include `management_movements` for same-day management withdrawals, funding, variance adjustments, and reversals at that site; these rows remain separate from sales, expenses, and the generic site movement list. Each row carries `movement_id` (the site movement, for a reversal request) and `reversed_by` (the reversal reference, or `null`); a reversal row also carries `reverses_reference`, and its `note` is the reversal reason only (clients render the reversed reference in their own language).

### GET management treasury and POST management operations

`GET /admin/treasury/management` is limited to Admin users. It returns the management balance, active physical stores and the online COD store (never the warehouse), the combined management ledger, and spending totals by category (`salaries`, `owner_draw`, `general_admin`, `other`). The ledger comes in pages, the latest movement first: `page` and `per_page` (`10`, `25` by default, or `50`) choose the rows of `movements`, and `movements_page` holds `page`, `per_page` and `total`.

`management.today` summarizes the current business day for the Admin home card: `business_date`, `opening_balance` (the balance carried in from earlier days), `incoming_amount` (cash received today, including store withdrawals and direct deposits) and `outgoing_amount` (spending and store funding paid out today, as a positive amount). A reversal counts on the side its movement falls.

Spending is recorded with `POST /admin/treasury/spending`:

```json
{
  "amount": "25.00",
  "category": "general_admin",
  "expected_balance": "600.00",
  "idempotency_key": "<uuid>",
  "note": "Office supplies"
}
```

The note is optional for each category and required for `other`. `POST /admin/treasury/deposits` accepts `amount`, `expected_balance`, `idempotency_key`, and a required `note`. Both operations create one management treasury movement and an immutable operation record.

`POST /admin/treasury/funding` accepts `store_id`, `amount`, `management_expected_balance`, `store_expected_balance`, `idempotency_key`, and an optional `note`. It transfers cash atomically from the management account to an active physical store or the online COD account, creates a manager notification in the transaction, and records paired signed movements against one funding record. The warehouse and inactive/noncash stores are rejected.

For all three POST operations, the first request returns `201`; an identical retry returns `200` with `data.replayed: true` and creates no extra movement or notification. A changed request under the same key or stale expected balance returns `409`; invalid categories, missing required notes, nonpositive amounts, or management overspending return `422`. Funding includes both submitted balances in its request fingerprint. These operations affect only their treasury movements; they do not create sales, store expenses, vendor payments, receivables, or wallet entries.

In the management response, each site includes `latest_count` (with `adjustment_reference` and an `adjustment` object when an unreversed adjustment closed it: `id`, `reference`, `movement_id` (the site movement to pass to the reversal endpoint, on any later day), signed `variance_amount`, `reason` and `posted_at`; both are `null` otherwise) and `cash_count_status` (`state` is `none`, `matched`, `mismatch`, or `stale`; `counted_balance` is the counted cash less any unreversed withdrawal recorded against that count; `current_diff` compares it with the current balance; `variance_at_count`, `change_since_count` and `has_alert` are explained under [the dashboards](#get-admindashboard)). Each management ledger row includes `movement_id` (the management movement) and `reversed_by`; reversal rows have `source_type=treasury_movement_reversal` and no `movement_id`.

### POST treasury variance adjustment and reversal

`POST /admin/treasury/variance-adjustments` closes the variance of the site's latest cash count:

```json
{
  "count_id": 42,
  "expected_balance": "225.00",
  "reason": "Unrecorded cash sale",
  "idempotency_key": "<uuid>"
}
```

It posts one site movement (`treasury_variance_adjustment`, reference `VA-…`) equal to the count's variance (counted cash less the calculated balance saved with the count). Only the latest count can be adjusted (`409`), and a count has at most one adjustment that is not reversed (`409`). After that adjustment is reversed, the same count can be adjusted again with a new reason and key while it is still the latest. A matching count, or an adjustment that would make the balance negative, returns `422`. A withdrawal may then cite the adjusted count with `cash_count_id` and `expected_balance` equal to the adjustment's `site_balance_after`.

`POST /admin/treasury/reversals` reverses one withdrawal, store funding, management spending, management deposit, or variance adjustment:

```json
{
  "movement_id": 310,
  "store_expected_balance": "70.00",
  "management_expected_balance": "120.00",
  "reason": "Cash returned to the drawer",
  "idempotency_key": "<uuid>"
}
```

`movement_id` may be either leg of the operation. Each expected balance is required when the operation moved that account. The API posts the opposite of every original movement (`treasury_movement_reversal` on the site, `management_treasury_movement_reversal` on the management treasury) under one `TR-…` reference and keeps the original rows. An operation can be reversed once (`409`); reversals themselves, sales, and other movement types return `422`, as does a reversal that would make either balance negative.

For both endpoints, the first request returns `201`; when a site treasury is affected, its manager is notified with the reference, signed amount, balance after, and reason. An identical retry returns `200` with `data.replayed: true`. A stale expected balance or a key reused for a different request returns `409`.

### POST daily treasury cash count

`POST /store-manager/treasury/counts` and `POST /online-manager/treasury/counts` record an optional actual cash count for the actor's assigned site. The manager supplies the actual amount and the balance shown in the statement:

```json
{
  "actual_amount": "138.75",
  "expected_balance": "140.00"
}
```

The API locks the site, recalculates its current balance, and rejects a stale `expected_balance` with `409` so the manager can refresh and compare again. A saved count stores the actual amount, calculated amount, variance, server time, actor, and site in the count history. It never creates a treasury movement. A nonzero variance creates an administrator financial notification linking directly to `/admin/financial-reports?tab=treasury&countId={id}`. A matching count is saved without an administrator notification. Repeating a count is allowed and retains each recorded count for audit.

### GET actual cash-count history and detail

`GET /admin/treasury/counts` accepts optional local-date `from`, `to`, and `store_id` filters. `GET /admin/treasury/counts/{count}` returns one site's saved count with its calculated balance snapshot, actual amount, variance, time, and actor. Administrators use the detail route for the count-notification link.

## Admin Warehouse Allowance APIs

These endpoints require the staff cookie session for a user with actor type `admin`.

### GET `/admin/warehouse-allowances`

List products with physical warehouse balances or an existing online allowance. The list is empty until warehouse balances are recorded.

- `offered_quantity`: what the warehouse offers online now, `min(available_quantity, remaining_quantity)`. This is the number the Admin screens show and edit.
- `warehouse_quantity`: physical balance. `available_quantity`: physical balance minus stock reserved for transfers.
- `granted_quantity`, `consumed_quantity`, `remaining_quantity`: stored totals (everything ever granted, the part sold online, and the difference).

### PUT `/admin/warehouse-allowances/{product}`

Set how many units of one product the warehouse offers online now. `quantity` runs from 0 to the product's available warehouse stock.

Body:

```json
{
  "quantity": 2
}
```

The server stores `granted_quantity = consumed_quantity + quantity`, so units already sold stay recorded and a cancellation can return them to the offer. Success `200` returns `data.allowance` with `warehouse_quantity`, `available_quantity`, `granted_quantity`, `remaining_quantity`, and `offered_quantity`. A `quantity` above available stock returns `422` and changes nothing.

The stored grant is not reduced when warehouse stock drops: `offered_quantity` falls with the stock and can rise again, up to the last saved decision, when stock returns.

### PUT `/admin/warehouse-allowances`

The same for several products (admin only).

Body (1 to 500 rows, each product once):

```json
{
  "grants": [
    { "product_id": 4, "quantity": 3 },
    { "product_id": 1, "quantity": 9 }
  ]
}
```

Rows are saved independently, each in its own transaction with the single-product rules, so a rejected row does not undo the others. Success `200` returns `data.results` in request order. **Check `saved` on every result; `200` does not mean every grant was saved.**

```json
{
  "results": [
    { "product_id": 4, "saved": true, "warehouse_quantity": 6, "available_quantity": 6, "granted_quantity": 3, "remaining_quantity": 3, "offered_quantity": 3 },
    { "product_id": 1, "saved": false, "warehouse_quantity": 2, "available_quantity": 2, "error_code": "stock", "error": "The grant cannot exceed warehouse stock." }
  ]
}
```

`error_code` is `stock` (over available warehouse stock), `missing` (no such product), or `failed` (the row could not be written; retry). Only `stock` carries the quantity fields. A malformed body (empty list, repeated product, negative or non-integer quantity) returns `422` and saves nothing.
