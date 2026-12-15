# #243 customer lane: storefront messages, cart and return copy

Branch `fix/243-customer`, from `c7fc8fc6` (sandbox `39e9ad5f` plus the shared
helper `frontend/shared/apiErrorMessages.mjs`). The regression tests were
committed first, in `198e4001`, and seen failing in run R1 before any fix.
Two tests came later, each seen failing with the code broken on purpose
before it was restored: the no-coupon backend test (`7539afbd`) and the
helper unit test (`dd1d7a24`). Each fix has its own commit. Paths below are relative to
`frontend/customer-guest/` unless they start with `backend/`.

## Items

| Id | Checkbox in #243 | Regression test | Failure seen before the fix | Fix commit | Passing run | Notes and decisions |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | Customer: English server messages (cart, register, contact, addresses, checkout, return request) | `tests/cart.e2e.ts:212`, `tests/register.e2e.ts:7`, `tests/account.e2e.ts:221`, `tests/checkout.e2e.ts:174`, `tests/orders.e2e.ts:63`, `tests/customer-support.e2e.ts:563`, `tests/wishlist.e2e.ts:363`, `tests/custom-order.e2e.ts:34`; helper: `tests/customer-api-errors.test.mjs` | R1: cart showed «خطأ: Coupon not found for your account.» and «Unable to retrieve cart right now.», and no Arabic text for a gone line (6 soft failures); register alert «Validation failed.»; address and checkout forms «Validation failed.»; return alert «This order already has an open return request.»; support alert «Service Unavailable»; wishlist «Unable to retrieve wish lists right now.»; custom order alert «Failed to fetch». Helper test, with the helper broken on purpose (returns `serverMessage`, ignores `en`): actual «Product cart row not found for your in progress cart.», actual Arabic where English was expected | `024851cf` | G1; `node --test tests/customer-api-errors.test.mjs`: 4 pass | Root fix in `src/utils/customerApi.js`: `readCustomerResponse` throws `createApiError(status, body, copy)`, `customerErrorMessage` picks the copy or the connection text (fetch `TypeError` = status 0). `src/api/customerSupportApi.js` `readEnvelope` uses it with per-call Arabic and English copy. Pages with English copy (register, contact, custom order) follow the page language; cart, addresses, checkout, orders and wishlist have no English copy yet and pass `lang: 'ar'` so the page stays in one language. Register checks the email format before sending, so a refused `email` means the address is taken. Tracking and account pages show no server text: checked, no change. The coupon note now takes an explicit variant instead of looking for «خطأ» in the text |
| A2 | Cart: line price uses `current_unit_price` | `tests/cart.e2e.ts:174` | R1: `getByText("السعر: 60 $")` no node; the line showed «السعر: 80 $» while the summary showed «60.00 $ ×1 = 60.00 $» | `a837eead` | G1 | One `currentUnitPrice(item)` feeds the line and the summary. The raw number format of the line is kept |
| A3 | Failed address delete keeps the list and shows the error in the dialog | `tests/account.e2e.ts:198` | R1: dialog had no error; the list was replaced by «Address not found for your account.» | `9f3d89a7` | G1 | `ConfirmModal` takes an `error` prop (`role="alert"`, error tokens); «إلغاء» closes the dialog and clears it. The cart's remove dialog uses the same prop |
| A4 | Cart coupon stays shown after applying and can be removed | `tests/cart.e2e.ts:254`; `backend/tests/Feature/customers/ApplyCouponToCartTest.php` (`test_customer_can_remove_the_applied_coupon`, `test_remove_coupon_without_an_in_progress_cart_answers_not_found`, `test_remove_coupon_leaves_a_cart_without_a_coupon_as_it_is`, `test_remove_coupon_route_requires_authentication`) | R1: «كود الخصم المطبّق: WELCOME10» no node after the success note went. Laravel, before the route: «Expected response status code [200] but received 404.», «Failed asserting that two strings are equal.», «Expected response status code [401] but received 404.». No-coupon test, with the guard broken on purpose: «Failed asserting that 1 is identical to 0.» | `7539afbd` (route), `fa6da8aa` (cart) | G1; `vendor/bin/phpunit tests/Feature/customers/ApplyCouponToCartTest.php`: 11 tests, 71 assertions OK; `tests/Feature/Api/RequestFailureCompatibilityTest.php`: 82 tests OK | New `POST /api/customers/carts/remove-coupon` (`routes/Customers.php`, `CartController::removeCoupon`, `CartService::removeCoupon`, failure-site fixture, `docs/api.md`). It clears the coupon, prices the cart again and advances `pricing_revision`, so a price review approved with the coupon no longer holds; a cart with no coupon stays as it is. The cart summary shows «كود الخصم المطبّق: <code>» from the server's cart, with «إزالة». **Needs owner design approval (prototype)**: the applied-coupon row is new layout |
| A5 | Cart survives an empty `item.product` (verify) | `tests/cart.e2e.ts:186` | R1: the cart page crashed, `TypeError: Cannot read properties of null (reading 'image') at CartPage.jsx:473`; no line rendered | `8f8ac0c0` | G1 | Not "verified": it was a real crash, now fixed. The line reads the product optionally and is named «منتج غير متوفر», so it can still be removed. The test's price assertion also relies on A2 |
| A6 | Cart images go through `resolveImageUrl` (verify) | `tests/cart.e2e.ts:198` | R1: `src` was `http://backend.invalid/storage/wooden-box.jpg`, expected `/storage/wooden-box.jpg` | `7a35ebb1` | G1 | Not "verified": the cart used `product.image` as given. Now fixed |
| A7 | Return section copy says «المنتجات», not «القطع» | `tests/orders.e2e.ts:81` | R1: the return region contained «اختر القطع التي ترغب بمراجعتها… القطعة ١ من الطلب» | `fda6c40c` | G1 | Return section: intro, legend, unit lines, status words (masculine), accessible names. Same rename elsewhere in customer copy, each listed below. The custom order description label became «وصف المنتج المطلوب», and the four tests that use it follow |

