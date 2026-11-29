# Backend Integration — Required API Contracts

This document is the implementation spec for the backend developer. It lists every endpoint the frontend now expects (or will expect once the frontend hand-off completes), with request/response shapes, auth requirements, where each is consumed, and what mock data exists today.

If you're triaging by priority, jump to the **[P1] Required for production** section first. The rest is incremental polish.

---

## 0. Conventions

- **Browser API transport:** relative `/api`, `/sanctum`, and `/storage` paths on the frontend origin. Local Vite proxies use the server-side `BACKEND_ORIGIN`; deployment gateways forward the same paths to Laravel. Direct cross-origin browser API requests are unsupported until a cookie/CSRF design is reviewed.
- **Browser authentication:** customer endpoints use the customer-scoped HttpOnly session cookie; admin and staff dashboards use the separate staff-scoped cookie. The shared clients include credentials, bootstrap the matching CSRF cookie, and send `X-XSRF-TOKEN` for mutations. Browser code must not issue or store Bearer credentials.
- **Device credentials:** scan personal-access tokens remain separate and are accepted only by explicitly authorized scan endpoints.
- **All responses** should be JSON. On error, return `{ message: '<arabic-friendly>', errors?: { [field]: [<msgs>] } }` with the appropriate 4xx/5xx status.
- **Arabic text:** the frontend already converts numerics to Arabic numerals at the display layer (`utils/formatters.js::toArabicNum`); send Latin numerics in JSON.
- **RTL:** the frontend handles direction. Backend strings should be plain UTF-8.

---

## 1. Store-Manager-Dashboard

### 1.1 Authentication & store context

The frontend reads `useAuth()`; authenticated requests use the staff cookie session. The remaining gap:

- **Store context** is hardcoded as `'المتجر الرئيسي'` at `pages/ProductsPage.jsx:43-47`. Backend derives the assigned store from the authenticated staff session; the frontend wiring should read it via `useAuth().user.storeName`.

No new endpoint; just contract clarification.

---

### 1.2 Notifications **[P1]**

Drives the bell badge in the Header AND the live count pill on the Sidebar Notifications nav item.

**`GET /api/store-manager/notifications`**

- Auth: required.
- Query params (optional): `?type=order|alert|message|financial|user&read=true|false&limit=N&offset=N`
- Response:
  ```json
  {
    "data": [
      {
        "id": "notif-1",
        "type": "order",          // one of: order|alert|message|financial|user
        "title": "طلب جديد",
        "description": "طلب من فاطمة الحموي بقيمة ٤٨٠ ل.س",
        "created_at": "2026-05-08T14:32:00Z",
        "read": false
      }
    ],
    "meta": {
      "unread_count": 6,
      "total": 24
    }
  }
  ```
- Consumed at: `pages/NotificationsPage.jsx` (full list), `App.jsx` (passes `notifications.unread_count` to `<Sidebar badgeCounts>` and `<Header>`).
- Mocked today at: `data/mockData.js::mockNotifications`.

**`POST /api/store-manager/notifications/:id/read`**

- Auth: required.
- Body: empty.
- Response: `{ data: { id, read: true } }` or `204`.
- Consumed at: `pages/NotificationsPage.jsx::markRead` (already wired to `notif.id`).

**`POST /api/store-manager/notifications/mark-all-read`**

- Auth: required.
- Response: `{ data: { updated: <count> } }` or `204`.
- Consumed at: `pages/NotificationsPage.jsx` ("Mark all read" button).

---

### 1.3 Messages **[P1]**

Drives the 2-pane Messages page (rebuilt cover-to-cover from the admin pattern in this session) AND the Sidebar Messages badge count.

**`GET /api/store-manager/messages`**

- Auth: required.
- Query params (optional): `?type=custom_order|inquiry|complaint|suggestion&unread=true|false`
- Response:
  ```json
  {
    "data": [
      {
        "id": "msg-1",
        "sender": "فاطمة الحموي",
        "subject": "استفسار عن طاولة موزاييك",
        "preview": "السلام عليكم، أردت الاستفسار...",
        "body": "<full message text>",
        "store": "المتجر الرئيسي",
        "type": "inquiry",        // custom_order|inquiry|complaint|suggestion
        "status": "new|in_progress|resolved",
        "urgent": false,
        "unread": true,
        "date": "2026-05-08T10:15:00Z"
      }
    ],
    "meta": { "unread_count": 3, "total": 18 }
  }
  ```
- Consumed at: `pages/MessagesPage.jsx` (the rebuilt 2-pane list+detail), `App.jsx` (Sidebar badge).
- Mocked today at: `data/mockData.js::mockMessages` (8 entries, admin shape — verified shape-correct).
- See also: `constants/statusMaps.js::messageStatusMap` for status→variant mapping.

