# Damascene API Backend Full Handoff

Frontend-facing API handoff for the Laravel backend in [backend/damascene-art-junior](/Users/yazanmaksoud/Damascene-junior-backend/backend/damascene-art-junior).

This file is written for integration work with the current customer site, admin panel, and store-manager dashboard. It is Postman-friendly and reflects the live code on `2026-05-06`.

## 1. Base URL

- Local API base: `http://127.0.0.1:8000/api`
- Postman variable form: `{{base_url}}`

Recommended Postman variables:

| Variable | Example |
| --- | --- |
| `base_url` | `http://127.0.0.1:8000/api` |
| `token` | `your-sanctum-token` |
| `customer_email` | `customer@example.com` |
| `customer_password` | `password123` |
| `admin_email` | `admin@example.com` |
| `admin_password` | `password123` |
| `store_manager_email` | `manager@example.com` |
| `store_manager_password` | `password123` |

## 2. Auth and Headers

JSON endpoints:

```http
Accept: application/json
Content-Type: application/json
```

Protected endpoints:

```http
Authorization: Bearer {{token}}
```

Important integration note:

- `POST /api/login` returns the bearer token in JSON.
- It also sets a cookie named `damascene_api_token`.
- This cookie exists because some dashboard/frontend calls currently use `credentials: include` instead of manually attaching the bearer token.
- Customer pages mainly use the bearer token from `localStorage`.
- Store-manager and admin panels can now work with either the bearer token or the login cookie.

## 3. Common Response Patterns

Typical success:

```json
{
  "message": "Human readable message",
  "data": {}
}
```

Validation error:

```json
{
  "message": "The given data was invalid.",
  "errors": {
    "field": [
      "Validation message"
    ]
  }
}
```

Chatbot errors intentionally use `detail`:

```json
{
  "detail": "Internal server error"
}
```

## 4. Quick Postman Flow

1. Register a customer with `POST {{base_url}}/customers/register`.
2. Log in with `POST {{base_url}}/login`.
3. Save `data.token` into `{{token}}`.
4. Call protected endpoints with `Authorization: Bearer {{token}}`.

## 5. High-Priority Live Integrations

### 5.1 Login

`POST /login`

Body:

```json
{
  "email": "manager@example.com",
  "password": "password123"
}
```

Success:

```json
{
  "message": "Logged in successfully.",
  "data": {
    "token": "1|sanctum-token",
    "token_type": "Bearer",
    "user": {
      "id": 2,
      "email": "manager@example.com",
      "type": "store_manager",
      "actor_type": "store-manager"
    }
  }
}
```

Frontend note:

- `user.type` is `store_manager` in the login response so the current customer-guest login page redirects correctly to the store dashboard.
- `user.actor_type` preserves the backend role slug.

### 5.2 Customer Payment Intent

`POST /customers/payments/create-intent`

Auth: customer

Body:

```json
{
  "shipping_speed": "normal",
  "secondary_phone": "0999555555",
  "address_id_or_label": 12,
  "order_notes": "Gift order"
}
```

Success:

```json
{
  "message": "Payment intent prepared successfully.",
  "data": {
    "client_secret": "pi_xxx_secret_yyy",
    "payment_intent_id": "pi_xxx",
    "amount": 15500,
    "currency": "usd"
  }
}
```

Integration note:

- This is the endpoint used by `frontend/customer-guest/src/pages/CheckoutPage.jsx`.
- `amount` is returned in minor units for Stripe.
- Order finalization happens from `POST /webhooks/stripe`, not from the frontend redirect.

### 5.3 Customer Orders

`GET /customers/orders`

Auth: customer

Success shape:

```json
{
  "message": "Orders retrieved successfully.",
  "data": [
    {
      "id": 15,
      "order_number": "ORD-20260506-0015",
      "status": "pending",
      "workflow_status": "new",
      "status_label": "جديد",
      "total": 175,
      "date": "2026-05-06T01:23:45.000000Z"
    }
  ]
}
```

Integration note:

- The customer frontend reads `data` as a flat array.
- `status` is frontend-friendly: `pending`, `shipped`, `delivered`, `cancelled`.
- `workflow_status` keeps the backend workflow key: `new`, `processing`, `completed`, etc.

### 5.4 Customer Reviews

`GET /customers/my-reviews`

Auth: customer