### A7: other customer copy renamed

| File | Before | After |
| --- | --- | --- |
| `src/pages/CartPage.jsx` | لم تُضف أي قطعة بعد إلى سلتك. / إزالة هذه القطعة من السلة؟ | لم تُضف أي منتج بعد إلى سلتك. / إزالة هذا المنتج من السلة؟ |
| `src/pages/CheckoutPage.jsx` | مثلاً: قطعة هدية… / لكل قطعة في الملخص | مثلاً: هدية… / لكل منتج في الملخص |
| `src/pages/SearchPage.jsx` | ابحث باسم القطعة… / اكتب اسم قطعة… / لا توجد قطع تطابق… | ابحث باسم المنتج… / اكتب اسم منتج… / لا توجد منتجات تطابق… |
| `src/pages/ShopPage.jsx` | لا تطابق أي قطعة هذه الفلاتر… / اكتشف كل قطع الفن الدمشقي الأصيل | لا يطابق أي منتج هذه الفلاتر… / اكتشف كل منتجات الفن الدمشقي الأصيل |
| `src/pages/CategoryPage.jsx` | قطع من … / لتتصفّح قطعه / لم تُضف قطع إلى هذا التصنيف بعد | منتجات من … / لتتصفّح منتجاته / لم تُضف منتجات إلى هذا التصنيف بعد |
| `src/pages/CustomOrderPage.jsx` | صمّم قطعتك الفنية الخاصة / هل تريد قطعة فنية… / وصف القطعة المطلوبة | صمّم منتجك الفني الخاص / هل تريد منتجاً فنياً… / وصف المنتج المطلوب |
| `src/pages/LoginPage.jsx` | لطلب قطعة مخصّصة | لطلب منتج مخصّص |
| `src/pages/FAQPage.jsx` | كل قطعة فريدة ومميزة / القطع الحساسة / وصول القطع سليمة / طلب قطعة بمقاس… | كل منتج فريد ومميز / المنتجات الحساسة / وصول المنتجات سليمة / طلب منتج بمقاس… |
| `src/pages/AboutPage.jsx` | تقديم قطع فنية دمشقية | تقديم منتجات فنية دمشقية |
| `src/pages/ReturnPolicyPage.jsx` | القطع المصنوعة حسب الطلب | المنتجات المصنوعة حسب الطلب |
| `src/pages/SceneEditor/sceneEditorCopy.js` | يحوّل قطعتك إلى مشهد فني | يحوّل منتجك إلى مشهد فني |
| `src/components/Footer.jsx` | من خلال قطع فنية أصيلة | من خلال منتجات فنية أصيلة |
| `src/components/chatbot/chatbotCopy.js` | اختيار القطعة المناسبة… العناية بالقطع / اقترح لي قطعة هادئة… | اختيار المنتج المناسب… العناية بالمنتجات / اقترح لي منتجاً هادئاً… |
| `index.html` (description) | الفن الدمشقي — قطع فنية أصيلة | الفن الدمشقي، منتجات فنية أصيلة |

Left as is: `src/api/chatbotApi.mock.js:60` («أي قطعة»), a development mock used only with `VITE_CHATBOT_USE_MOCK`.

## Runs

All E2E runs ran from `frontend/customer-guest`, behind
`flock ~/.cache/damascene-art/e2e.lock timeout 45m`, with a fresh
`E2E_DATABASE_PATH=/tmp/damascene-243-customer-<ns>.sqlite`, `--retries 0`
and `--action-timeout 10000`. Only exact steps; no live model calls.