**`POST /api/store-manager/messages/:id/reply`**

- Auth: required.
- Body: `{ "subject": "<string>", "message": "<string, ≥10 chars>" }`
- Response: `{ data: { id, replied_at, status: 'in_progress' } }` or `201`.
- Validation errors: `{ message, errors: { subject?: [...], message?: [...] } }` with `422`.
- Consumed at: `pages/MessagesPage.jsx::sendReply` (toast UI already wired for success/warning/error).

**`POST /api/store-manager/messages/:id/read`**

- Auth: required.
- Body: empty.
- Response: `{ data: { id, unread: false } }` or `204`.
- Consumed at: `pages/MessagesPage.jsx` (auto-mark-read on selection).

---

### 1.4 Orders **[P1]**

The audit found this surface working except the "new orders" count for the Sidebar badge.

**`GET /api/store-manager/orders` — already exists.** Verify the response includes a `status` field where `'جديد'` (new) signals fresh orders. The Sidebar badge derivation currently uses `mockOrders.filter(o => o.status === 'جديد').length` (see `App.jsx`); once the live endpoint is wired, swap the source.

Optional convenience endpoint (low priority):

**`GET /api/store-manager/orders/counts`**

- Response: `{ data: { new: 3, in_progress: 12, shipped: 8, completed: 145, cancelled: 2 } }`
- Lets the Sidebar avoid pulling the full list.

---

### 1.5 Products CRUD **[P1]**

Audit §4 flagged these gaps:

**`GET /api/store-manager/products/:id`** — fetch for edit (currently missing → edit page renders empty image grid at `ProductsPage.jsx:218-220`).

- Response: `{ data: { id, name, category, price, stock, images: [<url>], description, ... } }`

**`POST /api/store-manager/products`** — create (currently synthesizing `productId = Date.now()` at `ProductsPage.jsx:155-157`).

- Body: full product shape (multipart for images or 2-step: create then upload).
- Response: `{ data: { id: <real-id>, ... } }` with `201`.

**`PATCH /api/store-manager/products/:id`** — update.

**`DELETE /api/store-manager/products/:id`** — delete (verify if exists).

---

### 1.6 Inventory **[P1]**

The Inventory page now has a header badge that surfaces the alert count. Backend should expose:

**`GET /api/store-manager/inventory/alerts`**

- Auth: required.
- Response:
  ```json
  {
    "data": [
      {
        "id": "inv-1",
        "name": "مزهرية زجاج منفوخ",
        "category": "زجاج منفوخ",
        "stock": 0,
        "threshold": 5,
        "status": "نفد"             // "نفد" if stock===0, "منخفض" if stock<threshold
      }
    ],
    "meta": { "out_of_stock": 1, "low_stock": 2 }
  }
  ```
- Consumed at: `pages/InventoryPage.jsx` (page header badge + low-stock visual escalation).
- Mocked today at: `pages/InventoryPage.jsx::alertRows` (local literal — lift to `data/mockData.js` when wiring).

**`POST /api/store-manager/inventory/:id/replenish`**

- Auth: required.
- Body: `{ "quantity": <number>, "note"?: "<string>" }`
- Response: `{ data: { id, new_stock, request_id } }` or `201`.
- Consumed at: `pages/InventoryPage.jsx` "طلب تعبئة" Button (currently NOOP — `onClick={() => {}}`).

**`GET /api/store-manager/inventory/movements`** — recent movement log.

- Response shape: `{ data: [{ id, date, product, type, qty, actor }, ...] }` matching the `movementRows` literal at `InventoryPage.jsx:39-64`.

---

### 1.7 Reviews

Existing endpoint works but has weak error semantics:

**`POST /api/store-manager/reviews/:id/reply`** (exists)

- Audit P2: distinguish 401 (token expired) / 403 (forbidden) / 4xx (validation) / 5xx (server) — frontend currently shows generic "فشل إرسال الرد" toast. Backend should return:
  - `401` → frontend can redirect to login
  - `403` → toast "غير مصرح"
  - `422` → toast with field error
  - `5xx` → toast "حدث خطأ في الخادم"
- Consumed at: `pages/ReviewsPage.jsx::sendReply` (lines 96-107).

**Future:** approve / reject endpoints for the `<Button>` placeholders at `ReviewsPage.jsx:201-217` (currently `onClick={() => {}}`):