Success:

```json
{
  "message": "Reviews retrieved successfully.",
  "data": [
    {
      "id": 8,
      "product_id": 4,
      "product_name": "Damascus Vase",
      "rate": 5,
      "body": "تحفة فنية رائعة",
      "status": "published",
      "created_at": "2026-05-06T01:23:45.000000Z"
    }
  ]
}
```

`POST /customers/products/{productId}/reviews`

Auth: customer

Body:

```json
{
  "rate": 5,
  "feedback": "تحفة فنية رائعة وتغليف ممتاز للغاية"
}
```

Success:

```json
{
  "success": true,
  "review_id": 21,
  "message": "شكراً لك! سيتم نشر تقييمك بعد المراجعة"
}
```

### 5.5 Chatbot Proxy

`POST /chat`

Laravel proxies this to `AI_SERVICES_URL/chatbot/chat`. The browser should continue calling Laravel only.

Body:

```json
{
  "message": "أريد اقتراح هدية لغرفة الجلوس",
  "session_id": "session-123",
  "conversation_history": []
}
```

Success:

```json
{
  "response": "مرحباً! كيف يمكنني مساعدتك اليوم؟",
  "session_id": "session-123"
}
```

`GET /chat/health`

Laravel proxies this to `AI_SERVICES_URL/chatbot/health`.

Success:

```json
{
  "status": "ok",
  "kb_size": 20,
  "model": "gemini-3.1-pro"
}
```

Integration note:

- Validation and server errors use a top-level `detail` key because that is what the current chatbot frontend reads.

### 5.6 Visual Search

`POST /visual-search`

Laravel proxies this to `AI_SERVICES_URL/visual-search/api/v1/search` and adds `ngrok-skip-browser-warning: 1` automatically.

Body: multipart `file`, optional `page`, optional `per_page`

Service-available response:

```json
{
  "query_id": 14,
  "service_available": true,
  "results": [],
  "pagination": {
    "page": 1,
    "per_page": 10,
    "total_pages": 1,
    "total_results": 0
  },
  "message": "Visual search results retrieved successfully."
}
```

Service-unavailable response:

```json
{
  "query_id": 14,
  "service_available": false,
  "message": "خدمة البحث البصري غير متاحة حالياً. حاول مجدداً بعد قليل.",
  "results": [],
  "pagination": {
    "page": 1,
    "per_page": 10,
    "total_pages": 1,
    "total_results": 0
  }
}
```

`POST /visual-search/click`

Body:

```json
{
  "query_id": 14,
  "product_id": 4,
  "result_position": 1,
  "similarity_score": 0.87
}
```

Success:

```json
{
  "logged": true
}
```

### 5.7 Product Image APIs

Admin and store-manager dashboards now have mirrored gallery endpoints:

- `POST /admin/products/{product}/images`
- `PATCH /admin/products/{product}/images/{image}`
- `DELETE /admin/products/{product}/images/{image}`
- `POST /admin/products/{product}/images/reorder`
- `POST /admin/products/{product}/images/{image}/set-cover`
- `POST /store-manager/products/{product}/images`
- `PATCH /store-manager/products/{product}/images/{image}`
- `DELETE /store-manager/products/{product}/images/{image}`
- `POST /store-manager/products/{product}/images/reorder`
- `POST /store-manager/products/{product}/images/{image}/set-cover`

Upload body:

- multipart `images[]`
- `jpeg`, `jpg`, `png`, `webp`
- max `5 MB` per file

Metadata body:

```json
{
  "image_role": "detail",
  "alt_text_ar": "لقطة قريبة للنقش",
  "alt_text_en": "Close carved detail"
}
```

Reorder body:

```json
{
  "order": [
    { "id": 11, "sort_order": 0 },
    { "id": 12, "sort_order": 1 }
  ]
}
```

Image objects returned inside product payloads now include `image_role`, derived `is_cover`, alt text, file metadata, and embedding sync fields.

### 5.7 Store-Manager Bootstrap

`GET /store-manager/me`

Auth: store manager

Success:

```json
{
  "message": "Store manager profile retrieved successfully.",
  "data": {
    "id": 2,
    "fullName": "Store Manager",
    "email": "manager@example.com",
    "storeId": 1,
    "storeName": "Main Store",
    "avatarPath": "/storage/avatars/2-1715000000.png"
  }
}
```

