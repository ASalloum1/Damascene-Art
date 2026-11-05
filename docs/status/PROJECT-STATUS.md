# Project status inventory

- **Date:** 2026-11-05
- **Code checked:** `sandbox` at `1a1e232`. This is a **refresh after PRs [#6](https://github.com/ASalloum1/Damascene-Art/pull/6) to [#14](https://github.com/ASalloum1/Damascene-Art/pull/14)**, with the rows that PRs [#18](https://github.com/ASalloum1/Damascene-Art/pull/18) to [#26](https://github.com/ASalloum1/Damascene-Art/pull/26) changed updated again at `sandbox` `44a2947`, and the rows that PRs [PR #27](https://github.com/ASalloum1/Damascene-Art/pull/27) to [PR #32](https://github.com/ASalloum1/Damascene-Art/pull/32) changed updated at `sandbox` `fcf610e`. It is not a full re-inventory: the rows those PRs changed were re-read against the merged code and the PR descriptions; everything else still reflects the original inventory. That inventory ran most runtime checks at `dffed65` and rechecked lint, build, the cart and order history at `b603bc1` (after the lint fixes of [PR #3](https://github.com/ASalloum1/Damascene-Art/pull/3)). The AI services were smoke-tested again on 2026-11-05 at `dccb146`, with `GEMINI_API_KEY` and `LLM_API_KEY` set (see [AI services](#ai-services)). Last application-code commits before this month: backend 2026-05-05, frontends 2026-05-12, AI services 2026-05-08.
- **Where it was checked:** a Linux cloud container (PHP 8.4.27, Node 22.23.4, Python 3.12) with an outbound proxy that blocks some hosts. No application code was changed for this report. The refresh read code only; it did not rerun the tests, lint, build or Playwright script (CI ran them on each PR).

## Summary

The Laravel backend is the most complete part: it exposes 95 routes for customers, admins and store managers (92 outside `APP_ENV=local`, where the database inspector is not registered), its tests pass (110 after [PR #13](https://github.com/ASalloum1/Damascene-Art/pull/13)), and the customer catalog, cart, addresses, wishlist, contact and special-order flows work against it. The frontends are catching up. On the customer site, product listing, product details, cart (fixed in [PR #12](https://github.com/ASalloum1/Damascene-Art/pull/12)), My orders, order details and tracking (fixed in [PR #14](https://github.com/ASalloum1/Damascene-Art/pull/14)), addresses, wishlist, login and register are wired; checkout places a real order (cash on delivery) since [PR #29](https://github.com/ASalloum1/Damascene-Art/pull/29), Home, Shop, Category and Search read live data since [PR #32](https://github.com/ASalloum1/Damascene-Art/pull/32), the account page, My reviews and the custom order upload are wired since [PR #18](https://github.com/ASalloum1/Damascene-Art/pull/18) and [PR #25](https://github.com/ASalloum1/Damascene-Art/pull/25),. The admin panel now has a login screen and role guard, and its Dashboard and Products pages run on live data ([PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11)); the store-manager dashboard authenticates through `GET /api/store-manager/profile` and reads Dashboard, Products and Orders live ([PR #10](https://github.com/ASalloum1/Damascene-Art/pull/10)). Since then the admin Users and Stores pages ([PR #22](https://github.com/ASalloum1/Damascene-Art/pull/22)) the store-manager product actions and order cancel ([PR #20](https://github.com/ASalloum1/Damascene-Art/pull/20)) and the admin Orders and Reviews pages ([PR #28](https://github.com/ASalloum1/Damascene-Art/pull/28)) went live; every other panel page is still mock. The frontends call `/api/chat`, `/api/visual-search` and `/api/scene/*` on Laravel; the chat proxy ([PR #21](https://github.com/ASalloum1/Damascene-Art/pull/21)) and the customer scene routes ([PR #31](https://github.com/ASalloum1/Damascene-Art/pull/31)) exist, visual search and the marketing scene routes do not. Scene generation produces images through Laravel on a billed key ([PR #31](https://github.com/ASalloum1/Damascene-Art/pull/31)); the chatbot and visual search could not start here because their model weights are on a blocked host, so visual search has still never run end to end. The security hole found first (public "database inspector" routes) is closed ([PR #6](https://github.com/ASalloum1/Damascene-Art/pull/6), [PR #7](https://github.com/ASalloum1/Damascene-Art/pull/7)). End-to-end tests now exist for the customer site ([PR #8](https://github.com/ASalloum1/Damascene-Art/pull/8)) and the admin panel ([PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11)). The tag `archive/frontend-panels-backend-api` remains the reference for wiring the remaining panel pages.

## How this was checked

- **Backend:** `composer install`, then `php artisan test` and `vendor/bin/phpunit`. A demo database was seeded into a scratch SQLite file (not in the repo) and served with `php artisan serve` on port 8000.
- **Frontend:** `npm ci`, `npm run lint` and `npm run build` in each app. All three apps were then run behind the dev gateway (`npm run dev` in `frontend/`) against the seeded backend, and a Playwright script logged in with the seeded accounts, opened the screens and recorded every request to the API with its status code.
- **AI services:** each service was installed into its own virtual environment outside the repo and started with `python -m uvicorn app.main:app` from its folder.
- **Status words used below:** **done** (works against the real backend), **partial** (some of it works, some is missing or fake), **mock** (uses hard-coded or mock data, no backend call), **missing** (not built), **broken** (built and wired but fails), **untested** (exists but could not be run or has no test).

## Critical findings

| # | Finding | Evidence |
| --- | --- | --- |
| 1 | **Fixed in [PR #6](https://github.com/ASalloum1/Damascene-Art/pull/6) and [PR #7](https://github.com/ASalloum1/Damascene-Art/pull/7).** The three routes now sit inside the `auth:sanctum` + `actor:admin` group and are registered only when `APP_ENV=local` (`backend/routes/Admin.php:8-15`); password and token columns are hidden and `users`, `admins` and the token tables are on the insert blocklist (`DatabaseTableService.php:16-25`, `:159-168`); `tests/Feature/admins/DatabaseInspectorEnvironmentTest.php` covers the environment rule. Original finding: **Unauthenticated database access.** `GET /api/admin/tables` returns every table with all rows, `POST /api/admin/tables` creates tables, and `POST /api/admin/insert` inserts rows. No login is needed, and the tests assert that (`test_public_admin_tables_route_does_not_require_authentication`). The `users` and `admins` tables are not on the insert blocklist. | `backend/routes/Admin.php:8-10` (outside the `auth:sanctum` group); `backend/app/Services/admins/DatabaseTableService.php:16-25` (blocklist); `backend/tests/Feature/admins/ShowDatabaseTablesTest.php`. Run against the scratch database: unauthenticated `GET` returned 28 tables, including `users.password` (bcrypt hashes) and `personal_access_tokens`; unauthenticated `POST /api/admin/tables` returned 201; `POST /api/admin/insert` into the new table returned 201. |
| 2 | **Fixed in [PR #12](https://github.com/ASalloum1/Damascene-Art/pull/12).** `Button` now renders `forwardRef`/`memo` icon objects as components (`src/components/Button.jsx:33-45`), the navbar badge comes from `GET /api/customers/cart-summary` (`App.jsx:93-101`), and `tests/cart.e2e.ts` covers add to cart and open the cart. Original finding: **Cart page crashes when the cart has items.** React throws "Objects are not valid as a React child". `CartPage` passes the `ArrowRight` icon to `OrderSummary`, which passes it to `Button`; `Button` only renders icons whose `typeof` is `function`, but lucide-react icons are `forwardRef` objects, so the object is rendered as a child. The crash takes down the whole customer app, so checkout cannot be reached from the cart. | `frontend/customer-guest/src/pages/CartPage.jsx:422`, `src/components/OrderSummary.jsx:150`, `src/components/Button.jsx:34-37`. Playwright: `PAGEERROR Objects are not valid as a React child (found: object with keys {$$typeof, render})` on the cart page after adding a product. |
| 3 | **Fixed in [PR #29](https://github.com/ASalloum1/Damascene-Art/pull/29).** Checkout builds its summary from `GET /api/customers/cart-summary`, submits `POST /api/customers/checkout` with `payment_method: cash_on_delivery`, and shows the order on the confirmation page; the Stripe step stays in code behind `PAYMENTS_ENABLED = false` (`CheckoutPage.jsx:17-21`); `tests/checkout.e2e.ts` covers the whole purchase. Original finding: **Checkout cannot place an order.** The page never calls `POST /api/customers/checkout` (which exists and is tested). It calls `POST /api/customers/payments/create-intent`, which does not exist (404), and its order summary is two hard-coded mock products. | `frontend/customer-guest/src/pages/CheckoutPage.jsx:97-100`, `:243-244`. curl: `POST /api/customers/payments/create-intent` → 404. |
| 4 | **Admin and store-manager panels are mostly mock.** *Now live:* the admin panel has its own login screen and a role guard that mounts the panel only after `GET /api/admin/profile` confirms an admin; Dashboard (`dashboard`, `analytics`) and Products (list, create, edit, delete, hide, with `stores` and `categories` for the form) use the real API ([PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11)). The store-manager dashboard loads the manager from `GET /api/store-manager/profile` with no mock fallback (no token or wrong role sends the user to the customer login), and Dashboard, Products and Orders read live data ([PR #10](https://github.com/ASalloum1/Damascene-Art/pull/10)). Since then the admin Users and Stores pages run on live data ([PR #22](https://github.com/ASalloum1/Damascene-Art/pull/22)), the store-manager product actions (create, edit, delete, hide/show) and order cancel call the real routes ([PR #20](https://github.com/ASalloum1/Damascene-Art/pull/20)), and the admin Orders (list, details, status) and Reviews (publish, hide) pages run on live data ([PR #28](https://github.com/ASalloum1/Damascene-Art/pull/28)). *Still mock:* the other 6 admin pages (Finance, Analytics, Coupons among them) and 6 store-manager pages, the sidebar and bell badge counts in both panels, and both Marketing scene pages. Logout in both panels only forgets the token locally. | Admin: `frontend/Admin-panel/src/App.jsx:55-63` (guard), `src/api/adminApi.js`, `src/context/AdminContext.jsx`; the remaining mock pages under `src/pages/admin/` still import `data/mockData.js`; `src/components/layout/AdminLayout.jsx:57` hard-codes badge counts. Store manager: `src/context/AuthContext.jsx`, `src/utils/storeApi.js:64-69` (4 routes), `src/context/StoreManagerContext.jsx`; `App.jsx:40-45` badge counts from `data/mockData.js`. |
| 5 | **AI features are only partly connected.** The chatbot proxy now exists: `POST /api/chat` and `GET /api/chat/health` forward to the chatbot service ([PR #21](https://github.com/ASalloum1/Damascene-Art/pull/21)); a real question from the drawer through Laravel to the running service is not verified yet. The customer scene routes exist since [PR #31](https://github.com/ASalloum1/Damascene-Art/pull/31): `GET /api/scene/themes`, `POST /api/scene/customer-edit` and `POST /api/scene/customer-edit/{id}/used-in-order`. Still missing: `/api/visual-search`, `/api/visual-search/click`, `/api/scene/marketing` and `/api/scene/marketing/{id}/save`. | `frontend/customer-guest/src/config/api.config.js:19-27`; `backend/routes/Api.php:15-16`, `app/Services/shared/ChatbotService.php`, `tests/Feature/Chatbot/ChatbotProxyTest.php`; `backend/routes/Api.php:24-35`, `app/Http/Controllers/SceneController.php`, `app/Services/shared/SceneGenerationService.php`, `tests/Feature/Scene/SceneProxyTest.php`. Playwright (original inventory): `POST /api/visual-search` → 404. No visual-search code under `backend/app`. |
| 6 | **Fixed in [PR #14](https://github.com/ASalloum1/Damascene-Art/pull/14).** My orders reads `data.orders` (`MyOrdersPage.jsx:214-215`), opens an order details view on `GET /api/customers/orders/{cart}`, and `tests/orders.e2e.ts` covers the list. Original finding: **Order history is always empty.** My orders reads `data.data` as a list, but `GET /api/customers/orders` returns `data.orders`, so the page shows "you have not placed any order yet" for a customer who has orders. | `frontend/customer-guest/src/pages/MyOrdersPage.jsx:72`. Playwright at `b603bc1`: `GET /api/customers/orders` → 200, no `ORD-` number on the page, empty-state text shown. |

## Backend (Laravel)

### Test run

| Check | Result |
| --- | --- |
| `vendor/bin/phpunit` | **OK: 99 tests, 725 assertions**, 1.8 s |
| `php artisan test` | All 99 tests pass, but each prints a warning `file_get_contents(backend/.env): Failed to open stream` because no `.env` was created in the repo for this run. CI copies `.env.example` first, so this does not affect CI. |
| `php artisan migrate --seed` | Works on SQLite: 25 migrations, demo admin, two store managers, three customers, catalog, coupons. |

### Route inventory

95 routes: 2 shared routes in `routes/Api.php` (login, customer register), 30 customer routes, 41 admin routes, 22 store-manager routes. `routes/web.php` only serves the Laravel welcome page.

- **Tested** means at least one feature test sends a request to that method and path. 40 of 95 routes were tested this way at the original inventory; 55 had no test (the refresh did not recount). Several tested routes are only checked for their status code (`tests/Feature/Api/ApiAccessMatrixTest.php`).
- **Used by a screen today** reflects the current frontend code on `sandbox`. At the original inventory only 18 routes were used, all by the customer site (CG); after PRs #10 to #14 it is 35: 22 shared and customer routes (`categories` is used by the admin panel), 9 admin and 4 store-manager routes. The archived tag uses most of the others (see [the archive section](#archived-tag-archivefrontend-panels-backend-api)).
- Auth **none** means the route is outside the `auth:sanctum` group.
- The "Used by a screen today" column was updated for the routes that PRs #10, #11, #12 and #14 wired; the counts in [Backend routes no screen uses](#backend-routes-no-screen-uses) were updated to match.

| Method | Path | Controller | Auth | Tested by (tests/Feature/…) | Used by a screen today |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/login` | `Auth/LoginController@store` | **none** | Auth/ActorLoginTest, Auth/AdminLoginTest, System/WholeSystemFlowTest | CG Login |
| POST | `/api/customers/register` | `Auth/CustomerRegisterController@store` | **none** | Auth/CustomerRegisterTest, System/WholeSystemFlowTest | CG Register |
| GET | `/api/admin/tables` | `admins/DatabaseTableController@index` | admin, `APP_ENV=local` only | admins/ShowDatabaseTablesTest, admins/DatabaseInspectorEnvironmentTest | — |
| POST | `/api/admin/tables` | `admins/DatabaseTableController@store` | admin, `APP_ENV=local` only | admins/CreateDatabaseTableTest, admins/DatabaseInspectorEnvironmentTest | — |
| POST | `/api/admin/insert` | `admins/DatabaseTableController@insert` | admin, `APP_ENV=local` only | admins/InsertDatabaseRowTest, admins/DatabaseInspectorEnvironmentTest | — |
| POST | `/api/admin/store-managers` | `admins/StoreManagerController@store` | admin | admins/CreateStoreManagerTest | — |
| GET | `/api/admin/dashboard` | `admins/PortalController@dashboard` | admin | Api/ApiAccessMatrixTest, admins/AdminPortalTest | Admin Dashboard |
| GET | `/api/admin/analytics` | `admins/PortalController@analytics` | admin | **none** | Admin Dashboard |
| GET | `/api/admin/financials` | `admins/PortalController@financials` | admin | **none** | — |
| GET | `/api/admin/users` | `admins/PortalController@users` | admin | **none** | — |
| POST | `/api/admin/users` | `admins/PortalController@storeUser` | admin | admins/AdminPortalTest | — |
| GET | `/api/admin/users/{user}` | `admins/PortalController@showUser` | admin | **none** | — |
| PUT | `/api/admin/users/{user}` | `admins/PortalController@updateUser` | admin | **none** | — |
| POST | `/api/admin/users/{user}/status` | `admins/PortalController@updateUserStatus` | admin | **none** | — |
| POST | `/api/admin/users/{user}/reset-password` | `admins/PortalController@resetUserPassword` | admin | **none** | — |
| GET | `/api/admin/stores` | `admins/PortalController@stores` | admin | **none** | Admin Products (store picker) |
| POST | `/api/admin/stores` | `admins/PortalController@storeStore` | admin | **none** | — |
| GET | `/api/admin/stores/{store}` | `admins/PortalController@showStore` | admin | **none** | — |
| PUT | `/api/admin/stores/{store}` | `admins/PortalController@updateStore` | admin | **none** | — |
| POST | `/api/admin/stores/{store}/status` | `admins/PortalController@updateStoreStatus` | admin | **none** | — |
| GET | `/api/admin/products` | `admins/PortalController@products` | admin | **none** | Admin Products |
| POST | `/api/admin/products` | `admins/PortalController@storeProduct` | admin | **none** | Admin Products |
| GET | `/api/admin/products/{product}` | `admins/PortalController@showProduct` | admin | **none** | — |
| PUT | `/api/admin/products/{product}` | `admins/PortalController@updateProduct` | admin | **none** | Admin Products |
| DELETE | `/api/admin/products/{product}` | `admins/PortalController@destroyProduct` | admin | **none** | Admin Products |
| POST | `/api/admin/products/{product}/status` | `admins/PortalController@updateProductStatus` | admin | **none** | Admin Products |
| GET | `/api/admin/orders` | `admins/PortalController@orders` | admin | System/WholeSystemFlowTest | Admin Orders |
| GET | `/api/admin/orders/{order}` | `admins/PortalController@showOrder` | admin | **none** | Admin Orders (details) |
| POST | `/api/admin/orders/{order}/status` | `admins/PortalController@updateOrderStatus` | admin | **none** | Admin Orders |
| GET | `/api/admin/coupons` | `admins/PortalController@coupons` | admin | **none** | — |
| POST | `/api/admin/coupons` | `admins/PortalController@storeCoupon` | admin | **none** | — |
| PUT | `/api/admin/coupons/{audience}/{coupon}` | `admins/PortalController@updateCoupon` | admin | **none** | — |
| DELETE | `/api/admin/coupons/{audience}/{coupon}` | `admins/PortalController@destroyCoupon` | admin | **none** | — |
| GET | `/api/admin/messages` | `admins/PortalController@messages` | admin | System/WholeSystemFlowTest | — |
| POST | `/api/admin/messages/{kind}/{message}/status` | `admins/PortalController@updateMessageStatus` | admin | **none** | — |
| GET | `/api/admin/reviews` | `admins/PortalController@reviews` | admin | **none** | Admin Reviews |
| POST | `/api/admin/reviews/{source}/{review}/status` | `admins/PortalController@updateReviewStatus` | admin | **none** | Admin Reviews |
| GET | `/api/admin/notifications` | `admins/PortalController@notifications` | admin | System/WholeSystemFlowTest | — |
| POST | `/api/admin/notifications/{notification}/read` | `admins/PortalController@markNotificationRead` | admin | **none** | — |
| POST | `/api/admin/notifications/read-all` | `admins/PortalController@markAllNotificationsRead` | admin | **none** | — |
| GET | `/api/admin/profile` | `admins/PortalController@profile` | admin | **none** | Admin login guard |
| PUT | `/api/admin/profile` | `admins/PortalController@updateProfile` | admin | **none** | — |
| PUT | `/api/admin/profile/password` | `admins/PortalController@updatePassword` | admin | **none** | — |
| GET | `/api/customers/categories` | `customers/CategoryController@index` | **none** | Api/ApiAccessMatrixTest, System/WholeSystemFlowTest, customers/CategoryIndexTest | CG Home, Shop, Category; Admin Products (category picker) |
| GET | `/api/customers/products` | `customers/ProductController@index` | **none** | Api/ApiAccessMatrixTest, System/WholeSystemFlowTest, customers/ProductIndexTest | Scene editor picker |
| POST | `/api/customers/products/details` | `customers/ProductController@show` | **none** | System/WholeSystemFlowTest, customers/ProductShowTest | CG Product, Scene editor |
| POST | `/api/customers/products/by-category` | `customers/ProductController@indexByCategory` | **none** | customers/CategoryProductsTest, customers/ProductByCategoryTest | — |
| GET | `/api/customers/search` | `customers/PortalController@search` | **none** | Api/ApiAccessMatrixTest | CG Home, Shop, Search |
| GET | `/api/customers/categories/{category}/products` | `customers/PortalController@categoryProducts` | **none** | **none** | CG Category |
| GET | `/api/customers/account` | `customers/PortalController@account` | customer | Api/ApiAccessMatrixTest, customers/CustomerPortalTest | — |
| GET | `/api/customers/profile` | `customers/PortalController@showProfile` | customer | Api/ApiAccessMatrixTest | — |
| PUT | `/api/customers/profile` | `customers/PortalController@updateProfile` | customer | **none** | — |
| PUT | `/api/customers/profile/password` | `customers/PortalController@updatePassword` | customer | **none** | — |
| GET | `/api/customers/cart-summary` | `customers/PortalController@cartSummary` | customer | System/WholeSystemFlowTest | CG navbar cart badge, Checkout summary |
| GET | `/api/customers/orders` | `customers/PortalController@orders` | customer | **none** | CG My orders, Account count, Tracking (latest order) |
| GET | `/api/customers/orders/latest` | `customers/CartController@indexLatestOrders` | customer | System/WholeSystemFlowTest, customers/LatestOrdersTest | — |
| GET | `/api/customers/orders/{cart}` | `customers/PortalController@showOrder` | customer | **none** | CG My orders (details) |
| GET | `/api/customers/orders/{cart}/tracking` | `customers/PortalController@trackOrder` | customer | customers/CustomerPortalTest | CG Tracking |
| POST | `/api/customers/checkout` | `customers/PortalController@checkout` | customer | System/WholeSystemFlowTest, customers/CustomerPortalTest | CG Checkout |
| GET | `/api/customers/carts/in-progres` | `customers/CartController@showInProgress` | customer | customers/ShowInProgressCartTest | CG Cart |
| GET | `/api/customers/carts/rate-feedbacks` | `customers/CartController@indexRateFeedbacks` | customer | customers/CartRateFeedbackIndexTest | — |
| POST | `/api/customers/carts/apply-coupon` | `customers/CartController@applyCoupon` | customer | customers/ApplyCouponToCartTest | CG Cart |
| GET | `/api/customers/addresses` | `customers/AddressController@index` | customer | customers/ShowAddressesTest | CG Addresses, Checkout, Account |
| POST | `/api/customers/addresses` | `customers/AddressController@store` | customer | customers/StoreAddressTest | CG Addresses, Checkout |
| POST | `/api/customers/addresses/delete` | `customers/AddressController@destroy` | customer | customers/DeleteAddressTest | CG Addresses |
| GET | `/api/customers/wish-lists` | `customers/WishListController@index` | customer | customers/ShowWishListTest | CG Wishlist, Account |
| POST | `/api/customers/product-carts` | `customers/ProductCartController@store` | customer | System/WholeSystemFlowTest, customers/StoreProductCartTest | CG Product |
| POST | `/api/customers/product-carts/delete` | `customers/ProductCartController@destroy` | customer | customers/DeleteProductCartTest | CG Cart |
| POST | `/api/customers/product-carts/plus-one` | `customers/ProductCartController@increment` | customer | customers/ApplyCouponToCartTest, customers/IncrementProductCartTest | CG Cart |
| POST | `/api/customers/product-carts/minus-one` | `customers/ProductCartController@decrement` | customer | customers/DecrementProductCartTest | CG Cart |
| POST | `/api/customers/wish-lists` | `customers/WishListController@store` | customer | customers/StoreWishListTest | CG Product |
| POST | `/api/customers/contact-us` | `customers/ContactUsController@store` | customer | System/WholeSystemFlowTest, customers/StoreContactUsTest | CG Contact |
| POST | `/api/customers/special-orders` | `customers/SpecialOrderController@store` | customer | System/WholeSystemFlowTest, customers/StoreSpecialOrderTest | CG Custom order |
| GET | `/api/store-manager/dashboard` | `StoreManagers/PortalController@dashboard` | store-manager | Api/ApiAccessMatrixTest, storeManagers/StoreManagerPortalTest | Store Dashboard |
| GET | `/api/store-manager/inventory` | `StoreManagers/PortalController@inventory` | store-manager | **none** | — |
| GET | `/api/store-manager/reports` | `StoreManagers/PortalController@reports` | store-manager | **none** | — |
| GET | `/api/store-manager/products` | `StoreManagers/PortalController@products` | store-manager | **none** | Store Products |
| POST | `/api/store-manager/products` | `StoreManagers/PortalController@storeProduct` | store-manager | **none** | — |
| GET | `/api/store-manager/products/{product}` | `StoreManagers/PortalController@showProduct` | store-manager | **none** | — |
| PUT | `/api/store-manager/products/{product}` | `StoreManagers/PortalController@updateProduct` | store-manager | **none** | — |
| DELETE | `/api/store-manager/products/{product}` | `StoreManagers/PortalController@destroyProduct` | store-manager | **none** | — |
| POST | `/api/store-manager/products/{product}/status` | `StoreManagers/PortalController@updateProductStatus` | store-manager | **none** | — |
| GET | `/api/store-manager/orders` | `StoreManagers/PortalController@orders` | store-manager | System/WholeSystemFlowTest, storeManagers/StoreManagerPortalTest | Store Orders |
| GET | `/api/store-manager/orders/{order}` | `StoreManagers/PortalController@showOrder` | store-manager | **none** | — |
| POST | `/api/store-manager/orders/{order}/status` | `StoreManagers/PortalController@updateOrderStatus` | store-manager | **none** | — |
| GET | `/api/store-manager/reviews` | `StoreManagers/PortalController@reviews` | store-manager | **none** | — |
| POST | `/api/store-manager/reviews/{source}/{review}/status` | `StoreManagers/PortalController@updateReviewStatus` | store-manager | **none** | — |
| GET | `/api/store-manager/messages` | `StoreManagers/PortalController@messages` | store-manager | System/WholeSystemFlowTest | — |
| POST | `/api/store-manager/messages/{kind}/{message}/status` | `StoreManagers/PortalController@updateMessageStatus` | store-manager | **none** | — |
| GET | `/api/store-manager/notifications` | `StoreManagers/PortalController@notifications` | store-manager | System/WholeSystemFlowTest | — |
| POST | `/api/store-manager/notifications/{notification}/read` | `StoreManagers/PortalController@markNotificationRead` | store-manager | **none** | — |
| POST | `/api/store-manager/notifications/read-all` | `StoreManagers/PortalController@markAllNotificationsRead` | store-manager | **none** | — |
| GET | `/api/store-manager/profile` | `StoreManagers/PortalController@profile` | store-manager | **none** | Store auth (`AuthContext`) |
| PUT | `/api/store-manager/profile` | `StoreManagers/PortalController@updateProfile` | store-manager | **none** | — |
| PUT | `/api/store-manager/profile/password` | `StoreManagers/PortalController@updatePassword` | store-manager | **none** | — |

### Backend gaps

| Feature | Status | Evidence |
| --- | --- | --- |
| Admin category CRUD (FR-012) | missing | No category routes in `backend/routes/Admin.php`. Customers can only list categories. |
| Product image upload (FR-013) | missing | `products.image` is a plain string; no upload route; no `product_images` table (`backend/database/migrations/`). Only special orders accept an uploaded photo (`app/Services/customers/SpecialOrderService.php`). |
| Product reviews written by customers | missing | No route to create a product review (`/api/customers/products/{id}/reviews` is called by the frontend and returns 404). `carts/rate-feedbacks` lists order feedback only. |
| Wishlist removal | missing | Only `GET` and `POST /api/customers/wish-lists`. |
| Logout / token revocation | missing | No logout route. Login deletes all earlier tokens of the user (`app/Services/Auth/ActorLoginService.php:46`), so each login ends other sessions. |
| Login rate limiting (NFR-S01) | missing | No `throttle` middleware or `RateLimiter` anywhere in `app/`, `routes/`, `bootstrap/`. |
| Payments (FR-008) | missing | No Stripe or other gateway code; `payment_method` is a stored string. |
| Email notifications (FR-015) | missing | No mailables or `Mail::` calls; `MAIL_MAILER=log`. In-app notifications exist (`app/Services/shared/NotificationService.php`). |
| Recommendations (FR-021, FR-023) | missing | No recommendation code in `app/`. |
| AI proxies (chat, visual search, scene) | partial | Chat proxy done ([PR #21](https://github.com/ASalloum1/Damascene-Art/pull/21)): `ChatbotService`, `ChatbotController`, `CHATBOT_URL` and `CHATBOT_API_KEY` in `config/services.php` (`INTEGRATION.md` still says `CHATBOT_SERVICE_URL`). Scene proxy, customer half, done ([PR #31](https://github.com/ASalloum1/Damascene-Art/pull/31)): `SceneController`, `SceneGenerationService`, `SCENE_SERVICE_URL` and `SCENE_SERVICE_API_KEY`, `customer_scene_edits` table; the marketing routes are missing. No routes, services or config for visual search. |
| API versioning (FR-030) | missing | Routes are under `/api/`, not `/api/v1/`. Several reads and deletes use `POST` (`products/details`, `addresses/delete`, `product-carts/delete`). |
| Stack traces in error responses | partial | `.env.example` has `APP_DEBUG=true`, so 404s return the exception class and file paths. Fine locally; must be `false` in production (NFR-S05). |
| Sanctum token expiry | partial | `config/sanctum.php` sets `'expiration' => null` (tokens never expire). |

## Frontend: customer site (`frontend/customer-guest`)

Navigation is in-app state (no URL routing), so every screen lives at `/`. 25 screens plus the chatbot drawer.

| Screen | Status | Evidence |
| --- | --- | --- |
| Home | done | Categories with product counts from `GET /api/customers/categories` and `GET search`, and the 4 top-rated products as featured pieces (`src/api/catalogApi.js`, [PR #32](https://github.com/ASalloum1/Damascene-Art/pull/32)); a category opens the Category page with its id. Testimonials are still static (`src/data/index.js`). Covered by `tests/catalog.e2e.ts`. |
| Shop | done | Products from `GET /api/customers/search` (store and category filters on the server); price range, minimum rating, in stock only, sort and pagination (9 per page) run in the browser on the loaded list ([PR #32](https://github.com/ASalloum1/Damascene-Art/pull/32)). Covered by `tests/catalog.e2e.ts`. Move the browser-side filters to the server when the catalog grows. Product images fail (seeded file names do not exist, see [Other findings](#other-findings)). |
| Product detail | partial | `POST /api/customers/products/details` → 200; add to cart (`POST product-carts` → 201) and add to wishlist work. "Related products" are mock (`ProductPage.jsx:576`). Submitting a review calls `POST /api/customers/products/{id}/reviews` → 404. |
| Category | done | `GET /api/customers/categories/{category}/products` ([PR #32](https://github.com/ASalloum1/Damascene-Art/pull/32)); opened without an id it shows a category picker. The product breadcrumb in `ProductPage.jsx` still opens it without an id. Covered by `tests/catalog.e2e.ts`. |
| Search | done | `GET /api/customers/search?q=` ([PR #32](https://github.com/ASalloum1/Damascene-Art/pull/32)), with an Arabic empty state. Covered by `tests/catalog.e2e.ts`. |
| Cart | done | Wired to `carts/in-progres`, `plus-one`, `minus-one`, `product-carts/delete`, `carts/apply-coupon`; renders with items since [PR #12](https://github.com/ASalloum1/Damascene-Art/pull/12) fixed the `Button` icon crash. The navbar badge comes from `GET /api/customers/cart-summary` and is 0 when logged out (`App.jsx:85-101`, `:169`). Covered by `tests/cart.e2e.ts`. |
| Checkout | done | Summary from `cart-summary`, form pre-filled from `GET profile`, addresses wired, `POST /api/customers/checkout` with `cash_on_delivery`; 422 errors shown under the fields ([PR #29](https://github.com/ASalloum1/Damascene-Art/pull/29)). The Stripe step stays in code behind `PAYMENTS_ENABLED = false`, and Stripe.js is not loaded. Checkout writes the name, phone and address back onto the user. Covered by `tests/checkout.e2e.ts`. |
| Order confirmation | done | Shows the order returned by checkout: `ORD-` number, items, shipping, discount, total, payment method and address ([PR #29](https://github.com/ASalloum1/Damascene-Art/pull/29)). The payment label reads "دفع عند التسليم" (from `ApiPresenter`) while checkout says "الدفع عند الاستلام". Opened without an order it points to My orders. |
| Login | done | `POST /api/login` → 200; token and user stored; admins are sent to `/admin/` and store managers to `/store/` (`LoginPage.jsx:19-42`). Playwright confirmed with all three seeded roles. |
| Register | done | `POST /api/customers/register`, then sends the user to login (`RegisterPage.jsx`). Covered by `tests/Feature/Auth/CustomerRegisterTest.php`; not clicked through in the browser. |
| Account | done | Wired in [PR #18](https://github.com/ASalloum1/Damascene-Art/pull/18): the profile form loads from `GET /api/customers/profile` and saves with `PUT profile`, a password form uses `PUT profile/password`, recent orders come from `orders/latest`, and the reviews count from `carts/rate-feedbacks`. Validation errors come back as 422 with field errors since [PR #23](https://github.com/ASalloum1/Damascene-Art/pull/23). Covered by `tests/account.e2e.ts`. Known gaps: phone and address cannot be cleared, and `orders/latest` shows `#<id>` and the raw status. `GET account` is still unused. |
| Addresses | done | `GET` → 200, add and delete wired (`AddressesPage.jsx:34-123`). Delete has no confirmation step. |
| My orders | done | `GET /api/customers/orders` → list from `data.orders` (`MyOrdersPage.jsx:201-215`); "View details" opens the order on `GET /api/customers/orders/{cart}` (`:68`). Fixed in [PR #14](https://github.com/ASalloum1/Damascene-Art/pull/14); covered by `tests/orders.e2e.ts`. |
| My reviews | partial | Read-only list from `GET /api/customers/carts/rate-feedbacks`, filtered on the client to the customer's own orders from `GET orders` (`src/utils/customerApi.js`, [PR #18](https://github.com/ASalloum1/Damascene-Art/pull/18)). The route returns every customer's ratings and names to any signed-in customer. No edit or delete route exists. |
| Wishlist | partial | `GET /api/customers/wish-lists` → 200 and seeded items render. Removing an item only changes local state; there is no delete route (`WishlistPage.jsx:67`). |
| Order tracking | done | `GET /api/customers/orders/{cart}/tracking`; opened without an order id it falls back to the latest order from `GET orders` (`TrackingPage.jsx:43-50`). Now requires login (in `AUTH_REQUIRED_PAGES`). Wired in [PR #14](https://github.com/ASalloum1/Damascene-Art/pull/14). The unused mock `trackingSteps` is still in `src/data/index.js`. |
| Custom order | done | `POST /api/customers/special-orders` as `multipart/form-data` (backend maps `budget` to `pudget`). Since [PR #25](https://github.com/ASalloum1/Damascene-Art/pull/25) the reference image is validated (jpg, png, webp, max 2 MB) and stored on the public disk under `special-orders/`, and `variants` is optional. Covered by `tests/custom-order.e2e.ts`. Known gaps: the page sends `variants \|\| dimensions`, so dimensions are dropped when both are filled, and staff need `php artisan storage:link` (or a URL accessor) to see the image. |
| Contact | partial | `POST /api/customers/contact-us` works for a logged-in customer (curl → 201), but the page is open to guests (not in `AUTH_REQUIRED_PAGES`, `App.jsx:61-71`) and the route requires login, so a guest's message would be rejected with 401. |
| About, FAQ, Privacy, Return policy, 404 | done | Static content; no data needed. |
| Visual search | broken | Calls `POST /api/visual-search` → 404 (`src/api/visualSearchApi.js:52`). A mock client exists behind `VITE_VISUAL_SEARCH_USE_MOCK=true`. |
| Scene editor | partial | Product picker uses `GET /api/customers/products` (falls back to mock products on failure). Generation calls `POST /api/scene/customer-edit` and `/{id}/used-in-order`, which exist since [PR #31](https://github.com/ASalloum1/Damascene-Art/pull/31) (frontend unchanged); tried through Laravel with the real service, not clicked through in the browser. 401/403 come back with the English `Unauthenticated.` message. |
| Chatbot drawer (all pages) | untested | Calls `POST /api/chat` (`src/api/chatbotApi.js:44`), which exists since [PR #21](https://github.com/ASalloum1/Damascene-Art/pull/21) and forwards to the chatbot service. Not yet tried from the drawer against a running service. A mock client exists behind `VITE_CHATBOT_USE_MOCK=true`. |

## Frontend: admin panel (`frontend/Admin-panel`)

Since [PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11) the panel has its own login screen (`pages/LoginPage.jsx`, `POST /api/login`) and a role guard: `AdminContext` checks the stored token with `GET /api/admin/profile` and mounts the panel only for a confirmed admin, showing a session screen while it checks or when the backend is unreachable (`App.jsx:55-63`). Logout only clears the token locally (no backend logout route). The API helper is `src/api/adminApi.js`; `.env.example` now sets `VITE_API_BASE_URL=http://127.0.0.1:8000`. Covered by `tests/admin.e2e.ts` (login, dashboard, product CRUD) and `tests/users-stores.e2e.ts` ([PR #22](https://github.com/ASalloum1/Damascene-Art/pull/22)), run in the `E2E (Admin-panel)` CI job since [PR #19](https://github.com/ASalloum1/Damascene-Art/pull/19) (a required check since the owner changed the ruleset after [PR #32](https://github.com/ASalloum1/Damascene-Art/pull/32)). Sidebar badge counts are hard-coded (`components/layout/AdminLayout.jsx:57`; the Reviews button reads "إدارة التقييمات 2"). `tests/orders-reviews.e2e.ts` added in [PR #28](https://github.com/ASalloum1/Damascene-Art/pull/28). 13 screens.

| Screen | Status | Evidence |
| --- | --- | --- |
| Dashboard | done | `GET /api/admin/dashboard` and `GET /api/admin/analytics` (`pages/admin/Dashboard.jsx:96-153`). Wired in [PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11). |
| Users | done | List, create, edit, status (row and bulk) and reset password on `/api/admin/users*`; the store picker uses `GET stores`. Wired in [PR #22](https://github.com/ASalloum1/Damascene-Art/pull/22). No delete route, so the bulk delete button was removed. |
| Stores | done | List, create, edit and status on `/api/admin/stores*`; the manager picker uses `GET users?role=store-manager` and the new `store_manager_id` field. Wired in [PR #22](https://github.com/ASalloum1/Damascene-Art/pull/22). |
| Products | done | List, create, edit, delete and hide on `/api/admin/products*`; the form loads stores (`GET /api/admin/stores`) and categories (`GET /api/customers/categories`) (`ProductsManagement.jsx:155-311`). Wired in [PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11). The image manager is no longer mounted on this page; images cannot be uploaded (no product image routes, FR-013). |
| Orders | done | List, details and status change on `/api/admin/orders*` ([PR #28](https://github.com/ASalloum1/Damascene-Art/pull/28)); moving an order to or from cancelled or returned moves stock on the server. The status rule accepts any string (unknown values become `new`). |
| Finance | mock | `FinancialManagement.jsx:24`. Backend `GET /api/admin/financials` exists. |
| Analytics | mock | `Analytics.jsx:26`. Backend `GET /api/admin/analytics` exists. |
| Messages | mock | `Messages.jsx:10`. |
| Notifications | mock | `Notifications.jsx:16`. |
| Reviews | done | List from `GET /api/admin/reviews`; publish and hide on `reviews/{source}/{review}/status` ([PR #28](https://github.com/ASalloum1/Damascene-Art/pull/28)). Reply and delete were removed (no backend routes); `src/api/reviewsApi.js` is now unused. The status rule accepts any string (unknown values become `pending`). |
| Coupons | mock | Local state plus `mockUsers` (`CouponsManagement.jsx:12`). |
| Profile | mock | Local state only (`AdminProfile.jsx`). |
| Marketing scene | broken | `GET /api/scene/themes` exists since [PR #31](https://github.com/ASalloum1/Damascene-Art/pull/31) (open to any signed-in actor); `POST /api/scene/marketing` and `/{id}/save` do not exist; product picker is mock (`MarketingScenePage.jsx:27-28`). |

## Frontend: store-manager dashboard (`frontend/store-manager-dashboard`)

No login screen of its own: it uses the token written by the customer-site login. Since [PR #10](https://github.com/ASalloum1/Damascene-Art/pull/10) `AuthContext` loads the manager from `GET /api/store-manager/profile` instead of the missing `/me`, with no mock fallback: no token, a non-manager user or a 401/403 sends the browser to the customer login (`context/AuthContext.jsx:45-75`). Data comes through `src/utils/storeApi.js` and `context/StoreManagerContext.jsx`; `.env.example` sets `VITE_API_BASE_URL=http://127.0.0.1:8000`. Sidebar badge counts still come from `data/mockData.js` (`App.jsx:40-45`). E2E suite since [PR #20](https://github.com/ASalloum1/Damascene-Art/pull/20): `tests/products.e2e.ts` (1 test), `npm run test:e2e`; it also needs `npm ci` in `frontend/customer-guest`, because the manager signs in on the customer login page. Runs in the `E2E (store-manager-dashboard)` CI job since [PR #30](https://github.com/ASalloum1/Damascene-Art/pull/30) (required, like the other two e2e jobs). 10 screens.

| Screen | Status | Evidence |
| --- | --- | --- |
| Dashboard | done | `GET /api/store-manager/dashboard` (summary, recent orders, top products, last-7-days sales). Wired in [PR #10](https://github.com/ASalloum1/Damascene-Art/pull/10); the flat weekly chart was fixed in the backend by [PR #13](https://github.com/ASalloum1/Damascene-Art/pull/13). |
| Products | partial | List reads `GET /api/store-manager/products` ([PR #10](https://github.com/ASalloum1/Damascene-Art/pull/10)). Create, edit, delete and hide/show call the real routes and reload the list, with field errors under the form ([PR #20](https://github.com/ASalloum1/Damascene-Art/pull/20)); invalid input returns 422 since [PR #26](https://github.com/ASalloum1/Damascene-Art/pull/26). The image manager still calls the admin image routes that do not exist. |
| Inventory | mock | Hard-coded arrays (`InventoryPage.jsx:8-30`); "request restock" button does nothing. |
| Orders | partial | List and order view read `GET /api/store-manager/orders` ([PR #10](https://github.com/ASalloum1/Damascene-Art/pull/10)). Cancel calls `POST orders/{order}/status` with `cancelled` ([PR #20](https://github.com/ASalloum1/Damascene-Art/pull/20)). Other status changes are not wired, and the status rule accepts any string (unknown values become `new`). |
| Reports | mock | Mock by default (`api/reportsApi.js`: live only when `VITE_REPORTS_USE_MOCK=false`). In live mode it calls 8 sub-routes such as `/api/store-manager/reports/kpis`, all 404 in Playwright; the backend has one `GET /api/store-manager/reports`. |
| Reviews | mock | List is hard-coded (`ReviewsPage.jsx:14-50`); "reply" calls `POST /api/store-manager/reviews/{id}/reply`, which does not exist. |
| Messages | mock | `MessagesPage.jsx:10`. |
| Notifications | mock | `NotificationsPage.jsx:16`; sidebar badge counts also come from mock data (`App.jsx:41-45`). |
| Profile | mock | "Save" and "change password" show a success toast without any request (`ProfilePage.jsx:138`, `:150`); avatar upload calls `POST /api/store-manager/profile/avatar`, which does not exist. |
| Marketing scene | broken | Same `/api/scene/*` calls as the admin panel; product picker is mock. |

## Frontend calls that hit no backend route

`/api/customers/my-reviews` ([PR #18](https://github.com/ASalloum1/Damascene-Art/pull/18) moved to `carts/rate-feedbacks`) and `/api/chat`, `/api/chat/health` ([PR #21](https://github.com/ASalloum1/Damascene-Art/pull/21) added them), `POST /api/customers/payments/create-intent` ([PR #29](https://github.com/ASalloum1/Damascene-Art/pull/29) removed the call), `GET /api/scene/themes` and the customer scene routes ([PR #31](https://github.com/ASalloum1/Damascene-Art/pull/31) added them), and `POST /api/admin/reviews/{id}/reply` ([PR #28](https://github.com/ASalloum1/Damascene-Art/pull/28) removed the call) are no longer on this list.

| Call | Made by | Result |
| --- | --- | --- |
| `POST /api/customers/products/{id}/reviews` | CG Product detail | 404 |
| `POST /api/contact` | `api.config.js` `ENDPOINTS.contactUs` (defined, not called; the page uses `/api/customers/contact-us`) | 404 |
| `POST /api/visual-search`, `POST /api/visual-search/click` | CG Visual search | 404 |
| `POST /api/scene/marketing`, `POST /api/scene/marketing/{id}/save` | Admin and store Marketing scene | 404 |
| `/api/admin/products/{id}/images` (upload, patch, delete, `reorder`, `set-cover`) | Store Products (image manager). The admin Products page rewritten in [PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11) no longer mounts the image manager. | 404 |
| `GET /api/store-manager/reports/{kpis,sales-trend,sales-by-category,geographic,customer-acquisition,products,customers,orders}` | Store Reports (live mode) | 404 |
| `POST /api/store-manager/reviews/{id}/reply` | Store Reviews | 404 |
| `POST /api/store-manager/profile/avatar` | Store Profile | 404 |

## Backend routes no screen uses

34 of the 95 routes in the inventory above (77 at the original inventory), recounted at `sandbox` `fcf610e` from the API helpers in each app. The chat routes ([PR #21](https://github.com/ASalloum1/Damascene-Art/pull/21)) and the scene routes ([PR #31](https://github.com/ASalloum1/Damascene-Art/pull/31)) are not in the table above; the customer site calls both. Grouped:

- **Customer (2 of 30):** `POST products/by-category`, `GET account`.
- **Admin (19 of 41):** the database inspector (`tables`, `insert`, local only), `store-managers`, `financials`, `GET users/{user}`, `GET stores/{store}`, `GET products/{product}`, every coupons, messages and notifications route, `PUT profile` and `PUT profile/password`. Used today: `dashboard`, `analytics`, the users and stores writes and lists ([PR #22](https://github.com/ASalloum1/Damascene-Art/pull/22)), the products list and writes, `orders`, `orders/{order}` and its status, `reviews` and its status ([PR #28](https://github.com/ASalloum1/Damascene-Art/pull/28)), and `GET profile`.
- **Store manager (13 of 22):** inventory, reports, `GET products/{product}`, `GET orders/{order}`, reviews, messages, notifications, `PUT profile` and `profile/password`. Used today: `dashboard`, the products list and writes ([PR #20](https://github.com/ASalloum1/Damascene-Art/pull/20)), `GET orders`, `orders/{order}/status` (cancel) and `GET profile`.

## AI services

`serve_all.py` (the one-port gateway) cannot start on Linux: it exits if `.venv/Scripts/python.exe` is missing (`ai-services/serve_all.py:36-39`, `:56-59`), and `ai-services/requirements.txt` is empty although the gateway needs `fastapi`, `httpx` and `uvicorn`. Each service was therefore started on its own.

Smoke test rerun on 2026-11-05 at `sandbox` `dccb146`: each service in its own Python 3.12 venv outside the repo, started with `python3.12 -m uvicorn app.main:app` from its folder on ports 18003, 18002 and 18001. `GEMINI_API_KEY` and `LLM_API_KEY` were set; no `LLM_BASE_URL` override. Proxy probes that day: `huggingface.co` 200 and `cas-server.xethub.hf.co` reachable, but `us.aws.cdn.hf.co`, `transfer.xethub.hf.co`, `cdn-lfs.hf.co`, `cdn-lfs-us-1.hf.co` and `skywork-proxy.onrender.com` were refused (CONNECT 403). Model weights therefore still cannot be downloaded here.

### Chatbot (`ai-services/damascene-chatbot`)

| Item | Status | Evidence |
| --- | --- | --- |
| What it does | n/a | RAG chatbot: embeds 2,035 Q&A pairs from `damascene_knowledge_base.json` with `intfloat/multilingual-e5-large` into ChromaDB, retrieves the top 5, and asks an OpenAI-compatible LLM (default since [PR #24](https://github.com/ASalloum1/Damascene-Art/pull/24): Gemini at `https://generativelanguage.googleapis.com/v1beta/openai/`, model `gemini-3.5-flash`) for a bilingual answer. Endpoints: `POST /chat`, `GET /health`, `POST /ingest`, `POST /search`. Optional `X-API-Key`. |
| How the frontend calls it | untested | `POST {VITE_API_BASE_URL}/api/chat` with `{message, session_id, conversation_history}` and `GET /api/chat/health` (`frontend/customer-guest/src/api/chatbotApi.js`). Laravel proxies both to `{CHATBOT_URL}/chat` and `/health` since [PR #21](https://github.com/ASalloum1/Damascene-Art/pull/21) (public, throttled, 503 when the service is down; 11 feature tests with a faked service). The full path from the drawer through Laravel to a running service has not been tried. |
| What it needs | n/a | Python 3.12; about 5.7 GB of packages (sentence-transformers pulls PyTorch with CUDA wheels from PyPI); the embedding model weights from Hugging Face (about 2.2 GB); `LLM_API_KEY`; a one-off ingest (`POST /ingest` or `scripts/ingest.py`) to build `chroma_db/`. |
| Start and one request | done | Since [PR #24](https://github.com/ASalloum1/Damascene-Art/pull/24), in the cloud: `GET /health` → `{"status":"ok","kb_size":0,"model":"gemini-3.5-flash"}`; `POST /ingest` → 2,035 documents (about 16 minutes on CPU); `POST /chat` with an Arabic shipping question → 200 with an Arabic answer. The Hugging Face CDN was reachable that day. Earlier result: 2026-11-05: stopped before install, as instructed. The config still defaults to `LLM_BASE_URL=https://skywork-proxy.onrender.com/v1` and `LLM_MODEL=gemini-3.1-pro` (`app/config.py:9`, `:11`, same in `.env.example`), and no override is set. `curl https://skywork-proxy.onrender.com/v1/models` → `CONNECT tunnel failed, response 403` (proxy refusal). `LLM_API_KEY` is now set but cannot be tried. The embedding weights (`intfloat/multilingual-e5-large`, loaded at import in `app/embeddings.py:152`) come from the same Hugging Face CDN that visual search could not reach, so startup would very likely fail there first. No ingest, `/health` or `/chat` request was sent. |
| Tests | missing | No tests in the service. |

### Visual search (`ai-services/visual-search`)

| Item | Status | Evidence |
| --- | --- | --- |
| What it does | n/a | Encodes images with `facebook/dinov2-large` (1024-d) and searches a FAISS cosine index. Endpoints: `POST /api/v1/index/add` (`item_id` + image), `GET /api/v1/index/stats`, `DELETE /api/v1/index/{item_id}`, `POST /api/v1/search` (image, `k`). Returns item ids and scores only, not products. |
| How the frontend calls it | broken | `POST {VITE_API_BASE_URL}/api/visual-search` (multipart `file`, `page`, `per_page`) expecting a product list envelope with `query_id` and `service_available`, plus `POST /api/visual-search/click` for analytics (`frontend/customer-guest/src/api/visualSearchApi.js`, `src/hooks/useVisualSearch.js`). Laravel has no such route and nothing maps item ids to products. |
| Data it depends on | missing | The index is empty (`data/faiss_index/` holds only `.gitkeep`) and nothing indexes product images. The service expects `item_id` to be a `product_images` id (`app/api/routes.py`), but there is no `product_images` table. |
| What it needs | n/a | Python 3.12; PyTorch 2.5.1 (the README points at `download.pytorch.org`, which the proxy refuses; the PyPI build was used here, 5.2 GB); the DINOv2-large weights (about 1.2 GB) from Hugging Face; a GPU is optional (`device: auto`). |
| Start and one request | untested | 2026-11-05: install succeeded (PyPI torch, venv 5.5 GB). Startup failed while downloading the DINOv2-large weights: `ConnectionError: Network error: Request middleware error: error sending request for url (https://us.aws.cdn.hf.co/xorbs/default/...)`, then `ERROR: Application startup failed. Exiting.` Call path: `app/main.py:38` (lifespan) → `app/core/dinov2_encoder.py:54` (`AutoModel.from_pretrained`). Only config files (132 KB) reached the cache. The proxy refuses `us.aws.cdn.hf.co` (CONNECT 403). This is a network block, not a code bug. No `/api/v1/index/add` or `/api/v1/search` request could be sent. |
| Index layer without the model | done | `python -m scripts.test_faiss` (run on a copy outside the repo): all 5 FAISS tests pass (create, add 100 vectors, self-search score 1.0, save and reload, remove). |
| Tests | missing | `tests/` holds only `__init__.py`. `scripts/test_encoder.py` and `scripts/test_service.py` download sample images from the internet and need the weights. |

### Scene generation (`ai-services/scene-generation`)

| Item | Status | Evidence |
| --- | --- | --- |
| What it does | n/a | Image editing with Google Gemini (default model `gemini-3.1-flash-lite-image` since [PR #31](https://github.com/ASalloum1/Damascene-Art/pull/31), about 0.034 USD per 1K image, 1K output only; was `gemini-2.5-flash-image`): `POST /customer-edit` (image + free prompt) for customers and `POST /marketing` (image + one of 7 themes) for staff; `GET /themes`, `GET /health`. All but `/health` require `X-API-Key` (shared secret with Laravel). |
| How the frontend calls it | partial | Customer scene editor: `/api/scene/customer-edit` and `/{id}/used-in-order`, proxied by Laravel since [PR #31](https://github.com/ASalloum1/Damascene-Art/pull/31) (customers only; 5 edits per minute and 30 per day per customer; images stored on the public disk, one row each in `customer_scene_edits`; needs `SCENE_SERVICE_URL`, `SCENE_SERVICE_API_KEY` and `php artisan storage:link`). `GET /api/scene/themes` is proxied for any signed-in actor. Admin and store marketing scene: `/api/scene/marketing` and `/{id}/save` are still missing in Laravel. The contract doc these files cite, `docs/scene-generation-integration.md`, is not in the repo or its history. |
| What it needs | n/a | Python 3.12, small dependencies (about 60 MB); `GEMINI_API_KEY`; `SCENE_SERVICE_API_KEY`. |
| Start and one request | done | [PR #31](https://github.com/ASalloum1/Damascene-Art/pull/31), in the cloud on a billed key: service `POST /customer-edit` → 200, JPEG 1024×1024 in 4.0 s; through Laravel `POST /api/scene/customer-edit` as `customer1` → 200 `{id, image_url}` in 3.5 s; `used-in-order` → 200; with the service stopped both routes → 503 with an Arabic message. The lite model returns JPEG labelled `image/png`; Laravel stores files by their real type. Earlier result: 2026-11-05 with the real `GEMINI_API_KEY` and a test `SCENE_SERVICE_API_KEY`: startup OK. `GET /health` → 200 `{"status":"ok","model":"gemini-2.5-flash-image"}`; `GET /themes` → 401 without `X-API-Key`, 200 with it (7 themes). `POST /customer-edit` with a 256×256 PNG and an English prompt → 502 in 0.5 s, JSON body, **no image**. Google accepted the key but answered `429 RESOURCE_EXHAUSTED`: free-tier quota `limit: 0` for `gemini-2.5-flash-preview-image` (requests per minute, per day and input tokens). The key's project needs billing (or a paid tier) for this model; not a code bug. The 502 is raised at `app/main.py:80` and still echoes the full upstream error, including quota ids, to the caller. |
| Tests | partial | No tests in the service; Laravel side covered by `tests/Feature/Scene/SceneProxyTest.php` (14 tests, faked service). |

## Requirements coverage

Priorities from `docs/requirements/functional-requirements.md` (P1 = MVP).

| Requirement | Priority | Backend | Frontend | Overall |
| --- | --- | --- | --- | --- |
| FR-001 Product browsing | P1 | done | Home and Shop wired ([PR #32](https://github.com/ASalloum1/Damascene-Art/pull/32)); e2e test | done |
| FR-002 Product detail | P1 | done | wired; related products mock; review submit 404 | partial |
| FR-003 Category filter | P1 | done (3 routes) | Category page and Shop filters wired ([PR #32](https://github.com/ASalloum1/Damascene-Art/pull/32)); price, rating, stock and sort run in the browser | done |
| FR-004 Cart | P1 | done, tested | wired; checkout summary from `cart-summary` ([PR #29](https://github.com/ASalloum1/Damascene-Art/pull/29)); crash fixed and navbar badge live ([PR #12](https://github.com/ASalloum1/Damascene-Art/pull/12)); e2e test | done |
| FR-005 Registration | P1 | done, tested | wired | done |
| FR-006 Login / logout | P1 | login done; no logout route; no rate limit | wired; logout only clears local storage | partial |
| FR-007 Checkout | P1 | done, tested | places a real order, cash on delivery only ([PR #29](https://github.com/ASalloum1/Damascene-Art/pull/29)); e2e test | done |
| FR-008 Payment | P2 | missing | Stripe UI started, no backend | missing |
| FR-009 Search | P2 | done | Search page wired ([PR #32](https://github.com/ASalloum1/Damascene-Art/pull/32)); e2e test | done |
| FR-018 Order history | P3 | done | My orders, order details and tracking wired ([PR #14](https://github.com/ASalloum1/Damascene-Art/pull/14)); e2e test | done |
| FR-010 Admin login | P1 | done (role in login response, actor middleware) | admin login screen and role guard on `GET /api/admin/profile` ([PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11)); e2e test; logout only clears the token locally | done |
| FR-011 Product CRUD (admin) | P1 | done; backend feature tests still missing | admin Products: list, create, edit, delete, hide ([PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11)), covered by the admin e2e suite; store-manager Products list only, actions local ([PR #10](https://github.com/ASalloum1/Damascene-Art/pull/10)) | partial |
| FR-012 Category management | P1 | missing | missing | missing |
| FR-013 Image upload | P1 | missing | image manager targets missing routes | missing |
| FR-014 Order management | P2 | done, mostly untested | store-manager Orders list live ([PR #10](https://github.com/ASalloum1/Damascene-Art/pull/10)), status changes not wired; admin Orders list, details and status live ([PR #28](https://github.com/ASalloum1/Damascene-Art/pull/28)) | partial |
| FR-016 Analytics dashboard | P3 | done, untested | admin Dashboard on `dashboard` + `analytics` ([PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11)), store-manager Dashboard live ([PR #10](https://github.com/ASalloum1/Damascene-Art/pull/10), chart fixed in [PR #13](https://github.com/ASalloum1/Damascene-Art/pull/13)); admin Analytics page and store Reports mock | partial |
| FR-017 Inventory | P3 | store inventory route, untested | mock | mock |
| FR-020 AI chatbot | P1 | proxy done ([PR #21](https://github.com/ASalloum1/Damascene-Art/pull/21)); service on Gemini works ([PR #24](https://github.com/ASalloum1/Damascene-Art/pull/24)) | drawer built; not tried through Laravel yet | untested |
| FR-021 Rule-based recommendations | P1 | missing | related products mock | missing |
| FR-022 Visual search | P2 | no bridge, no image table, no indexing | page built, calls 404 | untested |
| FR-023 ML recommendations | P2 | missing | missing | missing |
| FR-030 RESTful API | P1 | JSON API with consistent `{message, data}`; no `/v1`; reads and deletes via POST | n/a | partial |
| FR-031 Error handling and logging | P1 | try/catch with sanitized messages in controllers; debug traces on in `.env.example` | generic error toasts | partial |
| FR-032 Validation | P1 | Form Requests on write routes | client checks on forms | done |
| FR-015 Email notifications | P2 | missing (in-app notifications only) | n/a | missing |

MVP non-functional requirements that this check touched:

| NFR | Status | Evidence |
| --- | --- | --- |
| NFR-S01 Auth and RBAC, login rate limit | partial | Sanctum and `EnsureUserHasActor` work and are tested, and the database routes now sit behind them and exist only locally ([PR #6](https://github.com/ASalloum1/Damascene-Art/pull/6), [PR #7](https://github.com/ASalloum1/Damascene-Art/pull/7)). There is still no login rate limit. |
| NFR-S02 / NFR-D03 Secrets and `.env` | done | `.env` files are git-ignored; `.env.example` files exist for the backend, all three frontends, the chatbot and scene generation (none for visual search). |
| NFR-S03 Validation and safe uploads | partial | Validation is in place; there is no product image upload to secure yet. |
| NFR-S05 No stack traces | partial | Off only if `APP_DEBUG=false` is set in production. |
| NFR-U01 / U02 Brand UI, responsive | not checked | Visual and responsive review was out of scope. |
| NFR-M02 Documentation | partial | `docs/api.md` documents every route; `docs/architecture/system-architecture.md`, `docs/architecture/api-contracts.md`, `docs/academic/project-report.md` and `docs/academic/presentation-notes.md` are empty files. |
| NFR-M03 Version control and PRs | partial | Branching model and CI exist; the PR template (`.github/PULL_REQUEST_TEMPLATE.md`) is an empty file. |

## Archived tag `archive/frontend-panels-backend-api`

The tag points at commit `bd465d6` ("Integrate frontend panels with backend APIs", yazan maksoud, 2026-05-05). It branched from `17eda77` (2026-05-04) and changes 59 files (+5,031 / −3,001). The tag message says it was superseded by `6662b21` ("integration frontend with backend", 2026-05-07), but `6662b21` re-did only part of the customer wiring, and in the admin panel and store-manager dashboard it touched only the image and review API helpers, `_client.js`, `AuthContext.jsx`, `ProfilePage.jsx`, `ReviewsPage.jsx` and the Vite configs (68 lines in all). **The tag contains wiring that the current code is missing:**

| Area | What the tag has | Current code |
| --- | --- | --- |
| Admin panel | `src/utils/adminApi.js` (fetch helper, role guard `requireRole`, label maps), `src/context/AdminContext.jsx` (bootstrap, profile, badge counts), `src/config/api.config.js`; 12 pages rewritten to call 27 distinct admin paths: dashboard, analytics, financials, users (list, create, show, update, status, reset password), stores, products (CRUD, status), orders (list, show, status), coupons, messages and status, reviews and status, notifications (list, read, read all), profile and password. | All mock. |
| Store-manager dashboard | `src/utils/storeApi.js`, `src/context/StoreManagerContext.jsx`, `src/config/api.config.js`; 9 pages call 18 distinct store-manager paths: dashboard, inventory, reports, products (CRUD, status), orders (list, show, status), reviews and status, messages and status, notifications, profile and password. | All mock; calls `/me`, which does not exist. |
| Customer site | `src/utils/auth.js` (login and role redirect), `src/utils/customerApi.js` (product mapping, image URLs); Home → `categories`; Category → `categories/{id}/products`; Search → `search`; Tracking → `orders/{id}/tracking`; Checkout → `POST checkout`; Account → `account`, `profile`, `profile/password`; cart badge → `cart-summary`. | These pages are mock or call missing routes. |
| Docs | `frontend/FRONTEND_BACKEND_FULL_SCENARIO.md` (294 lines) | Not present (a later `docs/frontend-backend-full-scenario.md` was added by `6662b21` and removed by `c92575a`). |

The tag cannot be merged as it is: after it, the same pages were rewritten by the polish and enhancement waves (E1 to E5), the scene-generation feature (`c92575a`, 2026-05-08), the design-token refactor (`8035aca`, 2026-05-12) and the lint fixes of PR #3. Port it page by page instead, using the tag as the reference for which endpoint each page calls and how the responses are mapped. Its endpoint paths match the routes that exist on `sandbox` today. The tag's code was read, not built or run.

## Other findings

- **Lint and build pass in all three apps at `b603bc1`** (warnings only: customer-guest 5, store-manager-dashboard 1, Admin-panel 2). At `dffed65` lint failed in customer-guest (18 errors) and store-manager-dashboard (5 errors); [PR #3](https://github.com/ASalloum1/Damascene-Art/pull/3) fixed them. Admin and store-manager each ship a JavaScript chunk over 500 kB (react-pdf is about 1.4 MB).
- **The dev gateway crashed during the original run** with an unhandled `ECONNRESET`: only the upstream socket of a WebSocket upgrade had an error handler in `frontend/dev-gateway.mjs`, so a reset on the browser side killed the process. [PR #2](https://github.com/ASalloum1/Damascene-Art/pull/2) (merged) fixed this crash. The customer dev server also stopped during that run and had to be restarted by hand.
- **Seeded product images do not exist.** `database/seeders/CatalogSeeder.php` stores names such as `mosaic-mirror.jpg`; `storage/app/public/` is empty, so every product image request fails.
- **`frontend/*.md` reports are stale.** `BACKEND_INTEGRATION.md` and `BACKEND_FOLLOWUPS.md` were written before the backend existed and ask for endpoints that differ from what was built (for example eight `/reports/*` routes instead of one `/reports`). Treat them as history, not as the contract; `docs/api.md` matches the code.
- **E2E tests exist since [PR #8](https://github.com/ASalloum1/Damascene-Art/pull/8).** TesterArmy e2e runs model-free tests against a seeded stack that each app's e2e config starts itself (`npm run test:e2e`; `decisions/0002-e2e-testing.md`). There are three suites, all three in CI and all three required checks in the `protect-main-sandbox` ruleset since the owner changed it after [PR #32](https://github.com/ASalloum1/Damascene-Art/pull/32). customer-guest has 9 tests (`tests/shop.e2e.ts`, `cart.e2e.ts` from [PR #12](https://github.com/ASalloum1/Damascene-Art/pull/12), `orders.e2e.ts` from [PR #14](https://github.com/ASalloum1/Damascene-Art/pull/14), `account.e2e.ts` from [PR #18](https://github.com/ASalloum1/Damascene-Art/pull/18), `custom-order.e2e.ts` from [PR #25](https://github.com/ASalloum1/Damascene-Art/pull/25), `checkout.e2e.ts` from [PR #29](https://github.com/ASalloum1/Damascene-Art/pull/29), `catalog.e2e.ts` with 3 tests from [PR #32](https://github.com/ASalloum1/Damascene-Art/pull/32)) and runs in the `E2E (customer-guest)` CI job. The Admin-panel suite has 5 tests (`tests/admin.e2e.ts` from [PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11), `users-stores.e2e.ts` from [PR #22](https://github.com/ASalloum1/Damascene-Art/pull/22), `orders-reviews.e2e.ts` from [PR #28](https://github.com/ASalloum1/Damascene-Art/pull/28)) and runs in the `E2E (Admin-panel)` CI job since [PR #19](https://github.com/ASalloum1/Damascene-Art/pull/19). The store-manager suite (`tests/products.e2e.ts`, 1 test, [PR #20](https://github.com/ASalloum1/Damascene-Art/pull/20)) runs in the `E2E (store-manager-dashboard)` CI job since [PR #30](https://github.com/ASalloum1/Damascene-Art/pull/30); it also needs `npm ci` in customer-guest. Every suite runs with `workers: 1` because the tests share seeded accounts and each login revokes that user's earlier tokens. There are still no unit or component tests in the frontends.
- **The admin and store-manager `.env.example` files now set `VITE_API_BASE_URL=http://127.0.0.1:8000`** ([PR #10](https://github.com/ASalloum1/Damascene-Art/pull/10), [PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11)); before that they left it blank, so requests went to the dev gateway's origin, which does not proxy `/api`.

## Could not verify

| What | Why |
| --- | --- |
| Chatbot answering a question through Laravel | The service answers on its own ([PR #24](https://github.com/ASalloum1/Damascene-Art/pull/24)) and the proxy is tested with a faked service ([PR #21](https://github.com/ASalloum1/Damascene-Art/pull/21)); nobody has yet sent a question from the drawer through Laravel to the running service. |
| Visual search encoding and searching an image | Same weight-download block for `facebook/dinov2-large`; `download.pytorch.org` is also refused (403). Only the FAISS layer was tested. |
| The `serve_all.py` gateway and `start-ai-services.bat` | Windows-only: hard-coded `.venv/Scripts/python.exe`. |
| Stripe payment element | Hidden behind `PAYMENTS_ENABLED = false` since [PR #29](https://github.com/ASalloum1/Damascene-Art/pull/29); there is no backend payment route. |
| Customer pages after a cart has items, in one browser session | At the original inventory the cart crash took down the app, so later screens were checked in fresh sessions. The crash is fixed ([PR #12](https://github.com/ASalloum1/Damascene-Art/pull/12)); this refresh did not rerun the browser walk-through. |
| Registration, custom order and contact submitted from the browser | Checked by code reading, backend tests and curl, not by clicking through. |
| The archived tag's code | Read and diffed only; not built or run. |
| Visual design, responsive layout, accessibility, performance | Out of scope for this inventory. |
| CI on GitHub for this state | At the original inventory CI had run only twice (manual dispatch on the lint-fix branch), so the local runs above were the evidence for `b603bc1`. Since then CI has run on every PR, and PRs #6 to #14 merged with the five required checks green; this refresh relies on those runs and did not rerun the checks. |

## Next 10 pieces of work

Smallest useful first. Each fits one session and one PR to `sandbox`.

1. ~~**Close the public database routes.**~~ **Done** in [PR #6](https://github.com/ASalloum1/Damascene-Art/pull/6) and [PR #7](https://github.com/ASalloum1/Damascene-Art/pull/7). Move `GET/POST /api/admin/tables` and `POST /api/admin/insert` into the `auth:sanctum` + `actor:admin` group (or remove them) and turn the three "does not require authentication" tests into 401/403 tests. *Done when* an unauthenticated request gets 401 and `php artisan test` passes.
2. ~~**Set up E2E testing.**~~ **Done** in [PR #8](https://github.com/ASalloum1/Damascene-Art/pull/8) (customer-guest, in CI); admin suite added in [PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11). Add TesterArmy e2e (allowed by `CLAUDE.md`; there was no E2E framework then) with a seeded backend and one replayable test on a path that already works: log in as `customer1@example.com`, open the shop, open a product. *Done when* the test runs locally and in CI.
3. ~~**Fix the cart.**~~ **Done** in [PR #12](https://github.com/ASalloum1/Damascene-Art/pull/12). Make `Button` render `forwardRef` icons (or pass an element from `OrderSummary`), drive the navbar badge from `GET /api/customers/cart-summary`, and add an E2E test: add to cart, open the cart, see the item. *Done when* the cart page renders with items.
4. ~~**Fix order history.**~~ **Done** in [PR #14](https://github.com/ASalloum1/Damascene-Art/pull/14). Read `data.orders` in My orders and in the Account counts, add the order details view on `GET /api/customers/orders/{cart}`, and wire Tracking to `orders/{cart}/tracking` (FR-018). Use the archived tag's `TrackingPage.jsx` as reference.
5. ~~**Wire the account page.**~~ **Done** in [PR #18](https://github.com/ASalloum1/Damascene-Art/pull/18). Connect the profile form to `GET/PUT /api/customers/profile` and `PUT profile/password`, replace the hard-coded recent orders with `orders/latest`, and point My reviews at `carts/rate-feedbacks`. Use the archived tag's `AccountPage.jsx` as reference.
6. ~~**Make checkout place an order.**~~ **Done** in [PR #29](https://github.com/ASalloum1/Damascene-Art/pull/29) (cash on delivery only; Stripe hidden behind `PAYMENTS_ENABLED`). Build the summary from `cart-summary`, submit `POST /api/customers/checkout`, show the result on the confirmation page, and hide the Stripe step until payments exist. Add an E2E test for the whole purchase. This completes the MVP buying flow (FR-004, FR-007).
7. ~~**Wire catalog discovery.**~~ **Done** in [PR #32](https://github.com/ASalloum1/Damascene-Art/pull/32) (price, rating, stock and sort run in the browser). Home and Shop categories from `GET categories`, the Category page from `categories/{category}/products`, Search from `GET search`, and the Shop filters and sort (FR-001, FR-003, FR-009).
8. ~~**Admin panel foundation.**~~ **Done** in [PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11). Port `adminApi.js`, `AdminContext.jsx` and the role guard from the archived tag, set `VITE_API_BASE_URL`, and wire Dashboard and Products to the existing routes (FR-010, FR-011). Further admin pages follow one or two per PR.
9. ~~**Store-manager foundation.**~~ **Done** in [PR #10](https://github.com/ASalloum1/Damascene-Art/pull/10) (product actions and order cancel are still local only). Replace the `/me` call with `GET /api/store-manager/profile`, port `storeApi.js` and `StoreManagerContext.jsx` from the tag, and wire Dashboard, Products and Orders.
10. **Chatbot end to end (FR-020, MVP).** *Proxy done* in [PR #21](https://github.com/ASalloum1/Damascene-Art/pull/21): `POST /api/chat`, `GET /api/chat/health`, rate-limited, `CHATBOT_URL` and `CHATBOT_API_KEY` in config (`INTEGRATION.md` §7 calls the first one `CHATBOT_SERVICE_URL`). The service runs on Gemini ([PR #24](https://github.com/ASalloum1/Damascene-Art/pull/24)). *Left:* run the service, point `CHATBOT_URL` at it, and send one real question from the drawer through Laravel. The Hugging Face hosts are reachable now, so this can be done in the cloud or on the laptop.

The two custom order bugs found while planning item 5 (image never uploaded, `variants` required by the backend only) are fixed in [PR #25](https://github.com/ASalloum1/Damascene-Art/pull/25).

After these: admin category CRUD and product image upload (FR-012, FR-013, plus a `product_images` table), the visual-search bridge and indexing job (FR-022), the marketing scene routes (the customer half is done in [PR #31](https://github.com/ASalloum1/Damascene-Art/pull/31)), rule-based recommendations (FR-021), login rate limiting, logout, email notifications (FR-015), and filling the empty architecture and academic docs.