- **`POST /api/store-manager/reviews/:id/approve`** — body empty, response `{ data: { id, status: 'منشور' } }`
- **`POST /api/store-manager/reviews/:id/reject`** — body `{ reason?: string }`, response `{ data: { id, status: 'مرفوض' } }`

---

### 1.8 Profile

**`PATCH /api/store-manager/profile`**

- Auth: required.
- Body: `{ name?, email?, phone?, address? }`
- Response: `{ data: { ...user } }`
- Consumed at: `pages/ProfilePage.jsx` (form fields are wired but the save handler awaits this endpoint).

**`POST /api/store-manager/profile/avatar`**

- Auth: required.
- Body: `multipart/form-data` with `avatar` file.
- Response: `{ data: { avatar_url } }`
- Consumed at: `pages/ProfilePage.jsx:79-80` — the file picker is wired; the upload destination is `apiBaseUrl` only and needs the path confirmed.

**`POST /api/store-manager/profile/password`**

- Auth: required.
- Body: `{ current_password, new_password, new_password_confirmation }`
- Response: `{ data: { updated: true } }` or `204`.
- Validation: 422 with field errors.

---

### 1.9 Reports / KPIs

**`GET /api/store-manager/reports/kpis`** (exists)

The Reports page now renders trend deltas on the Revenue tile (Part B from this session). Other tiles (`ordersCount`, `avgOrderValue`, `avgRating`) need prior-period values to render trends. Augment the response shape:

- Current: `{ revenue, ordersCount, avgOrderValue, avgRating, salesTrend: [{ date, sales }] }`
- Required: `{ revenue, revenuePrev, ordersCount, ordersCountPrev, avgOrderValue, avgOrderValuePrev, avgRating, avgRatingPrev, salesTrend: [...] }`
- Consumed at: `pages/ReportsPage.jsx` KPI band.

The reports request remains scoped to the authenticated manager's assigned store. Its legacy `token` argument is ignored by the API client; it is not an authorization input. Store identity is derived by the backend from the session.

---

## 2. Customer-Guest

### 2.1 Authentication

Customer registration uses `POST /api/customers/register`; customer login uses `POST /api/customers/login`. Authenticated customer endpoints use the customer session cookie. Staff sign-in uses `POST /api/staff/login` and the staff session cookie.

### 2.2 Cart **[P1]**

**Existing endpoint typo:** `customer-guest/src/pages/CartPage.jsx:31` consumes `/api/customers/carts/in-progres` (single 's'). Verify whether this is an actual backend path or a frontend typo. If frontend typo, fix here; if backend typo, fix there.

**Non-RESTful delete:** `customer-guest/src/pages/CartPage.jsx:213-258` does `POST /api/customers/product-carts/delete` with body `{ id }`. Recommended migration to `DELETE /api/customers/product-carts/:id` (no body). Sibling endpoints (`/api/customers/addresses/delete`) follow the same anti-pattern; consider a coordinated REST-ification PR.

**Contract:** the cart fetch should return:
```json
{
  "data": {
    "id": "cart-id",
    "items": [
      {
        "id": "item-id",
        "product_id": "...",
        "name": "...",
        "image": "<url>",
        "price": 480,
        "quantity": 2
      }
    ],
    "total": 960
  }
}
```

### 2.3 Checkout **[P1]**

**`POST /api/customers/checkout/order`**

The Checkout page has a P1 bug at `CheckoutPage.jsx:85-88` — order summary is **hardcoded** to `products[0]` and `products[1]` from local mock data, ignoring the actual cart. This will mislead users at checkout. The frontend needs to:

1. Fetch the live cart (already does via the cart endpoint).
2. Submit the order against the live cart.

Required endpoint shape:
- Body: `{ payment_intent_id, shipping_address_id, items: [...] }`
- Response: `{ data: { order_id, status: 'pending', tracking_id } }`

### 2.4 Wishlist **[P1]**

The Wishlist page now has a Heart-toggle remove button under each card (Part B from this session). It runs **optimistic UI-only** today — the local list filters but no API is called. Required:

**`DELETE /api/customers/wish-lists/:id`** (preferred) or **`POST /api/customers/wish-lists/delete`** with body `{ id }` (matches sibling style).

- Auth: required.
- Response: `{ data: { id, removed: true } }` or `204`.
- Consumed at: `pages/WishlistPage.jsx` heart-toggle handler (marked `TODO(backend follow-up)` in source).

**`POST /api/customers/wish-lists`**

- Auth: required.
- Body: `{ product_id }`
- Response: `{ data: { id, product_id, added_at } }` with `201`.
- Consumed at: ProductPage "Add to wishlist" Button + ProductCard quick-action heart icon.

### 2.5 Account profile **[P1]**

