# Frontend Backend Integration Scenario

Last updated: 2026-05-06

This file describes how the current frontend apps should integrate with the backend API using the backend handoff files already present in the repo root:

- [api_backend_full.md](../api_backend_full.md)
- [api.md](../api.md)

Use them in this order:

1. `api_backend_full.md` for the live frontend handoff and normalized response notes.
2. `api.md` for the wider route inventory and endpoint-level examples.

## 1. Apps Covered

| App | Folder | Port | Current role |
| --- | --- | ---: | --- |
| Customer / Guest | `frontend/customer-guest` | `5173` | Storefront, account, checkout, AI features |
| Admin Panel | `frontend/Admin-panel` | `5174` | Platform administration |
| Store Manager | `frontend/store-manager-dashboard` | `5175` | Store-scoped operations and reports |

## 2. Backend Base URL and Auth

Base API URL:

- local: `http://127.0.0.1:8000/api`
- variable: `{{base_url}}`

Common JSON headers:

```http
Accept: application/json
Content-Type: application/json
```

Protected routes support:

```http
Authorization: Bearer <token>
```

Important auth note from the backend handoff:

- `POST /api/login` returns the bearer token in JSON.
- It also sets a `damascene_api_token` cookie.
- Customer pages mainly use the bearer token from `localStorage`.
- Admin and store-manager dashboards can work with either bearer auth or the login cookie.

Frontend login redirect behavior is already compatible with the backend handoff:

- `user.type = admin` -> admin app
- `user.type = store_manager` -> store-manager app
- customer/default -> customer app

## 3. Source-of-Truth Integration Rules

These rules should drive the integration work:

1. `api_backend_full.md` is the preferred frontend contract.
2. Store-manager report endpoints must never receive `store_id` from the frontend.
3. Review reply endpoints use the same body in admin and store-manager:
   `{ "subject": "...", "message": "..." }`
4. Store-manager avatar upload uses multipart field name `avatar`.
5. Customer special orders currently support either:
   - a plain `photo` string
   - or a real uploaded file when the frontend moves to multipart later
6. The backend already supports both cookie-based dashboard auth and bearer-token auth, but the frontend should still standardize on one style long-term.

## 4. Customer App Integration

### 4.1 Already aligned with live backend

These flows already match the backend API shape well enough to integrate now:

| Frontend area | Frontend file | Backend endpoint |
| --- | --- | --- |
| Login | `frontend/customer-guest/src/pages/LoginPage.jsx` | `POST /login` |
| Register | `frontend/customer-guest/src/pages/RegisterPage.jsx` | `POST /customers/register` |
| Shop listing | `frontend/customer-guest/src/pages/ShopPage.jsx` | `GET /customers/products` |
| Product details | `frontend/customer-guest/src/pages/ProductPage.jsx` | `POST /customers/products/details` |
| Add to cart | `frontend/customer-guest/src/pages/ProductPage.jsx` | `POST /customers/product-carts` |
| Wishlist add/list | `frontend/customer-guest/src/pages/ProductPage.jsx`, `WishlistPage.jsx` | `POST /customers/wish-lists`, `GET /customers/wish-lists` |
| Cart page | `frontend/customer-guest/src/pages/CartPage.jsx` | `GET /customers/carts/in-progres` |
| Cart quantity update | `frontend/customer-guest/src/pages/CartPage.jsx` | `POST /customers/product-carts/plus-one`, `POST /customers/product-carts/minus-one` |
| Cart remove line | `frontend/customer-guest/src/pages/CartPage.jsx` | `POST /customers/product-carts/delete` |
| Apply coupon | `frontend/customer-guest/src/pages/CartPage.jsx` | `POST /customers/carts/apply-coupon` |
| Addresses | `frontend/customer-guest/src/pages/AddressesPage.jsx`, `CheckoutPage.jsx` | `GET /customers/addresses`, `POST /customers/addresses`, `POST /customers/addresses/delete` |
| Stripe prepare payment | `frontend/customer-guest/src/pages/CheckoutPage.jsx` | `POST /customers/payments/create-intent` |
| My reviews | `frontend/customer-guest/src/pages/MyReviewsPage.jsx` | `GET /customers/my-reviews` |
| Submit review | `frontend/customer-guest/src/pages/ProductPage.jsx` | `POST /customers/products/{productId}/reviews` |
| Contact us | `frontend/customer-guest/src/pages/ContactPage.jsx` | `POST /customers/contact-us` |
| Special orders | `frontend/customer-guest/src/pages/CustomOrderPage.jsx` | `POST /customers/special-orders` |
| Visual search | `frontend/customer-guest/src/hooks/useVisualSearch.js` | `POST /visual-search`, `POST /visual-search/click` |
| Chatbot | `frontend/customer-guest/src/hooks/useChatbot.js` | `POST /chat`, `GET /chat/health` |

