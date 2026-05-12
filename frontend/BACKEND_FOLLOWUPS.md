# BACKEND_FOLLOWUPS — Items NOT fixed this session

Each item is paste-into-PR-able. Tags: `[surface]` audit-or-plan source · `[type]` backend-bug or follow-up-scope · `[sev]` P1/P2/P3.

---

## Store-Manager-Dashboard

### Authentication / store context

- `store-manager-dashboard/src/pages/ProductsPage.jsx:43-47` — store hardcoded to `'المتجر الرئيسي'` ("when auth lands, read it from there"). The auth context already exists and is used at `ReportsPage.jsx:31` and `ProfilePage.jsx:6`. **[surface]** AUDIT_STORE_MANAGER §4 · **[type]** follow-up scope (wiring) · **[sev]** P2.

### Products CRUD

- `store-manager-dashboard/src/pages/ProductsPage.jsx:155-157` — synthesizes `productId = Date.now()` because no products POST endpoint exists. Real backend create needed. **[surface]** AUDIT_STORE_MANAGER §4 · **[type]** backend follow-up · **[sev]** P1.
- `store-manager-dashboard/src/pages/ProductsPage.jsx:218-220` — no `productsApi.get()` exists; the edit page renders empty image grid because no GET. Real product fetch needed. **[surface]** AUDIT_STORE_MANAGER §4 · **[type]** backend follow-up · **[sev]** P1.

### Reviews

- `store-manager-dashboard/src/pages/ReviewsPage.jsx:96-107` — POSTs to `/api/store-manager/reviews/{id}/reply` but no graceful 401/403 path; toast is generic "فشل إرسال الرد". The error path doesn't distinguish auth vs. network vs. validation. **[surface]** AUDIT_STORE_MANAGER §4 · **[type]** backend bug (error semantics) · **[sev]** P2.

### Messages