### 5.8 Store-Manager Reports Fan-Out

All of these are `GET` and all are store-scoped on the backend:

- `/store-manager/reports/kpis`
- `/store-manager/reports/sales-trend`
- `/store-manager/reports/sales-by-category`
- `/store-manager/reports/geographic`
- `/store-manager/reports/customer-acquisition`
- `/store-manager/reports/products`
- `/store-manager/reports/customers`
- `/store-manager/reports/orders`

Important integration note:

- The frontend must not send `store_id`.
- The backend derives the store from the authenticated store-manager account.

### 5.9 Review Replies

`POST /store-manager/reviews/{reviewId}/reply`

`POST /admin/reviews/{reviewId}/reply`

Body:

```json
{
  "subject": "رد من الفن الدمشقي",
  "message": "نشكرك على تقييمك، ويسعدنا رضاك عن الطلب."
}
```

Success:

```json
{
  "success": true,
  "message": "تم إرسال الرد بنجاح"
}
```

### 5.10 Store-Manager Avatar Upload

`POST /store-manager/profile/avatar`

Body: multipart with `avatar`

Success:

```json
{
  "success": true,
  "avatar_url": "/storage/avatars/2-1715000000.png",
  "message": "تم تحديث الصورة الشخصية"
}
```

### 5.11 Stripe Webhook

`POST /webhooks/stripe`

Auth: none, verified by `Stripe-Signature`

Purpose:

- Marks `payments` rows as `succeeded`, `failed`, or `canceled`
- Converts the in-progress cart into an order when payment succeeds
- Updates stock and notifications

## 6. Complete Route Inventory

### 6.1 Shared and Public

| Method | Path | Auth | Frontend usage |
| --- | --- | --- | --- |
| `POST` | `/login` | none | Main login entry point for customer/admin/store-manager |
| `POST` | `/customers/register` | none | Customer register page |
| `POST` | `/chat` | none | Customer chatbot drawer send action |
| `GET` | `/chat/health` | none | Customer chatbot health probe |
| `POST` | `/visual-search` | none | Customer visual-search upload |
| `POST` | `/visual-search/click` | none | Customer visual-search click analytics |
| `POST` | `/webhooks/stripe` | none | Stripe webhook, backend-only |

### 6.2 Customer Public

| Method | Path | Auth | Frontend usage |
| --- | --- | --- | --- |
| `GET` | `/customers/categories` | none | Home categories, navbar browsing |
| `GET` | `/customers/products` | none | Shop page listing |
| `POST` | `/customers/products/details` | none | Product page initial load |
| `POST` | `/customers/products/by-category` | none | Legacy category product listing |
| `GET` | `/customers/search` | none | Search page |
| `GET` | `/customers/categories/{category}/products` | none | Dedicated category page |

### 6.3 Customer Protected

| Method | Path | Auth | Frontend usage |
| --- | --- | --- | --- |
| `GET` | `/customers/account` | customer | Account dashboard summary |
| `GET` | `/customers/profile` | customer | Profile page load |
| `PUT` | `/customers/profile` | customer | Profile page save |
| `PUT` | `/customers/profile/password` | customer | Password change |
| `GET` | `/customers/cart-summary` | customer | Cart badge and checkout summary |
| `GET` | `/customers/orders` | customer | Order history page |
| `GET` | `/customers/orders/latest` | customer | Recent orders widget |
| `GET` | `/customers/orders/{cart}` | customer | Order details |
| `GET` | `/customers/orders/{cart}/tracking` | customer | Tracking page |
| `GET` | `/customers/my-reviews` | customer | My Reviews page |
| `POST` | `/customers/products/{productId}/reviews` | customer | Product review submit |
| `POST` | `/customers/payments/create-intent` | customer | Stripe payment preparation |
| `POST` | `/customers/checkout` | customer | Legacy/manual checkout submit |
| `GET` | `/customers/carts/in-progres` | customer | Cart page |
| `GET` | `/customers/carts/rate-feedbacks` | customer | Reviews/ratings history |
| `POST` | `/customers/carts/apply-coupon` | customer | Cart coupon field |
| `GET` | `/customers/addresses` | customer | Address book, checkout selector |
| `POST` | `/customers/addresses` | customer | Add address |
| `POST` | `/customers/addresses/delete` | customer | Delete address |
| `GET` | `/customers/wish-lists` | customer | Wishlist page |
| `POST` | `/customers/wish-lists` | customer | Wishlist toggle |
| `POST` | `/customers/product-carts` | customer | Add to cart |
| `POST` | `/customers/product-carts/delete` | customer | Remove cart line |
| `POST` | `/customers/product-carts/plus-one` | customer | Increase cart quantity |
| `POST` | `/customers/product-carts/minus-one` | customer | Decrease cart quantity |
| `POST` | `/customers/contact-us` | customer | Contact page |
| `POST` | `/customers/special-orders` | customer | Custom order page |