- **R1 (before the fixes, at `198e4001`'s tests on `c7fc8fc6` code)**:
  `npx e2e run tests/cart.e2e.ts:174 tests/cart.e2e.ts:186 tests/cart.e2e.ts:198 tests/cart.e2e.ts:212 tests/cart.e2e.ts:254 tests/account.e2e.ts:198 tests/account.e2e.ts:221 tests/checkout.e2e.ts:174 tests/orders.e2e.ts:63 tests/orders.e2e.ts:81 tests/register.e2e.ts:7 tests/customer-support.e2e.ts:563 tests/wishlist.e2e.ts:363 tests/custom-order.e2e.ts:34 --output .e2e/runs/243-customer-red1`:
  14 failed, 1 passed (the session setup), each on an assertion about the
  behaviour (trace pages read for every failure).
- **G1 (after the fixes)**: same command form, run 01a261f6, the 14 new tests plus the existing
  tests that cover the changed pages (`tests/cart.e2e.ts:10`, `:64`;
  `tests/checkout.e2e.ts:13`, `:123`; `tests/account.e2e.ts:48`, `:83`;
  `tests/orders.e2e.ts:12`; `tests/custom-order.e2e.ts:8`;
  `tests/real-size-uploads.e2e.ts:53`, `:60`, `:92`;
  `tests/scene-handoff.e2e.ts:85`, `:399`;
  `tests/scene-previous-generations.e2e.ts:138`;
  `tests/customer-support.e2e.ts:527`; `tests/wishlist.e2e.ts:10`),
  `--output .e2e/runs/243-customer-green1`: 31 passed, 0 failed (session
  setup included), 1 min 50 s, `modelTokens: 0`.

## Other checks

- `npm run lint` in `frontend/customer-guest`: 0 errors, 3 warnings, all in
  files this lane did not touch (`src/api/visualSearchApi.mock.js:148`,
  `src/pages/SceneEditor/SceneEditorPage.jsx:59`, `:236`).
- `composer lint` in `backend`: pass.
- `php artisan test` reads `backend/.env`, which this worktree does not have,
  so the Laravel tests ran through `vendor/bin/phpunit` with a temporary
  `APP_KEY` in the environment.

- Every `tests/*.test.mjs` file of the app, one `node --test` each: 27 pass,
  0 fail (`scene-editor-copy.test.mjs` included, after A7's edit).

## Seen while checking, not changed

- Other places that read a server `message` show fixed copy, not the server
  text: `TrackingPage.jsx:24`, `CheckoutPage.jsx:154` and `:216` (quote and
  address load), `ProductPage.jsx:78`, `visualSearchApi.js:61` (the hook
  shows a classified kind), `customerEcho.js:21` (channel auth, not shown).
  `ChatbotMessageBubble.jsx:120` shows `message.error.message`, which
  `useChatbot.js` sets from its own constants. `AccountPage.jsx:319` only
  tests the text. `StripeCheckout.jsx:28` shows Stripe.js's own message.

- `src/pages/SceneEditor/sceneEditorCopy.js:106` shows the scene service's
  own Arabic `message_text` for a validation failure in Arabic mode. It is
  Arabic, by design, but it is server text; owner to decide whether it stays.
- The shared helper's `byField` patterns cannot name nested fields such as
  `items.0.unit_ordinal`: a pattern matches only when it ends in `.*` and the
  rest of the field is a number, so `items.*` and `items.*.unit_ordinal` both
  miss it (checked with `node`). The return request falls back to its 422
  status text. A helper change for the owner of
  `frontend/shared/apiErrorMessages.mjs`: let `*` stand for one numeric
  segment anywhere in the pattern.

## Open for the owner

- **English mode on Arabic-only pages.** The brief asks for English copy in
  English mode. Cart, addresses, checkout, My Orders and wishlist have no
  English copy at all yet, so their error texts stay Arabic (`lang: 'ar'`)
  and the page stays in one language. Register, contact and custom order
  follow the page language. This brief line is not met for the five pages.
- **Applied-coupon row** on the cart: new layout, needs owner design
  approval (prototype).
- **Remove-coupon route** chosen as `POST /api/customers/carts/remove-coupon`,
  matching `carts/apply-coupon`; the alternative was `DELETE`.
- **Cart remove error** now shows in the confirm dialog, as the address
  delete does; before, it showed for 3 s under the cart.
- **Register** checks the email format before sending, so the server's
  refused `email` field can say «مسجّل مسبقاً».
- **A7 reach**: the rename also covers marketing copy (footer, about, FAQ,
  return policy, chatbot welcome, page description).

## Not verified

- No one looked at the new coupon row or the dialog error on screen;
  `toBeVisible` also passes at `opacity: 0`. No visual comparison was made.
- The full customer E2E suite, `vite build` and the full Laravel suite were
  not run by this lane.
- `customerErrorMessage` treats any `TypeError` as a failed connection, so
  a success body the page cannot read would say «تعذّر الاتصال بالخادم».
  The unit test covers a fetch `TypeError` and a plain `Error` only.