- `store-manager-dashboard/src/pages/MessagesPage.jsx` — entire surface is mock data; no API call. Needs `/api/store-manager/messages` GET + send-reply POST contracts. The 2-pane IA was rebuilt by E5-SM ready for live data. **[surface]** AUDIT_STORE_MANAGER §4 + PLAN_E5_SM A.3 (scope-safety guarantee #1) · **[type]** backend follow-up · **[sev]** P1.
- `store-manager-dashboard/src/pages/MessagesPage.jsx` — Messages live count blocked by page-local mock; PLAN_E2_SM PART B left `messages: 0` until the mock is lifted to `data/mockData.js`. Sidebar prop API (`badgeCounts.messages`) already accepts it. **[surface]** PLAN_E2_SM Risks #5 · **[type]** follow-up scope (mock-lift then backend wire) · **[sev]** P2.

### Notifications

- `store-manager-dashboard/src/pages/NotificationsPage.jsx` — uses `mockNotifications` only. No subscribe / mark-read endpoints invoked. **[surface]** AUDIT_STORE_MANAGER §4 · **[type]** backend follow-up · **[sev]** P2.

### Profile

- `store-manager-dashboard/src/pages/ProfilePage.jsx:79-80` — local file picker is wired but the upload destination URL/contract is `apiBaseUrl` only; confirm POST endpoint exists. **[surface]** AUDIT_STORE_MANAGER §4 · **[type]** backend follow-up · **[sev]** P2.

### Reports

- `store-manager-dashboard/src/pages/ReportsPage.jsx:282` — `storeId, token` are passed to `getReports`, but per the comment at the top of the file the backend "derives the store id from the bearer token". Either the prop is dead, or the backend isn't yet honoring its own contract. **[surface]** AUDIT_STORE_MANAGER §4 · **[type]** backend bug (contract drift) · **[sev]** P3.
- ReportsPage KPI band — only revenue tile gets a B.2 trend chip because `salesTrend` only carries `sales` per data point. Other tiles (`ordersCount`, `avgOrderValue`, `avgRating`) need prior-period values to render trends. Recommended: `getKpis` returns `{ revenue, revenuePrev, ordersCount, ordersCountPrev, avgOrderValue, avgOrderValuePrev, avgRating, avgRatingPrev }`. **[surface]** PLAN_E3_SM Risks #5 · **[type]** backend follow-up (additive contract) · **[sev]** P2.

### Mock-mode

- `store-manager-dashboard/src/data/mockData.js` — entire mock module wires every page. When any of the above lands, mock-mode toggle in `reportsApi.js:isMockMode` will need to extend to all pages. **[surface]** AUDIT_STORE_MANAGER §4 · **[type]** follow-up scope · **[sev]** P3.

### Header `aria-label` static count

- `store-manager-dashboard/src/components/Header.jsx` — bell `aria-label="الإشعارات — ٣ إشعارات جديدة"` hard-codes the count in Arabic numerals. After PART B wires live counts, switch to `aria-label={\`الإشعارات — ${notificationCount} إشعارات جديدة\`}`. **[surface]** PLAN_E2_SM Risks #6 · **[type]** follow-up scope · **[sev]** P3.

### Reviews / Inventory write actions

- `store-manager-dashboard/src/pages/InventoryPage.jsx` — `<Button onClick={() => {}}>طلب تعبئة</Button>` is a NOOP awaiting backend. `variant="info"` mapped to `primary` since `/ui/Button` has no info variant; flag in PR for review. **[surface]** PLAN_E3_SM A.3.5 · **[type]** backend follow-up · **[sev]** P2.

---

## Customer-Guest

### Cart

- `customer-guest/src/pages/CartPage.jsx:31` — endpoint path `/api/customers/carts/in-progres` (single 's' in "progres") — verify with backend; if intentional, keep; if a typo, fix. **[surface]** AUDIT_CUSTOMER_GUEST §4 · **[type]** backend bug (typo) · **[sev]** P3.
- `customer-guest/src/pages/CartPage.jsx:213-258` — DELETE is implemented as `POST /product-carts/delete` with body. Standard would be `DELETE /product-carts/:id`. **[surface]** AUDIT_CUSTOMER_GUEST §4 · **[type]** backend follow-up (REST hygiene) · **[sev]** P3.
- **CartPage destructive-confirm / undo-toast deferred** — Cart deletion remains immediate. Confirm-modal and undo-toast both dropped per orchestrator (Toast atom not shipped; ConfirmModal not ported). Needs Modal/ConfirmModal/Toast atoms ported to customer-guest before this can land. **[surface]** PLAN_E2_CG "Behavioral risks deferred" + QA "Deferred P1s" · **[type]** follow-up scope · **[sev]** P1.

### Checkout

- `customer-guest/src/pages/CheckoutPage.jsx:85-88` — order summary is **hardcoded** to `products[0]` and `products[1]` from local mock data, ignoring the actual cart contents fetched in CartPage. **Will mislead users at checkout.** Likely a mid-integration TODO. **[surface]** AUDIT_CUSTOMER_GUEST §4 · **[type]** backend integration follow-up · **[sev]** P1.
- `customer-guest/src/pages/CheckoutPage.jsx:80,79` — `paymentIntentId` state is held but never read (`eslint-disable no-unused-vars`). Plan or remove — current state is intent-without-implementation. **[surface]** AUDIT_CUSTOMER_GUEST §4 · **[type]** follow-up scope · **[sev]** P3.
- **Stripe `colorPrimary` runtime-read race** — `useEffect` reads `getComputedStyle(:root).getPropertyValue('--color-gold')` after mount. Mitigated, not eliminated: the fallback hex `'#C8A45A'` matches `tokens.css:8`, so even if the effect skips (SSR/test) Stripe renders correct gold. Failure mode: if a future engineer changes `--color-gold` and forgets to update the SSR fallback, Stripe renders stale gold until the effect fires. **[surface]** PLAN_E3_CG Risks #2 · **[type]** follow-up scope (sync invariant) · **[sev]** P3.

### Wishlist

- **WishlistPage heart-toggle endpoint missing** — Heart-filled remove button under each card is **optimistic UI-only** (filters the local list). No backend `wishlistApi.delete` endpoint exists in customer-guest. The DELETE-via-POST path was inferred from sibling endpoints (`/api/customers/addresses/delete`, `/api/customers/product-carts/delete`) but not wired. Marked with `TODO(backend follow-up)` in source. **[surface]** PLAN_E3_CG Orchestrator deviations + Risks #6 · **[type]** backend follow-up · **[sev]** P1.

### Account

- **AccountPage profile form is static placeholder** — Four `<InputField>` elements at jsx:152-155 have no `value`/`onChange`; the "حفظ التغييرات" Button (jsx:157) doesn't wire `onClick`. No state, no API, no integration. The audit did not flag this as a P1 because the page is in pre-integration state. **[surface]** PLAN_E3_CG Risks #8 · **[type]** backend follow-up + frontend integration · **[sev]** P1.
- `customer-guest/src/pages/MyOrdersPage.jsx` — `console.log` for "View order details for X" was replaced with TODO comment; the navigation target/route is unimplemented. Order-details route + page is a backend + new-page deliverable. **[surface]** PLAN_E3_CG Risks #9 · **[type]** follow-up scope · **[sev]** P2.
- `customer-guest/src/pages/MyReviewsPage.jsx:133,142` — Two `console.log` calls replaced with TODO comments: edit-review modal awaits review-edit endpoint; delete-review needs ConfirmModal + delete endpoint. **[surface]** PLAN_E3_CG A.6.b · **[type]** backend follow-up + atom port · **[sev]** P2.

### Addresses

- **AddressesPage destructive-confirm needs ConfirmModal** — `.deleteBtn` issues immediate `POST /api/customers/addresses/delete`. ConfirmModal not ported (orchestrator declined the foundation request). Needs Modal/ConfirmModal atoms ported to customer-guest. **[surface]** PLAN_E3_CG Orchestrator deviations + Risks #1 · **[type]** follow-up scope · **[sev]** P1.

### Custom Order

- `customer-guest/src/pages/CustomOrderPage.jsx:166` — `parseInt(formData.budget, 10)` on a free-text field; backend should validate. Out of E3 scope. **[surface]** PLAN_E3_CG A.8.c · **[type]** backend validation · **[sev]** P3.

### ProductCard semantic conversion

- **ProductCard `<a>` semantic conversion deferred** — `<article role="button" tabIndex={0}>` blocks middle-click "Open in new tab", `Cmd/Ctrl+click`, drag, browser-history, prefetch hints. Routing/URL contract needed before the conversion can land. TODO marker added in source. **[surface]** AUDIT_CUSTOMER_GUEST §2.4 row 4 + PLAN_E2_CG Risks #6 + QA "Deferred P1s" · **[type]** follow-up scope (routing decision + frontend conversion) · **[sev]** P2.

### Toast atom

- **Toast atom not shipped** — referenced by audit §2.7 row 6 (cart undo) and audit Part B. Cart undo path collapsed to immediate delete. Customer-guest needs Toast/ConfirmModal/Modal atoms ported from admin to enable: cart undo-toast, address confirm-modal, review delete confirm-modal, profile-save success toast, generic notification surface. **[surface]** PLAN_E2_CG Risks #4 + QA "Deferred P1s" · **[type]** follow-up scope (atom port) · **[sev]** P1.

### SceneEditor

- `customer-guest/src/pages/SceneEditor/SceneEditorPage.jsx:40-57` — `scrubResult` allowlist documents an explicit privacy contract with backend (only `id`, `image_url` allowed). Worth a backend-side test; if backend ever sends extra fields the dev console is the only place this is visible. **[surface]** AUDIT_CUSTOMER_GUEST §4 · **[type]** backend test follow-up · **[sev]** P3.
- `customer-guest/src/api/visualSearchApi.mock.js` exists — confirm it isn't accidentally imported in production paths. **[surface]** AUDIT_CUSTOMER_GUEST §4 · **[type]** verification · **[sev]** P3.

### Env / secrets

- `customer-guest/.env` — modified per `git status`. Confirm secrets are not being committed (Stripe pk should be public, but worth checking). **[surface]** AUDIT_CUSTOMER_GUEST §4 + PLAN_E1_CG NOT-touched · **[type]** ops verification · **[sev]** P2.

### Reduced-motion guards on legacy keyframes

- **Reduced-motion guard on shake keyframe in some places.** `LoginPage.module.css` and `RegisterPage.module.css` `@keyframes shake` is now wrapped (E3-CG added the guard). However, `customer-guest/src/components/InputField.module.css` has its own `@keyframes inputShake` already guarded (E1-CG A.5.b). `SceneEditor.module.css` reduced-motion block at `:462-466` only honors `.spinIcon`; future fade-ins added to that file would need to be added to the guard (PLAN_E4_CG A.11). **[surface]** PLAN_E3_CG Risks #7 + PLAN_E4_CG A.11 · **[type]** follow-up scope · **[sev]** P3.

---

## Cross-cutting

### Admin-panel `/ui/Button` lacks `:focus-visible`

- `Admin-panel/src/components/ui/Button.module.css` lacks `:focus-visible`. SHARED_COMPONENTS_REPORT verified: store-manager `/ui/Button.module.css` is byte-identical with admin and inherits the gap. Customer-guest's own Button does ship the rule (`customer-guest/src/components/Button.module.css:22-25`). Recommended fix: add `:focus-visible { outline: none; box-shadow: var(--glow-gold); }` to admin first, then re-mirror byte-for-byte to store-manager. Cannot be fixed unilaterally in SM (would break the byte-identical-with-admin contract). **[surface]** SHARED_COMPONENTS_REPORT Verdict follow-up #1 + QA "Open concerns" line 55 + PLAN_E4_SM Risks #1 · **[type]** follow-up scope (admin polish) · **[sev]** P2.

### Customer-guest Modal / ConfirmModal port

- Customer-guest has no `Modal.jsx` or `ConfirmModal.jsx`. Admin's at `Admin-panel/src/components/ui/{Modal,ConfirmModal}.{jsx,module.css}` (Modal 135 lines, ConfirmModal ~60 LOC, depends on Modal). Required for: cart-confirm, address-confirm, review-delete-confirm, custom-order success/error modals if ever needed. **[surface]** PLAN_E3_CG Risks #1 + SHARED_COMPONENTS_REPORT "Modal status" + Verdict follow-up #3 · **[type]** follow-up scope (atom port) · **[sev]** P1.

### Customer-guest Badge variant unification

- Customer-guest Badge has e-commerce-flavored variants (`primary/new/sale/success/warning/error/neutral`); admin has the broader vocabulary (`success/danger/warning/info/default/purple/gold` + `sm/md`). **[surface]** SHARED_COMPONENTS_REPORT Verdict follow-up #2 · **[type]** design decision (unify or accept divergence) · **[sev]** P3.

### Customer-guest font-weight tokens

- Customer-guest `tokens.css` lacks `--font-weight-{normal,medium,semibold,bold,black}`. 108 literal `font-weight` declarations across 46 files (TOKENS_GUARDIAN_REPORT.md:172-193). Adding the tokens unblocks a mechanical sweep. Store-manager has them (added by E1-SM); admin has them. **[surface]** PLAN_E1_CG Risks #3 + TOKENS_GUARDIAN §9, §12 + QA "Deferred P1s" · **[type]** follow-up scope (token addition + mechanical sweep) · **[sev]** P2.

### Customer-guest `transition: all`

- `customer-guest/src/components/CategoryCard.module.css:9` — single residual `transition: all var(--transition-base)`. CategoryCard wasn't in any plan's scope. Replace with explicit list. **[surface]** TOKENS_GUARDIAN_REPORT §"transition: all (P2)" + QA "Open concerns" line 115 · **[type]** follow-up scope · **[sev]** P3.

### Customer-guest absolute-positioned overlay RTL

- 4 absolute-positioned overlay properties use literal `left:` instead of `inset-inline-start:` (TOKENS_GUARDIAN_REPORT.md:218-225):
  - `customer-guest/src/styles/global.css:276` — `.top-progress { left: 0 }`
  - `customer-guest/src/styles/global.css:288` — `.top-progress::after { left: 0 }`
  - `customer-guest/src/components/Ornament.module.css:4` — `.ornament { left: 0 }`
  - `customer-guest/src/pages/VisualSearchPage.module.css:115` — `.toast { left: 50% }`
  Mechanical replacement to `inset-inline-start:` works for all four. **[surface]** TOKENS_GUARDIAN P2 #5 · **[type]** follow-up scope (RTL hygiene) · **[sev]** P2.

### Header page-title duplication (Store-Manager)

- Header still renders `<h1>` for the active page; pages also render their own `.pageTitle` — duplication (audit §2.12 row 4). Orchestrator reversed the removal during E2-SM. Future polish wave should pick one. **[surface]** PLAN_E2_SM A.4 + QA "Deferred P1s" · **[type]** follow-up scope (IA decision) · **[sev]** P3.

### MarketingScenePage / ThemeStrip token sweep (Store-Manager, Customer-Guest)

- `store-manager-dashboard/src/pages/MarketingScenePage.module.css` carries 21 raw hex + 43 raw rgba + 13 font-weight literals + 17 radius literals (tokens guardian P2 #2). The audit explicitly flagged this file as byte-identical with admin's and **out of scope for store-manager-only fixes** (AUDIT_STORE_MANAGER §1). No regression introduced; flagged for future shared-MarketingScene polish PR. **[surface]** TOKENS_GUARDIAN P2 #2/#3 + QA "Open concerns" line 56 · **[type]** follow-up scope · **[sev]** P2.
- `store-manager-dashboard/src/components/scene/ThemeStrip.module.css` — 6 raw hex + 24 raw rgba + 3 font-weight + 6 radius literals. Same shared-feature scope. **[surface]** TOKENS_GUARDIAN P2 #3 · **[type]** follow-up scope · **[sev]** P2.

### Store-Manager font-weight literals sweep

- 51 hardcoded `font-weight: …` literals across 22 store-manager files (tokens are defined and unused). Mechanical sweep candidate now that E1-SM shipped the tokens. **[surface]** TOKENS_GUARDIAN P2 #4 · **[type]** follow-up scope · **[sev]** P2.

### Store-Manager block-axis side-stripe inventory

- 10 inline-axis side-stripe (`border-inline-start/end: 3px–4px`) declarations remain in store-manager (Sidebar, Table, DataTable, Messages, Notifications, Reviews, Toast — TOKENS_GUARDIAN_REPORT.md:135-149). Several are deliberate (Sidebar active-nav accent mirrors admin; DataTable selected-row mirrors R5; Toast variant accent). Worth a design-system review to formalize which pattern is sanctioned. **[surface]** TOKENS_GUARDIAN P2 #1 · **[type]** design-system decision · **[sev]** P2.