The AccountPage profile form is a **static placeholder** today — four `<InputField>` elements at `AccountPage.jsx:152-155` with no `value`/`onChange` and a "حفظ التغييرات" Button with no `onClick`. Frontend integration + backend endpoints both pending.

**`GET /api/customers/me`** — fetch current customer profile.

- Response: `{ data: { id, name, email, phone, addresses: [...], created_at } }`

**`PATCH /api/customers/me`** — update profile.

- Body: any subset of `{ name, email, phone }`.
- Response: `{ data: { ...updated } }`.

**`POST /api/customers/me/password`** — change password.

- Body: `{ current_password, new_password, new_password_confirmation }`
- Response: `{ data: { updated: true } }` or `204`.

### 2.6 Orders & Reviews

**`GET /api/customers/orders/:id`** — order detail (currently the MyOrdersPage view-detail handler at `MyOrdersPage.jsx` is a TODO comment; route + page also unimplemented — this is a frontend follow-up too).

**`PATCH /api/customers/reviews/:id`** — edit review (`MyReviewsPage.jsx:133` TODO).

- Body: `{ rating, text }`.

**`DELETE /api/customers/reviews/:id`** — delete review (`MyReviewsPage.jsx:142` TODO; also blocked on ConfirmModal port to customer-guest).

### 2.7 Addresses

The deletion endpoint exists. Frontend is currently issuing `POST /api/customers/addresses/delete` immediately on click; orchestrator deferred adding a confirmation modal because customer-guest has no Modal/ConfirmModal atom yet. **No backend change needed** — but flag if your team wants to migrate to `DELETE /api/customers/addresses/:id` for REST hygiene.

### 2.8 Custom Order

**`POST /api/customers/custom-orders`** — verify validation. Frontend submits `parseInt(formData.budget, 10)` from a free-text field at `CustomOrderPage.jsx:166`; backend should validate the budget shape and return 422 with field errors when invalid.

### 2.9 Stripe / Payments

The Stripe `colorPrimary` literal was replaced with a runtime `getComputedStyle(:root, '--color-gold')` read in this session — purely frontend. No backend change.

### 2.10 SceneEditor / VisualSearch

- `SceneEditorPage.jsx:40-57` defines a `scrubResult` allowlist that documents an explicit privacy contract: only `id` and `image_url` are allowed through to render. Worth a backend-side test ensuring the API never sends extra fields by accident.
- `customer-guest/src/api/visualSearchApi.mock.js` exists — confirm it isn't accidentally imported in production paths.

---

## 3. Integration sequencing recommendation

Land in this order to unblock the most-visible features first:

1. **Notifications + Messages list endpoints** — unlocks Sidebar live nav badges (the most visible "new" affordance).
2. **Inventory alerts endpoint** — unlocks the Inventory header badge + low-stock visual escalation (the most visible "new" data signal).
3. **KPI prior-period augmentation** — unlocks the Reports trend deltas across all 4 tiles (currently only Revenue has a trend chip).
4. **Wishlist add/remove** — unlocks ProductCard heart toggle (currently optimistic-only).
5. **Profile PATCH + avatar POST + password POST** — unlocks the static placeholder forms.
6. **Products GET-by-id + POST + PATCH** — unblocks store-manager product CRUD.
7. **Customer Account profile GET/PATCH/password** — unlocks customer-guest AccountPage integration.
8. **Mark-read endpoints (Notifications + Messages)** — polish; optimistic UI works without them but they make the badge truly accurate after a refresh.
9. **Reviews approve/reject** — polish; current placeholders work.

---

## 4. Mock-mode

The frontend uses local mocks today (verified file inventory):

- Store-manager: `store-manager-dashboard/src/data/mockData.js` exports `mockNotifications`, `mockMessages` (added in this session, admin-shape), `mockOrders`, `mockProducts`, `mockReviews`.
- Customer-guest: scattered mocks; `customer-guest/src/api/visualSearchApi.mock.js` is the loudest example.

Mock-toggle entry point: `store-manager-dashboard/src/api/reportsApi.js::isMockMode`. As real endpoints land, extend the toggle to cover each one so the frontend can run fully-mocked in dev without backend.

---

## 5. Error-handling contract

Frontend pages standardize on these toast/error patterns. Please align:

- **401** → "يرجى تسجيل الدخول" + redirect to login (frontend already wired in some places; uniform handling in progress).
- **403** → "ليس لديك صلاحية".
- **404** → page-specific empty/not-found state.
- **422** → per-field error display via the upgraded `<InputField error="...">` (now available in customer-guest after this session). Response shape: `{ message, errors: { [field]: [<msg>] } }`.
- **5xx** → "حدث خطأ في الخادم".