### 4.2 Backend endpoints available but not fully used by the current customer frontend

These endpoints already exist in the backend handoff and should replace or simplify current frontend work:

| Backend endpoint | Better frontend use |
| --- | --- |
| `GET /customers/account` | Replace the current account page fan-out into multiple count requests |
| `GET /customers/profile` | Load editable profile settings |
| `PUT /customers/profile` | Save account/profile edits |
| `PUT /customers/profile/password` | Save customer password changes |
| `GET /customers/cart-summary` | Drive navbar cart badge, mini cart, and checkout summary from one endpoint |
| `GET /customers/orders/latest` | Recent orders widget |
| `GET /customers/orders/{cart}` | Order details page |
| `GET /customers/orders/{cart}/tracking` | Tracking page |
| `POST /customers/checkout` | Legacy/manual checkout finalization path if needed outside Stripe webhook flow |
| `GET /customers/carts/rate-feedbacks` | Review-history and order-rating flows |
| `GET /customers/search` | Dedicated search page and autocomplete |
| `GET /customers/categories` | Homepage/nav categories |
| `GET /customers/categories/{category}/products` | Dedicated category pages |

### 4.3 Customer integration notes

1. `CheckoutPage.jsx` currently uses the Stripe flow centered on `POST /customers/payments/create-intent`.
   Order finalization then happens via `POST /webhooks/stripe`, not directly in the frontend.

2. `AccountPage.jsx` currently fetches counts from several endpoints separately.
   The backend now offers `GET /customers/account`, which is the cleaner integration target.

3. `CustomOrderPage.jsx` currently sends JSON with `photo` equal to the selected file name.
   That works with the backend handoff because special orders currently accept a plain `photo` string.
   A future improvement is to switch to real multipart file upload.

4. `ContactPage.jsx` already calls the correct endpoint: `POST /customers/contact-us`.
   The backend also supports optional `type` and `store_id` if the UI later needs them.

5. `MyReviewsPage.jsx` is aligned with the normalized backend shape:
   `data[]` with `product_name`, `rate`, `body`, and `created_at`.

6. The backend handoff says customer order history should be normalized for frontend use.
   If a local backend instance still returns nested `data.orders` from older code/examples, normalize it in the API layer and keep the UI reading a flat array.

## 5. Store-Manager Integration

### 5.1 Backend coverage already exists

The backend already provides a much larger store-manager API surface than the current frontend is using:

| Backend endpoint group | Purpose |
| --- | --- |
| `GET /store-manager/me` | Auth bootstrap for the dashboard app |
| `GET /store-manager/dashboard` | Dashboard home |
| `GET /store-manager/inventory` | Inventory page |
| `GET /store-manager/reports` and split `/reports/*` routes | Reports page |
| `GET/POST/PUT/DELETE /store-manager/products*` | Product management |
| `GET /store-manager/orders`, `GET /store-manager/orders/{order}`, `POST /store-manager/orders/{order}/status` | Order management |
| `GET /store-manager/reviews`, `POST /store-manager/reviews/{reviewId}/reply`, `POST /store-manager/reviews/{source}/{review}/status` | Review moderation and reply |
| `GET /store-manager/messages`, `POST /store-manager/messages/{kind}/{message}/status` | Store inbox |
| `GET /store-manager/notifications`, read routes | Notifications |
| `GET /store-manager/profile`, `PUT /store-manager/profile`, `POST /store-manager/profile/avatar`, `PUT /store-manager/profile/password` | Profile/settings |

### 5.2 What the current store-manager frontend already uses

| Frontend file | Current backend integration |
| --- | --- |
| `src/context/AuthContext.jsx` | `GET /store-manager/me` |
| `src/api/reports.js` + `src/pages/ReportsPage.jsx` | split reports endpoints under `/store-manager/reports/*` |
| `src/pages/ReviewsPage.jsx` | `POST /store-manager/reviews/{reviewId}/reply` |
| `src/pages/ProfilePage.jsx` | `POST /store-manager/profile/avatar` |

### 5.3 What is still frontend-side mock work

These pages still need to be switched from mock fixtures to the live backend routes above:

- `DashboardPage.jsx`
- `ProductsPage.jsx`
- `InventoryPage.jsx`
- `OrdersPage.jsx`
- `MessagesPage.jsx`
- `NotificationsPage.jsx`
- most of `ProfilePage.jsx` beyond avatar upload

