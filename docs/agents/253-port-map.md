# Customer account port, #253

Read the [binding #250 approval and implementation instructions](https://github.com/ASalloum1/Damascene-Art/issues/250#issuecomment-7754207845) and [#253 confirmation](https://github.com/ASalloum1/Damascene-Art/issues/253#issuecomment-7754210818) first. Copy the components, markup and CSS as approved for all seven surfaces from [`prototype/250-customer-account` at `b8ba9f0315fd00c42149e05e90ba92bf5fd1aaff`](https://github.com/ASalloum1/Damascene-Art/tree/b8ba9f0315fd00c42149e05e90ba92bf5fd1aaff). Before reporting, diff every ported file against that commit. Cite the owner decision for each difference and remove any unjustified change.

T0 includes the backend changes from `2d93f520` (address PUT), `846a10b0` (order stage dates) and `49b9e861` (custom and wholesale stage dates). Complete missing API behavior and connect each page to real data. Keep `Prototype250Seeder`, the `?variant=` and `?header=` switcher, forced states and preview scripts out of production.

Paths below start in `frontend/customer-guest/src/`. Copy each listed page directory in full from `pages/prototype-250/` to `pages/customerAccount/`, preserving the relative imports. The six old entry files under `pages/` can re-export the approved components as default and under their existing named exports. Each entry replaces its old page and CSS module. API paths below follow `/api/customers/` through the existing customer session client.

| Group and route | Pinned files | Replaces | API |
| --- | --- | --- | --- |
| G1 · Header B on all storefront routes, including `/contact` | `prototype/header/` only `HeaderB.jsx`, `HeaderParts.jsx`, `HeaderDrawer.jsx`, `Header.module.css`, `headerHooks.js`, `headerCopy.js` | `components/Navbar.jsx`, its styles and `VisualSearchButton.jsx` with its CSS; Header B has its own image-search button, so all were removed (4d8b98f5). | App supplies session user, cart count and logout via GET `me`, GET `cart-summary`, POST `logout`. |
| G2 · B `/login` and `/register` | `login/` (LoginB, LoginForm, AuthNotice, AuthSplitFrame, InlayPattern, authCopy, useCustomerLogin and both stylesheets) and `register/` (RegisterB, registerFields, useCustomerRegister) | `LoginPage.jsx`, `RegisterPage.jsx` | POST `login`, POST `register`, GET `me`. Keep the customer CSRF bootstrap, remember flag and staff link. |
| G3 · B `/account` | `account/` (AccountB, CSS, accountCopy, useAccountData) | `AccountPage.jsx` | GET/PUT `profile`, PUT `profile/password`, GET `orders/latest`, `orders`, `wish-lists`, `reviews/mine`, `addresses`. |
| G3 · B `/addresses` | `addresses/` (AddressesB, CSS, AddressFields, addressesCopy, useAddresses, disintegrate) | `AddressesPage.jsx` | GET/POST `addresses`, PUT `addresses/{address}`, POST `addresses/delete` with `address_id`. |
| G4 · C `/wishlist` | `wishlist/` (WishlistC, CSS, wishlistCopy, useWishlistPage) | `WishlistPage.jsx` | GET `wish-lists`, DELETE `wish-lists/{rowId}` via `hooks/useWishlist.js`. |
| G4 · C `/orders`, `/orders/:id` | `orders/` (OrdersC, StatusProgress, ReturnRequest, their CSS modules, orderCopy, useOrders) | `MyOrdersPage.jsx` | GET `orders`, `orders/{cart}` with `tracking_steps`, GET `special-orders` with `stage_dates`, POST `orders/{cart}/return-requests`. Reuse StoreFeedbackRowSlot and GET `store-feedback/pending`, POST `store-feedback`. |

## Shared ownership

- **G1** owns `App.jsx` and shell copy. Port the HeaderB wiring with `session.user`, preserve staff isolation and remove customer session-state preference controls. Language, theme and sign-out belong in the account menu. **G2** owns both auth pages and their shared frame, with no page-level preference controls.
- **G3** owns the customer package manifest and lockfile for the pinned `gsap` and `@gsap/react` dependencies. Use Modal's `initialFocusRef` on the keep button.
- **G4** owns any further order route and route-test changes. Preserve T0's legacy redirects and update `tests/orders.e2e.ts` for inline stages. Show product names on all cards and details links only for regular orders.
- **T0** supplies `pages/customerAccount/{format.js,accountSurface.css}`, `components/Modal.jsx`, `pages/myOrders/{SentRequests.jsx,useSentRequests.js}` (RequestNotes and the live hook) and `router/storefrontRoutes.js`. Each group owns its local bilingual copy. Coordinate changes to shared files with the integrator. Keep digits 0–9, logical alignment, ADR 0039 direction and informational toasts (ADR 0034).
