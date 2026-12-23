# Project status inventory

**Evidence as of 2026-11-08.** The API route counts and browser-test results below were checked on the local working tree based on `53fa7310`. The ChatGPT recording and replay results include local E2E changes. The remaining inventory comes from the original cloud checks at `dffed65` and `b603bc1`, the AI smoke test at `dccb146`, and targeted updates through `fcf610e`.

**Authentication update, 2026-11-29:** customer and staff browser authentication now uses separate cookie sessions with CSRF protection. The route and API-reference entries below were corrected for that cutover; the other historical findings retain their original evidence dates and should be rechecked against source before planning work.

## Summary

- **Customer storefront.** Catalog discovery, account, cart, custom orders and cash-on-delivery checkout use Laravel. The browser suites exercised the purchase and reference-image upload flows. See [browser verification](#browser-verification).
- **Staff panels.** Admin Dashboard, Products, Users, Stores, Orders and Reviews use live data. Store managers can manage products and cancel orders. Check the screen tables before porting a page from the archived tag.
- **AI services.** The chatbot answered a direct Arabic question, and customer scene generation returned an image through Laravel. Visual search still needs a Laravel bridge and indexed product images. The [next open task](#next-10-pieces-of-work) is to verify a chatbot answer in the storefront drawer.

## Browser verification

On 2026-11-08 all 15 local TesterArmy tests passed against seeded Laravel databases. The customer suite passed 9 tests, the admin suite 5 and the store-manager suite 1. The [custom-order test](../../frontend/customer-guest/tests/custom-order.e2e.ts) uploaded a reference image and checked the returned order number.

In the [shop test](../../frontend/customer-guest/tests/shop.e2e.ts), the customer opened Mosaic Mirror and the test checked its name and price. Recording the product-selection step took two calls to `gpt-6-luna`. On the second run, `--strict-cache` replayed the step with zero model calls. The three suites have separate jobs in [CI](../../.github/workflows/ci.yml). These results are from the local runs.

## How the original inventory was checked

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
| 4 | **Admin and store-manager panels are mostly mock.** *Now live:* both panels use the shared `/staff/login` form, separate staff cookie session, role guards, and the staff logout endpoint. Admin and store-manager profiles are confirmed by the backend before protected content mounts. Other page and mock-data observations in this row retain their historical evidence date. | Admin: `frontend/Admin-panel/src/App.jsx`, `src/api/adminApi.js`, `src/context/AdminContext.jsx`; Store manager: `src/context/AuthContext.jsx`, `src/utils/storeApi.js`, `src/context/StoreManagerContext.jsx`. |
| 5 | **AI features are only partly connected.** The chatbot proxy exists at `POST /api/chat` and `GET /api/chat/health`. Customer scene generation is under `/api/customers/scene/*`; staff theme and marketing routes are under `/api/staff/scene/*`. Visual search still needs a Laravel bridge and indexed product images. | `backend/routes/Api.php`, `backend/routes/Customers.php`, `backend/app/Http/Controllers/SceneController.php`, `backend/tests/Feature/Scene/SceneProxyTest.php`. |
| 6 | **Fixed in [PR #14](https://github.com/ASalloum1/Damascene-Art/pull/14).** My orders reads `data.orders` (`MyOrdersPage.jsx:214-215`), opens an order details view on `GET /api/customers/orders/{cart}`, and `tests/orders.e2e.ts` covers the list. Original finding: **Order history is always empty.** My orders reads `data.data` as a list, but `GET /api/customers/orders` returns `data.orders`, so the page shows "you have not placed any order yet" for a customer who has orders. | `frontend/customer-guest/src/pages/MyOrdersPage.jsx:72`. Playwright at `b603bc1`: `GET /api/customers/orders` → 200, no `ORD-` number on the page, empty-state text shown. |

## Backend (Laravel)

### Original backend test run

| Check | Result |
| --- | --- |
| `vendor/bin/phpunit` | **OK: 99 tests, 725 assertions**, 1.8 s |
| `php artisan test` | All 99 tests pass, but each prints a warning `file_get_contents(backend/.env): Failed to open stream` because no `.env` was created in the repo for this run. CI copies `.env.example` first, so this does not affect CI. |
| `php artisan migrate --seed` | Works on SQLite: 25 migrations, demo admin, two store managers, three customers, catalog, coupons. |

### Route inventory

On 2026-11-08, `php artisan route:list --path=api --json` returned **100 routes with `APP_ENV=local`** and **97 with `APP_ENV=production`**. The three database-inspector routes account for the difference. The [shared route file](../../backend/routes/Api.php) includes the chat and scene routes listed below.

The test and screen columns record consumers identified during the inventory and subsequent targeted updates. A dash means the inventory recorded no consumer. For current coverage, check the route's callers and feature tests before scheduling work. “Tested” means a feature test requested that method and path, including tests that only checked the response status.

| Method | Path | Controller | Auth | Feature test recorded | Screen use recorded |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/customers/login` | `Auth/PortalSessionController@login` | customer CSRF bootstrap | Auth/PortalLoginTest, System/WholeSystemFlowTest | Customer login |
| POST | `/api/staff/login` | `Auth/PortalSessionController@login` | staff CSRF bootstrap | Auth/PortalLoginTest, System/WholeSystemFlowTest | Shared staff login |
| GET | `/api/customers/me` | `Auth/PortalSessionController@me` | customer session | Auth/PortalLoginTest | Customer session check |
| GET | `/api/staff/me` | `Auth/PortalSessionController@me` | staff session | Auth/PortalLoginTest | Staff session check |
| POST | `/api/customers/register` | `Auth/CustomerRegisterController@store` | **none** | Auth/CustomerRegisterTest, System/WholeSystemFlowTest | CG Register |
| GET | `/api/customers/sign-in-options` | `Auth/GoogleSignInController@options` | none | Auth/GoogleSignInTest | CG Login, Register |
| POST | `/api/customers/google/start` | `Auth/GoogleSignInController@start` | customer CSRF bootstrap | Auth/GoogleSignInTest | CG Login, Register |
| POST | `/api/customers/google/verify` | `Auth/GoogleSignInController@verify` | customer CSRF bootstrap | Auth/GoogleSignInTest | CG return from Google |
| POST | `/api/customers/google/login` | `Auth/GoogleSignInController@login` | customer CSRF bootstrap | Auth/GoogleSignInTest, Auth/GoogleExistingAccountTest, Auth/GoogleAccountTakenBackTest | CG return from Google |
| POST | `/api/customers/activation-link` | `Auth/CustomerActivationController@requestLink` | none | Auth/CustomerActivationTest | CG Login, Check email, Activate |
| POST | `/api/customers/activation` | `Auth/CustomerActivationController@activate` | none | Auth/CustomerActivationTest | CG Activate |
| POST | `/api/customers/password-reset-link` | `Auth/CustomerPasswordResetController@requestLink` | none | Auth/CustomerPasswordResetTest | CG Forgot password |
| POST | `/api/customers/password-reset/check` | `Auth/CustomerPasswordResetController@check` | none | Auth/CustomerPasswordResetTest | CG Reset password |
| POST | `/api/customers/password-reset` | `Auth/CustomerPasswordResetController@reset` | none | Auth/CustomerPasswordResetTest | CG Reset password |
| POST | `/api/customers/email-confirmation` | `Auth/CustomerEmailChangeController@confirm` | none | Auth/CustomerEmailChangeTest | CG Confirm email |
| POST | `/api/chat` | `ChatbotController@send` | none | Chatbot/ChatbotProxyTest | CG chatbot drawer |
| GET | `/api/chat/health` | `ChatbotController@health` | none | Chatbot/ChatbotProxyTest | CG chatbot client |
| GET | `/api/customers/scene/themes` | `SceneController@themes` | customer session | Scene/SceneProxyTest | Customer scene editor |
| GET | `/api/staff/scene/themes` | `SceneController@themes` | staff session | Scene/SceneProxyTest | Admin and store scene editors |
| POST | `/api/staff/scene/marketing` | `SceneController@storeMarketingDraft` | admin or online-manager staff session | reviews/ProductRequestMarketingSceneTest | Admin and online-manager scene editors |
| POST | `/api/staff/scene/marketing/{draft}/save` | `SceneController@saveMarketingDraft` | draft creator staff session | reviews/ProductRequestMarketingSceneTest | Admin and online-manager scene editors |
| POST | `/api/customers/scene/customer-edit` | `SceneController@storeCustomerEdit` | customer session | Scene/SceneProxyTest | Customer scene editor |
| POST | `/api/customers/scene/customer-edit/{sceneEdit}/used-in-order` | `SceneController@markUsedInOrder` | customer session | Scene/SceneProxyTest | Customer scene editor |
| GET | `/api/admin/tables` | `admins/DatabaseTableController@index` | admin, `APP_ENV=local` only | admins/ShowDatabaseTablesTest, admins/DatabaseInspectorEnvironmentTest | — |
| POST | `/api/admin/tables` | `admins/DatabaseTableController@store` | admin, `APP_ENV=local` only | admins/CreateDatabaseTableTest, admins/DatabaseInspectorEnvironmentTest | — |
| POST | `/api/admin/insert` | `admins/DatabaseTableController@insert` | admin, `APP_ENV=local` only | admins/InsertDatabaseRowTest, admins/DatabaseInspectorEnvironmentTest | — |
| POST | `/api/admin/store-managers` | `admins/StoreManagerController@store` | admin | admins/CreateStoreManagerTest | — |
| GET | `/api/admin/dashboard` | `admins/PortalController@dashboard` | admin | Api/ApiAccessMatrixTest, admins/AdminPortalTest | Admin Dashboard |
| GET | `/api/admin/analytics` | `admins/PortalController@analytics` | admin | **none** | Admin Dashboard |
| GET | `/api/admin/financials` | `admins/PortalController@financials` | admin | **none** | — |
| GET | `/api/admin/users` | `admins/PortalController@users` | admin | **none** | Admin Users and Stores |
| POST | `/api/admin/users` | `admins/PortalController@storeUser` | admin | admins/AdminPortalTest | Admin Users |
| GET | `/api/admin/users/{user}` | `admins/PortalController@showUser` | admin | **none** | — |
| PUT | `/api/admin/users/{user}` | `admins/PortalController@updateUser` | admin | **none** | Admin Users |
| POST | `/api/admin/users/{user}/status` | `admins/PortalController@updateUserStatus` | admin | **none** | Admin Users |
| POST | `/api/admin/users/{user}/reset-password` | `admins/PortalController@resetUserPassword` | admin | **none** | Admin Users |
| GET | `/api/admin/stores` | `admins/PortalController@stores` | admin | **none** | Admin Stores and Products |
| POST | `/api/admin/stores` | `admins/PortalController@storeStore` | admin | **none** | Admin Stores |
| GET | `/api/admin/stores/{store}` | `admins/PortalController@showStore` | admin | **none** | — |
| PUT | `/api/admin/stores/{store}` | `admins/PortalController@updateStore` | admin | **none** | Admin Stores |
| POST | `/api/admin/stores/{store}/status` | `admins/PortalController@updateStoreStatus` | admin | **none** | Admin Stores |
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
| GET | `/api/customers/profile` | `customers/PortalController@showProfile` | customer | Api/ApiAccessMatrixTest | CG Account and Checkout |
| PUT | `/api/customers/profile` | `customers/PortalController@updateProfile` | customer | Auth/CustomerEmailChangeTest | CG Account |
| DELETE | `/api/customers/profile/pending-email` | `customers/PortalController@cancelEmailChange` | customer | Auth/CustomerEmailChangeTest | CG Account |
| PUT | `/api/customers/profile/password` | `customers/PortalController@updatePassword` | customer | **none** | CG Account |
| POST | `/api/customers/profile/password-link` | `Auth/CustomerPasswordResetController@requestOwnLink` | customer | Auth/FirstPasswordTest | CG Account |
| POST | `/api/customers/profile/photo/google` | `customers/ProfilePhotoController@takeFromGoogle` | customer | Auth/GooglePictureTest | CG, every page after a first sign-in with Google |
| GET | `/api/customers/cart-summary` | `customers/PortalController@cartSummary` | customer | System/WholeSystemFlowTest | CG navbar cart badge, Checkout summary |
| GET | `/api/customers/orders` | `customers/PortalController@orders` | customer | **none** | CG My orders, Account count, Tracking (latest order) |
| GET | `/api/customers/orders/latest` | `customers/CartController@indexLatestOrders` | customer | System/WholeSystemFlowTest, customers/LatestOrdersTest | CG Account |
| GET | `/api/customers/orders/{cart}` | `customers/PortalController@showOrder` | customer | **none** | CG My orders (details) |
| POST | `/api/customers/orders/{cart}/invoice` | `customers/PortalController@resendInvoice` | customer | Email/InvoiceResendTest | CG My orders (details) |
| GET | `/api/customers/orders/{cart}/tracking` | `customers/PortalController@trackOrder` | customer | customers/CustomerPortalTest | CG Tracking |
| POST | `/api/customers/checkout` | `customers/PortalController@checkout` | customer | System/WholeSystemFlowTest, customers/CustomerPortalTest | CG Checkout |
| GET | `/api/customers/carts/in-progres` | `customers/CartController@showInProgress` | customer | customers/ShowInProgressCartTest | CG Cart |
| GET | `/api/customers/carts/rate-feedbacks` | `customers/CartController@indexRateFeedbacks` | customer | customers/CartRateFeedbackIndexTest | CG Account and My reviews |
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
| POST | `/api/store-manager/products` | `StoreManagers/PortalController@storeProduct` | store-manager | **none** | Store Products |
| GET | `/api/store-manager/products/{product}` | `StoreManagers/PortalController@showProduct` | store-manager | **none** | — |
| PUT | `/api/store-manager/products/{product}` | `StoreManagers/PortalController@updateProduct` | store-manager | **none** | Store Products |
| DELETE | `/api/store-manager/products/{product}` | `StoreManagers/PortalController@destroyProduct` | store-manager | **none** | Store Products |
| POST | `/api/store-manager/products/{product}/status` | `StoreManagers/PortalController@updateProductStatus` | store-manager | **none** | Store Products |
| GET | `/api/store-manager/orders` | `StoreManagers/PortalController@orders` | store-manager | System/WholeSystemFlowTest, storeManagers/StoreManagerPortalTest | Store Orders |
| GET | `/api/store-manager/orders/{order}` | `StoreManagers/PortalController@showOrder` | store-manager | **none** | — |
| POST | `/api/store-manager/orders/{order}/status` | `StoreManagers/PortalController@updateOrderStatus` | store-manager | **none** | Store Orders (cancel) |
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
| Login rate limiting (NFR-S01) | missing | The login route has no login-specific throttle in `backend/routes/Api.php`. Chat and scene routes apply their own limits. |
| Payments (FR-008) | missing | No Stripe or other gateway code; `payment_method` is a stored string. |
| Email notifications (FR-015) | done | The order invoice, cancellation and store rating request, the account emails and the store's reply to a review go through the queue ([ADR 0054](../../decisions/0054-store-emails-through-gmail.md), #379). They reach a real inbox only with `MAIL_MAILER=gmail`; a real Gmail delivery is not tried yet. |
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
| Order confirmation | done | Shows the order returned by checkout: `ORD-` number, items, the note that shipping is paid to the courier, discount, total, payment method and address, in both languages ([PR #29](https://github.com/ASalloum1/Damascene-Art/pull/29), #298). The payment label "الدفع عند الاستلام" / "Cash on delivery" comes from `ApiPresenter`, the same name checkout shows. Opened without an order it points to My orders. |
| Login | done | `POST /api/customers/login` establishes the customer cookie session; admins and store managers use `/api/staff/login` and the separate staff session. The signed-in identity is not stored as a browser token. «الدخول عبر Google» stands below the form when the keys are set, and returns to `/login/google` (#389). Covered by `tests/google-sign-in.e2e.ts`. |
| Register | done | `POST /api/customers/register`, then `/check-email`; the emailed link opens `/activate`, which activates the account and leads to login (#383). Covered by `tests/activation.e2e.ts`. The Google button of the login page is here too (#389). |
| Forgot password | done | `/login` leads to `/forgot-password`, which emails a link through `POST /api/customers/password-reset-link`. The link opens `/reset-password`, which saves the new password and leads to login (#384). Covered by `tests/password-reset.e2e.ts`. |
| Account | done | Wired in [PR #18](https://github.com/ASalloum1/Damascene-Art/pull/18): the profile form loads from `GET /api/customers/profile` and saves with `PUT profile`, a password form uses `PUT profile/password`, recent orders come from `orders/latest`, and the reviews count from `carts/rate-feedbacks`. Validation errors come back as 422 with field errors since [PR #23](https://github.com/ASalloum1/Damascene-Art/pull/23). A new email waits until the link sent to it opens `/confirm-email` (#385), covered by `tests/email-change.e2e.ts`. An account that came with Google has no password, so «إنشاء كلمة مرور» emails a link instead (#392), covered by `tests/google-account-page.e2e.ts`. Covered by `tests/account.e2e.ts`. Known gaps: phone and address cannot be cleared, and `orders/latest` shows `#<id>` and the raw status. `GET account` is still unused. |
| Addresses | done | `GET` → 200, add and delete wired (`AddressesPage.jsx:34-123`). Delete has no confirmation step. |
| My orders | done | `GET /api/customers/orders` → list from `data.orders` (`MyOrdersPage.jsx:201-215`); "View details" opens the order on `GET /api/customers/orders/{cart}` (`:68`). Fixed in [PR #14](https://github.com/ASalloum1/Damascene-Art/pull/14); covered by `tests/orders.e2e.ts`. The order's page sends its invoice again, and the link in the rating email opens the store rating of that order (#382); covered by `tests/order-emails.e2e.ts`. |
| My reviews | partial | Read-only list from `GET /api/customers/carts/rate-feedbacks`, filtered on the client to the customer's own orders from `GET orders` (`src/utils/customerApi.js`, [PR #18](https://github.com/ASalloum1/Damascene-Art/pull/18)). The route returns every customer's ratings and names to any signed-in customer. No edit or delete route exists. |
| Wishlist | partial | `GET /api/customers/wish-lists` → 200 and seeded items render. Removing an item only changes local state; there is no delete route (`WishlistPage.jsx:67`). |
| Order tracking | done | `GET /api/customers/orders/{cart}/tracking`; opened without an order id it falls back to the latest order from `GET orders` (`TrackingPage.jsx:43-50`). Now requires login (in `AUTH_REQUIRED_PAGES`). Wired in [PR #14](https://github.com/ASalloum1/Damascene-Art/pull/14). The unused mock `trackingSteps` is still in `src/data/index.js`. |
| Custom order | done | `POST /api/customers/special-orders` as `multipart/form-data` (backend maps `budget` to `pudget`). Since [PR #25](https://github.com/ASalloum1/Damascene-Art/pull/25) the reference image is validated (jpg, png, webp, max 2 MB; 10 MB since #203) and stored on the public disk under `special-orders/`, and `variants` is optional. Covered by `tests/custom-order.e2e.ts`. Known gaps: the page sends `variants \|\| dimensions`, so dimensions are dropped when both are filled, and staff need `php artisan storage:link` (or a URL accessor) to see the image. |
| Contact | partial | `POST /api/customers/contact-us` works for a logged-in customer (curl → 201), but the page is open to guests (not in `AUTH_REQUIRED_PAGES`, `App.jsx:61-71`) and the route requires login, so a guest's message would be rejected with 401. |
| About, FAQ, Privacy, Return policy, 404 | done | Static content; no data needed. |
| Visual search | broken | Calls `POST /api/visual-search` → 404 (`src/api/visualSearchApi.js:52`). A mock client exists behind `VITE_VISUAL_SEARCH_USE_MOCK=true`. |
| Scene editor | partial | Product picker uses `GET /api/customers/products` (falls back to mock products on failure). Generation calls `POST /api/customers/scene/customer-edit` and `/api/customers/scene/customer-edit/{id}/used-in-order`, which exist since [PR #31](https://github.com/ASalloum1/Damascene-Art/pull/31); tried through Laravel with the real service, not clicked through in the browser. |
| Chatbot drawer (all pages) | untested | Calls `POST /api/chat` (`src/api/chatbotApi.js:44`), which exists since [PR #21](https://github.com/ASalloum1/Damascene-Art/pull/21) and forwards to the chatbot service. Not yet tried from the drawer against a running service. A mock client exists behind `VITE_CHATBOT_USE_MOCK=true`. |

## Frontend: admin panel (`frontend/Admin-panel`)

The panel uses the shared `/staff/login` form and a staff cookie session. `AdminContext` checks the server identity and role before mounting protected content; logout ends that staff session. Browser API calls use same-origin paths through the gateway or Vite proxy. Other screen and mock-data observations retain their historical evidence date. Existing admin E2E suites cover login and dashboard flows.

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
| Marketing scene | partial | Uses `/api/staff/scene/themes`, `/api/staff/scene/marketing`, and `/api/staff/scene/marketing/{draft}/save` with a staff cookie session. Admins and online managers can create and save drafts; the product picker is mock (`MarketingScenePage.jsx:27-28`). |

## Frontend: store-manager dashboard (`frontend/store-manager-dashboard`)

The dashboard uses the shared `/staff/login` form and a separate staff cookie session. `AuthContext` validates the assigned manager profile from `GET /api/store-manager/profile`; signed-out and wrong-role sessions are gated. Browser API calls use same-origin paths through the gateway or Vite proxy. E2E continues to use the customer site for the shared login page. Other screen observations retain their historical evidence date.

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
| Marketing scene | partial | Uses the staff-scoped theme and marketing-draft routes. Only admins and online managers can create/save these drafts; the physical store-manager role is rejected. Product picker is mock. |

## Frontend calls that hit no backend route

`/api/customers/my-reviews` ([PR #18](https://github.com/ASalloum1/Damascene-Art/pull/18) moved to `carts/rate-feedbacks`), `/api/chat` and `/api/chat/health` ([PR #21](https://github.com/ASalloum1/Damascene-Art/pull/21) added them), `POST /api/customers/payments/create-intent` ([PR #29](https://github.com/ASalloum1/Damascene-Art/pull/29) removed the call), the customer-scoped scene routes and staff-scoped theme/marketing-draft routes ([PR #31](https://github.com/ASalloum1/Damascene-Art/pull/31) added the scene integration), and `POST /api/admin/reviews/{id}/reply` ([PR #28](https://github.com/ASalloum1/Damascene-Art/pull/28) removed the call) are no longer on this list.

| Call | Made by | Result |
| --- | --- | --- |
| `POST /api/customers/products/{id}/reviews` | CG Product detail | 404 |
| `POST /api/contact` | `api.config.js` `ENDPOINTS.contactUs` (defined, not called; the page uses `/api/customers/contact-us`) | 404 |
| `POST /api/visual-search`, `POST /api/visual-search/click` | CG Visual search | 404 |
| `/api/admin/products/{id}/images` (upload, patch, delete, `reorder`, `set-cover`) | Store Products (image manager). The admin Products page rewritten in [PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11) no longer mounts the image manager. | 404 |
| `GET /api/store-manager/reports/{kpis,sales-trend,sales-by-category,geographic,customer-acquisition,products,customers,orders}` | Store Reports (live mode) | 404 |
| `POST /api/store-manager/reviews/{id}/reply` | Store Reviews | 404 |
| `POST /api/store-manager/profile/avatar` | Store Profile | 404 |

## Backend routes no screen uses

The following groups record unused routes identified at `fcf610e`, before the latest local verification. Recheck the relevant screen and API helper when planning backend integration.

- **Customer (2 of 30):** `POST products/by-category`, `GET account`.
- **Admin (19 of 41):** the database inspector (`tables`, `insert`, local only), `store-managers`, `financials`, `GET users/{user}`, `GET stores/{store}`, `GET products/{product}`, every coupons, messages and notifications route, `PUT profile` and `PUT profile/password`.
- **Store manager (13 of 22):** inventory, reports, `GET products/{product}`, `GET orders/{order}`, reviews, messages, notifications, `PUT profile` and `profile/password`.

## AI services

`serve_all.py` (the one-port gateway) cannot start on Linux: it exits if `.venv/Scripts/python.exe` is missing (`ai-services/serve_all.py:36-39`, `:56-59`), and `ai-services/requirements.txt` is empty although the gateway needs `fastapi`, `httpx` and `uvicorn`. Each service was therefore started on its own.

The 2026-11-05 cloud smoke test at `dccb146` ran the services separately. The proxy blocked some model-weight downloads during that run. The service-specific results below include later successful checks.

### Chatbot (`ai-services/damascene-chatbot`)

| Item | Status | Evidence |
| --- | --- | --- |
| What it does | n/a | RAG chatbot: embeds 2,035 Q&A pairs from `damascene_knowledge_base.json` with `intfloat/multilingual-e5-large` into ChromaDB, retrieves the top 5, and asks an OpenAI-compatible LLM (default since [PR #24](https://github.com/ASalloum1/Damascene-Art/pull/24): Gemini at `https://generativelanguage.googleapis.com/v1beta/openai/`, model `gemini-3.5-flash`) for a bilingual answer. Endpoints: `POST /chat`, `GET /health`, `POST /ingest`, `POST /search`. Optional `X-API-Key`. |
| How the frontend calls it | untested | `POST /api/chat` with `{message, session_id, conversation_history}` and `GET /api/chat/health` (`frontend/customer-guest/src/api/chatbotApi.js`). Browser API paths are relative and served through the same-origin proxy. Laravel proxies both to `{CHATBOT_URL}/chat` and `/health` since [PR #21](https://github.com/ASalloum1/Damascene-Art/pull/21) (public, throttled, 503 when the service is down; 11 feature tests with a faked service). The full path from the drawer through Laravel to a running service has not been tried. |
| What it needs | n/a | Python 3.12; about 5.7 GB of packages (sentence-transformers pulls PyTorch with CUDA wheels from PyPI); the embedding model weights from Hugging Face (about 2.2 GB); `LLM_API_KEY`; a one-off ingest (`POST /ingest` or `scripts/ingest.py`) to build `chroma_db/`. |
| Start and one request | done | In the cloud run reported in [PR #24](https://github.com/ASalloum1/Damascene-Art/pull/24), ingest loaded 2,035 documents and a direct `POST /chat` returned HTTP 200 with an Arabic answer to a shipping question. The storefront drawer and Laravel proxy were outside that run. |
| Tests | missing | No tests in the service. |

### Visual search (`ai-services/visual-search`)

| Item | Status | Evidence |
| --- | --- | --- |
| What it does | n/a | Encodes images with `facebook/dinov2-large` (1024-d) and searches a FAISS cosine index. Endpoints: `POST /api/v1/index/add` (`item_id` + image), `GET /api/v1/index/stats`, `DELETE /api/v1/index/{item_id}`, `POST /api/v1/search` (image, `k`). Returns item ids and scores only, not products. |
| How the frontend calls it | broken | `POST /api/visual-search` (multipart `file`, `page`, `per_page`) expecting a product list envelope with `query_id` and `service_available`, plus `POST /api/visual-search/click` for analytics (`frontend/customer-guest/src/api/visualSearchApi.js`, `src/hooks/useVisualSearch.js`). Laravel has no such route and nothing maps item ids to products. Browser requests use relative paths through the same-origin proxy. |
| Data it depends on | missing | The index is empty (`data/faiss_index/` holds only `.gitkeep`) and nothing indexes product images. The service expects `item_id` to be a `product_images` id (`app/api/routes.py`), but there is no `product_images` table. |
| What it needs | n/a | Python 3.12; PyTorch 2.5.1 (the README points at `download.pytorch.org`, which the proxy refuses; the PyPI build was used here, 5.2 GB); the DINOv2-large weights (about 1.2 GB) from Hugging Face; a GPU is optional (`device: auto`). |
| Start and one request | untested | 2026-11-05: install succeeded (PyPI torch, venv 5.5 GB). Startup failed while downloading the DINOv2-large weights: `ConnectionError: Network error: Request middleware error: error sending request for url (https://us.aws.cdn.hf.co/xorbs/default/...)`, then `ERROR: Application startup failed. Exiting.` Call path: `app/main.py:38` (lifespan) → `app/core/dinov2_encoder.py:54` (`AutoModel.from_pretrained`). Only config files (132 KB) reached the cache. The proxy refuses `us.aws.cdn.hf.co` (CONNECT 403). This is a network block, not a code bug. No `/api/v1/index/add` or `/api/v1/search` request could be sent. |
| Index layer without the model | done | `python -m scripts.test_faiss` (run on a copy outside the repo): all 5 FAISS tests pass (create, add 100 vectors, self-search score 1.0, save and reload, remove). |
| Tests | missing | `tests/` holds only `__init__.py`. `scripts/test_encoder.py` and `scripts/test_service.py` download sample images from the internet and need the weights. |

### Scene generation (`ai-services/scene-generation`)

| Item | Status | Evidence |
| --- | --- | --- |
| What it does | n/a | Image editing with Google Gemini (default model `gemini-3.1-flash-lite-image` since [PR #31](https://github.com/ASalloum1/Damascene-Art/pull/31), about 0.034 USD per 1K image, 1K output only; was `gemini-2.5-flash-image`): `POST /customer-edit` (image + free prompt) for customers and `POST /marketing` (image + one of 7 themes) for staff; `GET /themes`, `GET /health`. All but `/health` require `X-API-Key` (shared secret with Laravel). |
| How the frontend calls it | partial | Customer scene editor: `/api/customers/scene/customer-edit` and `/api/customers/scene/customer-edit/{id}/used-in-order`, scoped to the customer session (5 edits per minute and 30 per day per customer; images stored on the public disk; needs `SCENE_SERVICE_URL`, `SCENE_SERVICE_API_KEY` and `php artisan storage:link`). Staff themes and marketing drafts use `/api/staff/scene/themes`, `/api/staff/scene/marketing`, and `/api/staff/scene/marketing/{draft}/save`; creation and save are restricted to admins and online managers. Signed previews use the signed URLs returned by the API. |
| What it needs | n/a | Python 3.12, small dependencies (about 60 MB); `GEMINI_API_KEY`; `SCENE_SERVICE_API_KEY`. |
| Start and one request | done | [PR #31](https://github.com/ASalloum1/Damascene-Art/pull/31), in the cloud on a billed key: service `POST /customer-edit` → 200, JPEG 1024×1024 in 4.0 s; through Laravel `POST /api/customers/scene/customer-edit` as `customer1` → 200 `{id, image_url}` in 3.5 s; `used-in-order` → 200; with the service stopped both routes → 503 with an Arabic message. The lite model returns JPEG labelled `image/png`; Laravel stores files by their real type. Earlier result: 2026-11-05 with the real `GEMINI_API_KEY` and a test `SCENE_SERVICE_API_KEY`: startup OK. `GET /health` → 200 `{"status":"ok","model":"gemini-2.5-flash-image"}`; `GET /themes` → 401 without `X-API-Key`, 200 with it (7 themes). `POST /customer-edit` with a 256×256 PNG and an English prompt → 502 in 0.5 s, JSON body, **no image**. Google accepted the key but answered `429 RESOURCE_EXHAUSTED`: free-tier quota `limit: 0` for `gemini-2.5-flash-preview-image` (requests per minute, per day and input tokens). The key's project needs billing (or a paid tier) for this model; not a code bug. The 502 is raised at `app/main.py:80` and still echoes the full upstream error, including quota ids, to the caller. |
| Tests | partial | No tests in the service; Laravel side covered by `tests/Feature/Scene/SceneProxyTest.php` (14 tests, faked service). |

## Requirements coverage

Priorities from `docs/requirements/functional-requirements.md` (P1 = MVP).

| Requirement | Priority | Backend | Frontend | Overall |
| --- | --- | --- | --- | --- |
| FR-001 Product browsing | P1 | done | Home and Shop wired ([PR #32](https://github.com/ASalloum1/Damascene-Art/pull/32)); e2e test | done |
| FR-002 Product detail | P1 | done | wired; related products mock; review submit 404 | partial |
| FR-003 Category filter | P1 | done (3 routes) | Category page and Shop filters wired ([PR #32](https://github.com/ASalloum1/Damascene-Art/pull/32)); price, rating, stock and sort run in the browser | done |
| FR-004 Cart | P1 | done, tested | wired; checkout summary from `cart-summary` ([PR #29](https://github.com/ASalloum1/Damascene-Art/pull/29)); crash fixed and navbar badge live ([PR #12](https://github.com/ASalloum1/Damascene-Art/pull/12)); e2e test | done |
| FR-005 Registration | P1 | done, tested, with the form or with Google (#389) | wired | done |
| FR-006 Login / logout | P1 | login done, with a password or with Google (#389); no logout route; no rate limit | wired; logout only clears local storage | partial |
| FR-007 Checkout | P1 | done, tested | places a real order, cash on delivery only ([PR #29](https://github.com/ASalloum1/Damascene-Art/pull/29)); e2e test | done |
| FR-008 Payment | P2 | missing | Stripe UI started, no backend | missing |
| FR-009 Search | P2 | done | Search page wired ([PR #32](https://github.com/ASalloum1/Damascene-Art/pull/32)); e2e test | done |
| FR-018 Order history | P3 | done | My orders, order details and tracking wired ([PR #14](https://github.com/ASalloum1/Damascene-Art/pull/14)); e2e test | done |
| FR-010 Admin login | P1 | done (role in login response, actor middleware) | admin login screen and role guard on `GET /api/admin/profile` ([PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11)); e2e test; logout only clears the token locally | done |
| FR-011 Product CRUD (admin) | P1 | done; backend feature tests still missing | admin Products: list, create, edit, delete, hide ([PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11)), covered by the admin e2e suite; store-manager create, edit, hide and delete also use the API | partial |
| FR-012 Category management | P1 | missing | missing | missing |
| FR-013 Image upload | P1 | missing | image manager targets missing routes | missing |
| FR-014 Order management | P2 | done, mostly untested | store-manager Orders list live ([PR #10](https://github.com/ASalloum1/Damascene-Art/pull/10)), order cancellation is wired, other status changes remain open; admin Orders list, details and status live ([PR #28](https://github.com/ASalloum1/Damascene-Art/pull/28)) | partial |
| FR-016 Analytics dashboard | P3 | done, untested | admin Dashboard on `dashboard` + `analytics` ([PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11)), store-manager Dashboard live ([PR #10](https://github.com/ASalloum1/Damascene-Art/pull/10), chart fixed in [PR #13](https://github.com/ASalloum1/Damascene-Art/pull/13)); admin Analytics page and store Reports mock | partial |
| FR-017 Inventory | P3 | store inventory route, untested | mock | mock |
| FR-020 AI chatbot | P1 | proxy done ([PR #21](https://github.com/ASalloum1/Damascene-Art/pull/21)); service on Gemini works ([PR #24](https://github.com/ASalloum1/Damascene-Art/pull/24)) | drawer built; not tried through Laravel yet | untested |
| FR-021 Rule-based recommendations | P1 | missing | related products mock | missing |
| FR-022 Visual search | P2 | no bridge, no image table, no indexing | page built, calls 404 | untested |
| FR-023 ML recommendations | P2 | missing | missing | missing |
| FR-030 RESTful API | P1 | JSON API with consistent `{message, data}`; no `/v1`; reads and deletes via POST | n/a | partial |
| FR-031 Error handling and logging | P1 | try/catch with sanitized messages in controllers; debug traces on in `.env.example` | generic error toasts | partial |
| FR-032 Validation | P1 | Form Requests on write routes | client checks on forms | done |
| FR-015 Email notifications | P2 | done: order, account and review reply emails ([ADR 0054](../../decisions/0054-store-emails-through-gmail.md)); real Gmail delivery not tried yet | n/a | done |

MVP non-functional requirements that this check touched:

| NFR | Status | Evidence |
| --- | --- | --- |
| NFR-S01 Auth and RBAC, login rate limit | partial | Sanctum and `EnsureUserHasActor` work and are tested, and the database routes now sit behind them and exist only locally ([PR #6](https://github.com/ASalloum1/Damascene-Art/pull/6), [PR #7](https://github.com/ASalloum1/Damascene-Art/pull/7)). There is still no login rate limit. |
| NFR-S02 / NFR-D03 Secrets and `.env` | done | `.env` files are git-ignored; `.env.example` files exist for the backend, all three frontends, the chatbot and scene generation (none for visual search). |
| NFR-S03 Validation and safe uploads | partial | Validation is in place; there is no product image upload to secure yet. |
| NFR-S05 No stack traces | partial | Off only if `APP_DEBUG=false` is set in production. |
| NFR-U01 / U02 Brand UI, responsive | not checked | Visual and responsive review was out of scope. |
| NFR-M02 Documentation | partial | `docs/api.md` documents every route; `docs/architecture/system-architecture.md`, `docs/architecture/api-contracts.md`, `docs/academic/project-report.md` and `docs/academic/presentation-notes.md` were empty files (removed on 2026-12-08). |
| NFR-M03 Version control and PRs | partial | Branching model and CI exist; the PR template (`.github/PULL_REQUEST_TEMPLATE.md`) is an empty file. |

## Archived tag `archive/frontend-panels-backend-api`

The tag preserves an earlier implementation at `bd465d6` (2026-05-05). For a panel page marked **mock** in the screen tables above, consult the corresponding page and API helper at the tag for endpoint names and response mapping. Verify the mapping against the current Laravel routes and preserve the current page design when porting it. The original inventory inspected the tag by source comparison.

## Other findings

- **Local frontend checks (2026-11-08).** Lint and production builds passed in all three apps. Lint reported 5 warnings in customer-guest, 2 in Admin-panel and 1 in store-manager-dashboard. The admin and store-manager builds also reported chunks over 500 kB.
- **The dev gateway crashed during the original run** with an unhandled `ECONNRESET`: only the upstream socket of a WebSocket upgrade had an error handler in `frontend/dev-gateway.mjs`, so a reset on the browser side killed the process. [PR #2](https://github.com/ASalloum1/Damascene-Art/pull/2) (merged) fixed this crash. The customer dev server also stopped during that run and had to be restarted by hand.
- **Seeded product images do not exist.** `database/seeders/CatalogSeeder.php` stores names such as `mosaic-mirror.jpg`; `storage/app/public/` is empty, so every product image request fails.
- **`frontend/*.md` reports are stale.** `BACKEND_INTEGRATION.md` and `BACKEND_FOLLOWUPS.md` were written before the backend existed and ask for endpoints that differ from what was built (for example eight `/reports/*` routes instead of one `/reports`). Treat them as history, not as the contract; `docs/api.md` matches the code. These reports were removed on 2026-12-08 and remain in Git history.
- The [E2E testing decision](../../decisions/0002-e2e-testing.md) records why the project uses a seeded stack. For the latest local suite and replay results, see [browser verification](#browser-verification).
- **Earlier setup used `VITE_API_BASE_URL` for browser requests** ([PR #10](https://github.com/ASalloum1/Damascene-Art/pull/10), [PR #11](https://github.com/ASalloum1/Damascene-Art/pull/11)). Current browser clients use relative API paths through the same-origin gateway or Vite proxy; server-side `BACKEND_ORIGIN` selects the local proxy target.

## Could not verify

| What | Why |
| --- | --- |
| Chatbot drawer through Laravel | The service and proxy were checked separately. The [next open task](#next-10-pieces-of-work) defines the missing browser check. |
| Visual search encoding and searching an image | Same weight-download block for `facebook/dinov2-large`; `download.pytorch.org` is also refused (403). Only the FAISS layer was tested. |
| The `serve_all.py` gateway and `start-ai-services.bat` | Windows-only: hard-coded `.venv/Scripts/python.exe`. |
| Stripe payment element | Hidden behind `PAYMENTS_ENABLED = false` since [PR #29](https://github.com/ASalloum1/Damascene-Art/pull/29); there is no backend payment route. |
| Registration and contact submitted from the browser | The inventory records code, backend-test and HTTP evidence. Browser submission for these two forms remains unverified. |
| The archived tag's code | Read and diffed only; not built or run. |
| Visual design, responsive layout, accessibility, performance | Out of scope for this inventory. |
| GitHub CI for the local E2E changes | The recorded test and replay results came from the working tree. A CI run for those changes remains unverified. |

## Next 10 pieces of work

**Open item 10 · Verify the chatbot end to end (FR-020).** Start the chatbot with its knowledge base loaded, point Laravel's `CHATBOT_URL` at it, then send an Arabic question from the storefront chat drawer with the real client enabled. The check passes when the drawer displays the answer returned by the live service through `POST /api/chat`. Record the question, HTTP status and displayed answer. See the [service evidence](#chatbot-ai-servicesdamascene-chatbot).

**Completed items 1–9.** Database-inspector access, E2E setup, cart, order history, account, cash-on-delivery checkout, catalog discovery, and the two staff-panel foundations have landed.

For work after item 10, use [GitHub Issues](https://github.com/ASalloum1/Damascene-Art/issues). The retired handoff's [ordered backlog](https://github.com/ASalloum1/Damascene-Art/blob/63413221e64497294e34137e5f445bb8df122b86/HANDOFF.md#6-remaining-work-in-order) is kept at its last revision.