### 6.4 Admin

| Method | Path | Auth | Frontend usage |
| --- | --- | --- | --- |
| `GET` | `/admin/tables` | none | Internal DB inspector |
| `POST` | `/admin/tables` | none | Internal DB helper |
| `POST` | `/admin/insert` | none | Internal DB helper |
| `POST` | `/admin/store-managers` | admin | Create store-manager account |
| `GET` | `/admin/dashboard` | admin | Dashboard home |
| `GET` | `/admin/analytics` | admin | Analytics page |
| `GET` | `/admin/financials` | admin | Financial page |
| `GET` | `/admin/users` | admin | User management list |
| `POST` | `/admin/users` | admin | Create user |
| `GET` | `/admin/users/{user}` | admin | User details |
| `PUT` | `/admin/users/{user}` | admin | Edit user |
| `POST` | `/admin/users/{user}/status` | admin | Toggle user status |
| `POST` | `/admin/users/{user}/reset-password` | admin | Reset user password |
| `GET` | `/admin/stores` | admin | Stores list |
| `POST` | `/admin/stores` | admin | Create store |
| `GET` | `/admin/stores/{store}` | admin | Store details |
| `PUT` | `/admin/stores/{store}` | admin | Edit store |
| `POST` | `/admin/stores/{store}/status` | admin | Toggle store status |
| `GET` | `/admin/products` | admin | Products management |
| `POST` | `/admin/products` | admin | Create product |
| `GET` | `/admin/products/{product}` | admin | Product details |
| `PUT` | `/admin/products/{product}` | admin | Edit product |
| `DELETE` | `/admin/products/{product}` | admin | Delete product |
| `POST` | `/admin/products/{product}/status` | admin | Toggle product status |
| `POST` | `/admin/products/{product}/images` | admin | Upload product gallery images |
| `PATCH` | `/admin/products/{product}/images/{image}` | admin | Update image role or alt text |
| `DELETE` | `/admin/products/{product}/images/{image}` | admin | Delete one gallery image |
| `POST` | `/admin/products/{product}/images/reorder` | admin | Reorder gallery images |
| `POST` | `/admin/products/{product}/images/{image}/set-cover` | admin | Promote one gallery image to cover |
| `GET` | `/admin/orders` | admin | Orders management |
| `GET` | `/admin/orders/{order}` | admin | Order details |
| `POST` | `/admin/orders/{order}/status` | admin | Order workflow |
| `GET` | `/admin/coupons` | admin | Coupons list |
| `POST` | `/admin/coupons` | admin | Create coupon |
| `PUT` | `/admin/coupons/{audience}/{coupon}` | admin | Edit coupon |
| `DELETE` | `/admin/coupons/{audience}/{coupon}` | admin | Delete coupon |
| `GET` | `/admin/messages` | admin | Support inbox |
| `POST` | `/admin/messages/{kind}/{message}/status` | admin | Reply/close support item |
| `GET` | `/admin/reviews` | admin | Reviews moderation |
| `POST` | `/admin/reviews/{reviewId}/reply` | admin | Reply to customer review |
| `POST` | `/admin/reviews/{source}/{review}/status` | admin | Publish/reject review |
| `GET` | `/admin/notifications` | admin | Notifications page |
| `POST` | `/admin/notifications/{notification}/read` | admin | Mark one notification read |
| `POST` | `/admin/notifications/read-all` | admin | Mark all notifications read |
| `GET` | `/admin/profile` | admin | Profile page load |
| `PUT` | `/admin/profile` | admin | Profile page save |
| `PUT` | `/admin/profile/password` | admin | Password change |

### 6.5 Store Manager