The upgraded `<InputField>` and `<Button loading>` props now exist in customer-guest, so per-field validation feedback is wired-in waiting for shaped responses.

---

## 6. Cross-cutting items

- **Header `aria-label` static count** — `Header.jsx` hardcodes `aria-label="الإشعارات — ٣ إشعارات جديدة"`. After live counts wire, switch to `aria-label={\`الإشعارات — ${notificationCount} إشعارات جديدة\`}`.
- **Customer-guest Modal/ConfirmModal/Toast atoms** — currently absent. Required to land before cart-confirm, address-confirm, review-delete-confirm, and any toast-driven feedback on customer-guest. This is a frontend-foundation port from admin, not a backend item, but it gates several backend-facing UX flows.

---

## 7. Quick reference — endpoint table

| Method | Path | Purpose | Consumer file:line | Sev |
|---|---|---|---|---|
| GET | `/api/store-manager/notifications` | List + unread_count | NotificationsPage.jsx, App.jsx (sidebar) | P1 |
| POST | `/api/store-manager/notifications/:id/read` | Mark read | NotificationsPage.jsx | P2 |
| POST | `/api/store-manager/notifications/mark-all-read` | Mark all read | NotificationsPage.jsx | P2 |
| GET | `/api/store-manager/messages` | List + unread_count | MessagesPage.jsx, App.jsx (sidebar) | P1 |
| POST | `/api/store-manager/messages/:id/reply` | Send reply | MessagesPage.jsx::sendReply | P1 |
| POST | `/api/store-manager/messages/:id/read` | Mark read | MessagesPage.jsx | P2 |
| GET | `/api/store-manager/orders/counts` | Sidebar count | App.jsx | P3 |
| GET | `/api/store-manager/products/:id` | Edit fetch | ProductsPage.jsx:218 | P1 |
| POST | `/api/store-manager/products` | Create | ProductsPage.jsx:155 | P1 |
| PATCH | `/api/store-manager/products/:id` | Update | ProductsPage.jsx | P1 |
| GET | `/api/store-manager/inventory/alerts` | Low/out list | InventoryPage.jsx | P1 |
| GET | `/api/store-manager/inventory/movements` | Movement log | InventoryPage.jsx | P2 |
| POST | `/api/store-manager/inventory/:id/replenish` | Replenish | InventoryPage.jsx "طلب تعبئة" | P2 |
| POST | `/api/store-manager/reviews/:id/approve` | Approve review | ReviewsPage.jsx | P2 |
| POST | `/api/store-manager/reviews/:id/reject` | Reject review | ReviewsPage.jsx | P2 |
| PATCH | `/api/store-manager/profile` | Update | ProfilePage.jsx | P1 |
| POST | `/api/store-manager/profile/avatar` | Avatar upload | ProfilePage.jsx:79 | P2 |
| POST | `/api/store-manager/profile/password` | Change password | ProfilePage.jsx | P2 |
| GET | `/api/store-manager/reports/kpis` | Augment with prior-period | ReportsPage.jsx | P2 |
| DELETE | `/api/customers/wish-lists/:id` | Wishlist remove | WishlistPage.jsx | P1 |
| POST | `/api/customers/wish-lists` | Wishlist add | ProductPage.jsx, ProductCard.jsx | P1 |
| GET | `/api/customers/me` | Customer profile | AccountPage.jsx | P1 |
| PATCH | `/api/customers/me` | Update profile | AccountPage.jsx | P1 |
| POST | `/api/customers/me/password` | Change password | AccountPage.jsx | P1 |
| GET | `/api/customers/orders/:id` | Order detail | MyOrdersPage.jsx | P2 |
| PATCH | `/api/customers/reviews/:id` | Edit review | MyReviewsPage.jsx | P2 |
| DELETE | `/api/customers/reviews/:id` | Delete review | MyReviewsPage.jsx | P2 |
| (typo) | `/api/customers/carts/in-progres` | Verify spelling | CartPage.jsx:31 | P3 |
| DELETE | `/api/customers/product-carts/:id` | REST-ify cart delete | CartPage.jsx:213 | P3 |

---

**Companion documents in this folder:**
- `BACKEND_FOLLOWUPS.md` — every "not fixed this session" item with surface citations.
- `GAP_REPORT.md` — what the frontend session shipped (Part A).
- `ENHANCEMENT_LOG.md` — Part B improvements + admin-promotion candidates.
- `AUDIT_STORE_MANAGER.md` §4, `AUDIT_CUSTOMER_GUEST.md` §4 — the original audit findings that fed this doc.