### 5.4 Store-manager integration notes

1. Reports are already backend-ready, but the app will stay mock-backed unless:
   `VITE_REPORTS_USE_MOCK === 'false'`.

2. The backend is explicit that report routes are store-scoped server-side.
   The frontend must not send `store_id`.

3. Avatar upload is confirmed by the backend handoff to use multipart field `avatar`.
   The current `ProfilePage.jsx` implementation is correct on that point.

4. Dashboard auth can use either:
   - `Authorization: Bearer <token>`
   - or the `damascene_api_token` cookie from login

## 6. Admin Integration

### 6.1 Backend coverage already exists

The admin backend is much more complete than the current admin frontend integration:

| Backend endpoint group | Purpose |
| --- | --- |
| `GET /admin/dashboard` | Dashboard cards, recent orders, top products |
| `GET /admin/analytics` | Analytics page |
| `GET /admin/financials` | Finance page |
| full `/admin/users*` routes | User management |
| full `/admin/stores*` routes | Store management |
| full `/admin/products*` routes | Product management |
| `/admin/orders*` routes | Order management |
| `/admin/coupons*` routes | Coupons |
| `/admin/messages*` routes | Support inbox |
| `/admin/reviews*` routes | Reviews moderation and reply |
| `/admin/notifications*` routes | Notifications |
| `/admin/profile*` routes | Profile/settings |

### 6.2 What the current admin frontend already uses

| Frontend file | Current backend integration |
| --- | --- |
| `frontend/Admin-panel/src/pages/admin/ReviewsManagement.jsx` via `src/api/reviewsApi.js` | `POST /admin/reviews/{reviewId}/reply` |

### 6.3 What is still frontend-side mock work

These admin pages still render mostly from local mock data and should be connected to the backend routes already described in `api_backend_full.md`:

- `Dashboard.jsx`
- `Analytics.jsx`
- `FinancialManagement.jsx`
- `UserManagement.jsx`
- `StoresManagement.jsx`
- `ProductsManagement.jsx`
- `OrdersManagement.jsx`
- `CouponsManagement.jsx`
- `Messages.jsx`
- `Notifications.jsx`
- `ReviewsManagement.jsx` list and moderation actions beyond reply
- `AdminProfile.jsx`

## 7. Main Integration Gaps Now

The important gaps after reviewing the backend API handoff are mostly frontend integration gaps, not missing backend route gaps.

### 7.1 Auth is technically supported, but still inconsistent in the frontend

Backend status:

- bearer token supported
- dashboard auth cookie supported

Frontend status:

- customer app mostly uses bearer auth
- admin/store-manager pages mix cookie-style requests and bearer-style requests

Recommendation:

- standardize the frontend on one strategy per app, even though the backend supports both

### 7.2 Customer account/profile pages are under-integrated

Backend already has:

- `GET /customers/account`
- `GET /customers/profile`
- `PUT /customers/profile`
- `PUT /customers/profile/password`
- `GET /customers/cart-summary`
- `GET /customers/orders/{cart}`
- `GET /customers/orders/{cart}/tracking`

But the current customer UI still uses partial or placeholder implementations for several of those flows.

### 7.3 Admin and store-manager backends are ahead of the frontend

The backend already exposes real routes for:

- dashboards
- products
- orders
- messages
- notifications
- profiles

But many of the current React pages still use `mockData.js`.

### 7.4 One response-shape detail should be kept stable

The backend handoff explicitly notes that frontend-facing customer lists should be normalized:

- customer order history as a direct array
- customer reviews as a direct array

If older local backend code still returns nested wrappers like `data.orders`, normalize them in one place and keep the frontend contract stable.

## 8. Recommended Integration Order

1. Keep `api_backend_full.md` as the frontend-facing API contract.
2. Standardize auth usage in the frontend apps.
3. Finish customer account/profile/order-detail integration.
4. Switch store-manager reports to live mode by disabling report mocks.
5. Replace store-manager mock pages with the existing backend routes.
6. Replace admin mock pages with the existing backend routes.
7. Only after that, do quality-of-life cleanup such as:
   - using `GET /customers/account` instead of multiple count calls
   - switching custom orders from string-only photo data to true multipart upload
   - centralizing frontend API wrappers per app

## 9. Practical Summary

The backend API is already broad enough to support the full customer site and most of the admin/store-manager portals.

What still needs work is mostly:

- connecting the remaining React pages to the existing routes
- standardizing auth handling
- turning off frontend mock modes where live routes already exist
- keeping a stable normalized response shape for customer-facing pages