| Method | Path | Auth | Frontend usage |
| --- | --- | --- | --- |
| `GET` | `/store-manager/me` | store-manager | Dashboard auth bootstrap |
| `GET` | `/store-manager/dashboard` | store-manager | Dashboard home |
| `GET` | `/store-manager/inventory` | store-manager | Inventory page |
| `GET` | `/store-manager/reports` | store-manager | Legacy combined reports endpoint |
| `GET` | `/store-manager/reports/kpis` | store-manager | Reports KPI cards |
| `GET` | `/store-manager/reports/sales-trend` | store-manager | Reports line chart |
| `GET` | `/store-manager/reports/sales-by-category` | store-manager | Reports category chart |
| `GET` | `/store-manager/reports/geographic` | store-manager | Reports geographic chart |
| `GET` | `/store-manager/reports/customer-acquisition` | store-manager | Reports customer acquisition chart |
| `GET` | `/store-manager/reports/products` | store-manager | Reports products table |
| `GET` | `/store-manager/reports/customers` | store-manager | Reports customers table |
| `GET` | `/store-manager/reports/orders` | store-manager | Reports orders table |
| `GET` | `/store-manager/products` | store-manager | Products list |
| `POST` | `/store-manager/products` | store-manager | Create product |
| `GET` | `/store-manager/products/{product}` | store-manager | Product details |
| `PUT` | `/store-manager/products/{product}` | store-manager | Edit product |
| `DELETE` | `/store-manager/products/{product}` | store-manager | Delete product |
| `POST` | `/store-manager/products/{product}/status` | store-manager | Toggle product status |
| `POST` | `/store-manager/products/{product}/images` | store-manager | Upload gallery images for own store product |
| `PATCH` | `/store-manager/products/{product}/images/{image}` | store-manager | Update image role or alt text |
| `DELETE` | `/store-manager/products/{product}/images/{image}` | store-manager | Delete one gallery image |
| `POST` | `/store-manager/products/{product}/images/reorder` | store-manager | Reorder gallery images |
| `POST` | `/store-manager/products/{product}/images/{image}/set-cover` | store-manager | Promote one gallery image to cover |
| `GET` | `/store-manager/orders` | store-manager | Orders list |
| `GET` | `/store-manager/orders/{order}` | store-manager | Order details |
| `POST` | `/store-manager/orders/{order}/status` | store-manager | Order workflow |
| `GET` | `/store-manager/reviews` | store-manager | Reviews page |
| `POST` | `/store-manager/reviews/{reviewId}/reply` | store-manager | Reply to customer review |
| `POST` | `/store-manager/reviews/{source}/{review}/status` | store-manager | Publish/reject review |
| `GET` | `/store-manager/messages` | store-manager | Store inbox |
| `POST` | `/store-manager/messages/{kind}/{message}/status` | store-manager | Reply/close message |
| `GET` | `/store-manager/notifications` | store-manager | Notifications |
| `POST` | `/store-manager/notifications/{notification}/read` | store-manager | Mark one notification read |
| `POST` | `/store-manager/notifications/read-all` | store-manager | Mark all notifications read |
| `GET` | `/store-manager/profile` | store-manager | Profile page load |
| `PUT` | `/store-manager/profile` | store-manager | Profile page save |
| `POST` | `/store-manager/profile/avatar` | store-manager | Avatar upload |
| `PUT` | `/store-manager/profile/password` | store-manager | Password change |

## 7. Notes for Frontend Teams

- Customer order history now returns `data` as a direct array, not `data.orders`.
- Customer reviews now return `data` as a direct array, not `data.reviews`.
- The login response includes both `type` and `actor_type`.
- The dashboards can authenticate with either `Authorization: Bearer <token>` or the `damascene_api_token` cookie set by login.
- Store-manager reports are fully split into dedicated endpoints and are store-scoped server-side.
- Stripe checkout is now a two-step flow:
  - frontend calls `POST /customers/payments/create-intent`
  - Stripe calls `POST /webhooks/stripe`
- Chatbot and visual-search endpoints are safe to integrate now. Both degrade gracefully if the downstream service is unavailable.
- Chatbot and visual-search use the single `AI_SERVICES_URL` gateway. Frontend keeps calling Laravel at `/api/chat` and `/api/visual-search`.
- Product image uploads queue visual-search indexing in the background, and image deletion queues de-indexing.
