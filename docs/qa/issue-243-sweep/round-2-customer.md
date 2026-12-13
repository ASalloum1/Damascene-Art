# #243 round 2, customer lane: registration messages, Toast action, registration rate limit

Branch `fix/243-r2-customer`, from `027fc913` (PR #267 head plus the latest
sandbox). Owner decisions: 16.4 and Q52 in
`~/.local/share/damascene-art/owner-decisions-2026-12-11.md`; the brief and the
file agree. Paths are relative to `frontend/customer-guest/` unless they start
with `backend/` or `docs/`.

## Items

| Item | Test(s) | Failure seen before the fix | Fix commit | Passing run | Notes |
| --- | --- | --- | --- | --- | --- |
| 1. Too long email gets its own message (16.4) | `backend/tests/Feature/Auth/CustomerRegisterTest.php` (`test_a_taken_email_answers_the_taken_code`, `test_an_email_over_the_length_rule_answers_too_long_even_when_also_malformed`, `test_a_malformed_email_answers_invalid_and_other_fields_carry_their_own_codes`); `tests/register.e2e.ts` «a too long or invalid email is named under the field…» | Laravel: «Failed asserting that null is identical to Array» ×3 (no `error_codes`). E2E red run R1: no node for «البريد الإلكتروني أطول من المسموح.» | `ba2ac378` (server), `f008dcfc` (page), `112cb524` (test sends 4 real requests) | Laravel: 6/6; E2E G1, G2, full suite 2 | The 422 body carries `error_codes` (one code per field: `required`, `too_long`, `too_short`, `invalid`, `mismatch`, `taken`), documented in `docs/api.md`. Precedence is explicit: `too_long` wins over `invalid` (an over-long malformed address gives `Email` and `Max` at once; checked with the validator). The page reads `err.body.error_codes.email`; no English text matching, no 255 in the client. Copy: «البريد الإلكتروني أطول من المسموح.» / "This email is too long."; «أدخل بريداً إلكترونياً صحيحاً.» / "Enter a valid email address." The page's own format check (added by #267) now shows under the field too |
| 2. Taken email: Toast plus field mark (Q52) | `tests/register.e2e.ts` «a taken email shows a Toast with sign-in for about 8 seconds and a field mark that stays» | R1: no node for the Toast's «تسجيل الدخول» button (the message was an in-page alert) | `a436c924` (Toast port), `f008dcfc` | G1, G2, full suite 2 | Toast: «هذا البريد الإلكتروني مسجّل مسبقاً، سجّل الدخول أو استخدم بريداً آخر.» / "This email is already registered. Sign in or use another email.", 8000 ms, close button («إغلاق الإشعار» / "Close"), action «تسجيل الدخول» / "Sign in" that opens `/login`. The test checks it is still up after 5.5 s (red on the 4 s default) and gone by about 8 s, with the mark still there. Field mark «مسجّل مسبقاً» / "Already registered" (red border, `aria-invalid`), kept as a code so it follows the language switch, cleared when the email changes. Ported from `13cf6bad:frontend/customer-guest/src/components/Toast.jsx` as is: `action` (button that runs and closes), `dismissLabel`, `lang`/`dir`, and the `.actionBtn` styles. Not ported: `placement`, `sticky`, `dismissToast`, the returned id. One addition: the countdown bar takes the toast's duration (`--toast-duration`), since an 8 s toast with the fixed 4 s bar looked finished halfway |
| 3. Rate limit on `customers/register` | `backend/tests/Feature/Auth/CustomerRegisterThrottleTest.php` (4 tests); `backend/tests/Feature/Api/RequestFailureCompatibilityTest.php` `test_register_rate_limit_keeps_its_public_response`; `tests/register.e2e.ts` «too many attempts and server failures are Toasts» | Laravel, before the limiter: «Failed asserting that null is identical to 10.», «Expected response status code [429] but received 422.» ×3. Compatibility test with the route's throttle removed on purpose: «Expected response status code [429] but received 422.» E2E R1: no Toast | `81959135` (limiter), `f008dcfc` (Toast), `46c3a4f8` (Retry-After checked for presence, not its seconds) | Laravel 5/5, full backend at `dcfa6a2b`; G1, G2, full suite 2; default-path check | See "Rate limit numbers" below. The fixture `request-failure-sites.json` has no field for middleware or status, so the 429 got its own compatibility test instead of a fixture row; the register row still passes (each data set sends one request) |
| 4. Error display rule on the displays #267 added or changed | listed per display below | R1: every changed assertion failed on the old display (traces read). R3, R5 and R2 for the steps added later (see Runs) | `6c0446d9`, `db8d22fa` (contact cards keep loaded data), `dcfa6a2b` (load card dark tokens) | G1, G2, G3, full suite 2 | `refusedField` (new, `src/utils/customerApi.js`, unit test seen red with the helper broken on purpose: «actual 'zip_code', expected 'street'») tells a refused field from any other failure. `LoadErrorCard` (new) is the polished load-failure card: white card, border and shadow from tokens, error icon, «إعادة المحاولة». On the contact page it takes that page's dark tokens (surface `#252b4a`, light title); only its description colour needed a dark rule there, since the page does not remap `--color-stone-mid`. A load card never hides data already on screen: a failed refresh of the conversation list or of an open conversation shows the card above what is already loaded. `ConfirmModal`'s `error` prop (added in round 1) is gone with its CSS |

### Item 4: every display classified

| Page | Display | Class | Before | After | Test |
| --- | --- | --- | --- | --- | --- |
| Register | Taken email | Operation + field | in-page alert | Toast (8 s, action) + mark under email | `tests/register.e2e.ts:30` |
| Register | Too long / invalid email (server), invalid format (page check) | Field | in-page alert | under email | `tests/register.e2e.ts:72` |
| Register | 429, 5xx, network, a 422 on another field | Operation | in-page alert | Toast | `tests/register.e2e.ts:110` |
| Addresses | List load failure | Load | red text, no retry | load card with «إعادة المحاولة» | `tests/account.e2e.ts:252` |
| Addresses | Save refused field (422 country/city/street/zip) | Field | line under the form | under that field | `tests/account.e2e.ts:222` |
| Addresses | Save, any other failure | Operation | line under the form | Toast | `tests/account.e2e.ts:222` |
| Addresses | Delete failure (A3) | Operation | inside the confirm dialog | dialog closes, list stays, Toast | `tests/account.e2e.ts:200` |
| Checkout | Address form refused field | Field | line under the form | under that field | `tests/checkout.e2e.ts:175` |
| Checkout | Address form, any other failure | Operation | line under the form | Toast | `tests/checkout.e2e.ts:175` |
| Cart | Load failure | Load | empty state, no card | load card | `tests/cart.e2e.ts:213` |
| Cart | Quantity change failure | Operation | 3 s inline note | Toast | `tests/cart.e2e.ts:213` |
| Cart | Coupon: unknown (404) or refused (422 `code`) | Field | note under coupon input | unchanged | `tests/cart.e2e.ts:213` |
| Cart | Coupon apply, any other failure | Operation | note under coupon input | Toast | `tests/cart.e2e.ts:213` |
| Cart | Coupon removal failure | Operation | note under coupon input | Toast, code stays applied | `tests/cart.e2e.ts:270` |
| Cart | Line removal failure | Operation | inside the confirm dialog | dialog closes, Toast | `tests/cart.e2e.ts:213` |
| Contact | Conversation list load failure | Load | shared banner over both tabs | load card in the list; on a failed refresh, above the conversations already shown | `tests/customer-support.e2e.ts:566`, `:612` |
| Contact | Conversation load failure | Load | shared banner | load card in the thread; on a failed refresh, above the messages already shown | `tests/customer-support.e2e.ts:612` |
| Contact | New message refused subject/message/image | Field | shared banner | under that field | `tests/customer-support.e2e.ts:566` |
| Contact | New message, any other failure | Operation | shared banner | Toast | `tests/customer-support.e2e.ts:566` |
| Contact | Reply refused body/image | Field | shared banner | under the reply box | `tests/customer-support.e2e.ts:612` |
| Contact | Reply, any other failure | Operation | shared banner | Toast, the typed reply stays | `tests/customer-support.e2e.ts:612` |
| Custom order | Photo refused by the server | Field | box over the form | under the photo control | `tests/real-size-uploads.e2e.ts:60` |
| Custom order | Any other send failure (network, 5xx, 422 on other fields) | Operation | box over the form | Toast | `tests/custom-order.e2e.ts:35` |
| My orders | Return request send failure | Operation | line in the return form | Toast | `tests/orders.e2e.ts:64` |
| My orders | «اختر منتجاً واحداً على الأقل…» (the form's own check) | Field | line in the return form | unchanged | `tests/orders.e2e.ts:85` |
| Wishlist | Load failure | Load | empty state, no card | load card | `tests/wishlist.e2e.ts:363` |

Left as they were (#267 did not change them): the register page's own
checks («يرجى ملء جميع الحقول», password checks) in its top alert; the contact
page's «يرجى تعبئة الموضوع والرسالة…» banner; the address form's «يرجى تعبئة
الحقول المطلوبة»; the wishlist's remove error; the support linkables load,
which fails silently. The custom order's own photo check now shows under the
photo control too, so both photo messages sit in one place.

## Rate limit numbers

`customer-register` limiter (`backend/app/Providers/AppServiceProvider.php`),
numbers in `backend/config/auth.php`: **10 a minute and 60 an hour per IP**
(`CUSTOMER_REGISTER_PER_MINUTE`, `CUSTOMER_REGISTER_PER_HOUR`), failed
attempts included, keyed `customer-register:{minute|hour}:{ip}`. A stale page's
419 spends an attempt too: Laravel's middleware priority runs `ThrottleRequests`
before the CSRF gate whatever order the route lists them in (a test for the
other order was written, failed, and was dropped). No E2E stack overrides it. Over the limit: `429` `{ error_code: "rate_limited", message }`
with `Retry-After`.

Why these numbers:

- **Which IP Laravel sees.** The Vite proxy (`frontend/vite-backend-proxy.mjs`)
  and `frontend/dev-gateway.mjs` set `X-Forwarded-For` to the browser's
  address, but the E2E stacks and `backend/.env.example` leave
  `TRUSTED_PROXIES` empty, so Laravel uses the socket address: `127.0.0.1` for
  every request in development and E2E. Every registration there shares one
  budget. In production the deployment must set `TRUSTED_PROXIES` to the
  gateway, or every customer shares one budget too.
- **Registrations per run.** Customer E2E suite: `tests/register.e2e.ts` sends 4
  real register requests a run (taken ×2, too long ×1, invalid ×1; the English
  too-long answer, the 429 and the 500 are stubbed). No other customer, Admin or store-manager test, and nothing
  in `tests-live/`, calls `customers/register`. Backend tests use the `array`
  cache, fresh in each test; the most any test sends is 3.
- **The persistent cache.** The default-path stack keeps
  `<E2E_DATABASE_PATH>.cache` between runs. With 4 a run, the hour limit allows
  15 runs of the register file on the default path within an hour, and two
  back-to-back runs stay under the minute limit (8 of 10); checked below.
- **A real customer** needs 1 to 3 attempts; a household or shop behind one
  address (carrier NAT is common) still has room for several sign-ups a
  minute. 60 an hour still cuts enumeration from unlimited to 1,440 checks a
  day per address.

## Runs

E2E runs ran from `frontend/customer-guest` through
`~/.local/share/damascene-art/e2e-slot.sh timeout 45m`, `--retries 0`,
`--exclude-tag live-model`, a fresh `E2E_DATABASE_PATH`, exact steps only.

- **R1 (tests changed, UI not yet)**, `.e2e/runs/243r2-customer-red1`:
  `npx e2e run tests/register.e2e.ts tests/account.e2e.ts:200 :222 :252 tests/cart.e2e.ts:213 :270 tests/checkout.e2e.ts:175 tests/orders.e2e.ts:64 tests/wishlist.e2e.ts:363 tests/custom-order.e2e.ts:35 tests/customer-support.e2e.ts:566 :610 tests/real-size-uploads.e2e.ts:60`:
  15 failed, 1 passed (session setup). Each trace read: every failure is an
  assertion about the display (Toast missing, card missing, dialog still open,
  `aria-invalid` false or absent, text still inside `<main>`).
- **G1 (after the fixes)**, `.e2e/runs/243r2-customer-green1`: the nine whole
  files `tests/register.e2e.ts tests/account.e2e.ts tests/cart.e2e.ts tests/checkout.e2e.ts tests/orders.e2e.ts tests/wishlist.e2e.ts tests/custom-order.e2e.ts tests/customer-support.e2e.ts tests/real-size-uploads.e2e.ts`:
  44 passed, 0 failed (session setup included), 4 min 43 s, `modelTokens: 0`.
- **Full customer suite**, at `6c0446d9`:
  `npm run test:e2e -- --exclude-tag live-model --retries 0 --output .e2e/runs/243r2-customer-full`:
  114 passed, 0 failed, 10 min 8 s, `modelTokens: 0`.
- **After the full suite**, three changes: the register test sends 4 real
  requests (`112cb524`), the contact load cards keep loaded data
  (`db8d22fa`), and the load card takes the contact page's dark tokens
  (`dcfa6a2b`). G2, `.e2e/runs/243r2-customer-green2`:
  `tests/register.e2e.ts tests/customer-support.e2e.ts` plus the scratch
  screenshot test: 12 passed, 0 failed, `modelTokens: 0`.
  G3, `.e2e/runs/243r2-customer-green3`: `tests/account.e2e.ts
  tests/cart.e2e.ts tests/wishlist.e2e.ts` (the other load cards): 23 passed (session setup included), 0 failed, `modelTokens: 0`.
- **Red runs for the steps added after the full suite**, each with the
  guarded code broken on purpose and restored afterwards:
  R2 `.e2e/runs/243r2-customer-red2`, Close on the 429 Toast (now asserted
  hidden within 1 s, under the Toast's 4 s timer) with the close button's
  handler emptied: «expect.toBeHidden failed». R3 `-red3`, the reply box
  field error with the page's `refusedField` branch disabled: no node for
  «الرد طويل جداً، اختصره ثم أعد المحاولة.» inside `<main>`. R5 `-red5`, the
  failed refresh with `db8d22fa` undone: the conversation button is gone.
  (R4 failed on the test itself: `toast()` matches any alert, including the
  field error, so "no Toast" is now "exactly one alert with that text".)
- **Toast steps paired with a page check.** `toast()` matches any alert, so
  every Toast step also checks that its text is not inside `<main>`, or that
  the Toast's own button is there. Two lacked it and got one (`register.e2e.ts`
  500, `cart.e2e.ts` second line removal). R7 `-red7`, with both pages also
  writing the message into the page: cart red on the new check; register red
  earlier, because `toast()` is strict and found 2 alerts. R8 `-red8`, the
  register 500 in the page only, no Toast: red on the new check (and `toast()`
  alone passed, which is why the pair is needed). Green: G4 `-green4`,
  `tests/register.e2e.ts tests/cart.e2e.ts`, 11 passed, `modelTokens: 0`.
- **Full customer suite 2**, at `2ac963ce` (the working tree of that commit, run before committing the two test changes):
  `npm run test:e2e -- --exclude-tag live-model --retries 0 --output .e2e/runs/243r2-customer-full2`:
  114 passed, 0 failed, 9 min 32 s, `modelTokens: 0`.
- **The limit on the kept cache**: `tests/register.e2e.ts` twice back to back
  with no `E2E_DATABASE_PATH` (the default `backend/database/e2e.sqlite` and
  its kept cache), `.e2e/runs/243r2-customer-default-a` and `-b`: 3/3 and
  3/3, no 429.

## Other checks

- Backend: `php artisan test` (full suite): 724 passed, 9,167 assertions,
  before the Retry-After change; again at `dcfa6a2b`: 724 passed (9,166 assertions; the Retry-After check is now a presence check);
  `composer lint` (Pint): pass. Red runs: rule codes and limiter before the
  code existed (7 failed, then the 4 limiter tests alone failed on
  «Expected response status code [429] but received 422.» once the codes
  existed); the compatibility 429 test with the route's throttle removed on
  purpose.
- `frontend/customer-guest`: `npm run lint` 0 errors (3 warnings, in files
  this lane did not touch); `npm run build` passes.
- `frontend/customer-guest/tests/*.test.mjs`, one `node --test` each: all pass
  except `tests/vite-proxy.test.mjs`, which loads
  `frontend/store-manager-dashboard/vite.config.js` and fails with
  `ERR_MODULE_NOT_FOUND: vite` because this worktree never installed that
  app's dependencies (not this lane's app; no stray file left).
- `frontend/shared` lint (`eslint.shared.config.js`): 0 errors, 8 warnings;
  `node --test shared/*.test.mjs`: 81 pass.

## Screenshots

`/home/asalloum1/.cache/damascene-art/243-round2-shots/customer/`:
`register-taken-toast-{ar,en}-{light,dark}.png`, 1280×900, taken from a
scratch test (not committed, run `.e2e/runs/243r2-customer-shots`, 4/4) that
first asserted the email field and the Toast inside the viewport and the Toast
at opacity 1. Seen: the Toast with «تسجيل الدخول»/"Sign in" and the close
button, and the mark under the email field, in all four. In dark mode the
mark is gold, not red (see Open), and the Toast stays white.
`load-card-cart-ar-light.png` and `load-card-contact-en-dark.png`, from a
scratch test in run G2 that asserted the card inside the viewport and its
computed colours (cart: white surface; contact dark: surface
`rgb(37, 43, 74)`, title `rgb(245, 237, 224)`). The first contact dark
capture showed a dark title on the dark card; `dcfa6a2b` fixed it and the
recapture shows the light title.

## Open for the owner/coordinator

- **`TRUSTED_PROXIES` in production.** Without it the register limit (and the
  login limit) counts every customer behind the gateway as one address.
- **Unmet Q52 point: the dark mode field mark is gold, not red.** The auth pages' dark theme maps
  `--color-error` to gold-light (`src/pages/LoginPage.module.css:37`), so on
  the dark register page the «مسجّل مسبقاً» line and the field border are
  gold, as every field error there already was. Q52 says red; changing the
  auth dark theme's error colour is a design decision for the owner.
- **The Toast covers the assistant button in Arabic.** The customer Toasts
  sit bottom-left in both languages (seen in the screenshots); in Arabic the
  assistant button sits there too, so the 8 s register Toast hides it for
  that time.
  Placement is #255's (the prototype has a `placement` option for this).
- **Toast in dark mode.** The customer Toast has no dark styles (it had none
  before); on the dark register page it stays a white card. Left as is: the
  polish pass or #255 can give it a dark surface.
- **Register fields other than email.** A server 422 on another field (a phone
  over 255 characters, say) is a Toast «تعذّر إنشاء الحساب، راجع بياناتك…»,
  not a field error: the page checks those fields first, and #253 will port
  the page again from design B.
- **Custom order 422 on a field other than the photo** is a Toast «يرجى مراجعة
  الحقول المطلوبة» rather than a mark under that field, for the same reason
  (the page checks them first).
- **Load card in dark mode outside the contact page.** The cart, wishlist and
  addresses pages have no dark theme (the shared dark rules need an
  `.auth-theme-surface` ancestor, which the App layout does not carry), so
  their load cards are light in every appearance, like the rest of those
  pages.
- **Load card** is new layout (white card, icon, title, description, retry),
  built from the existing tokens; no prototype covers it.

## Not verified

- The reply box's refused image (as opposed to a refused body) has no test of
  its own; both go through the same branch.
- `tests/real-size-uploads.e2e.ts:67` is tagged `live-model` and was not run;
  every run here had zero model calls, which is a verification gap for that
  test, not a pass.
- `tests/vite-proxy.test.mjs` did not run (see Other checks).
- The Toast steps rest on their paired checks: `toast()` alone cannot tell a
  Toast from an in-page alert, and a `main` check that waits passes once a
  vanishing message has gone, so the pairs catch a message left in the page
  (the old displays), not one that disappears on a timer.
- Dark mode in a real browser with `prefers-color-scheme: dark` and the
  contact page's «system» appearance: only the explicit dark choice was
  captured.
- No visual comparison against an approved design: none exists for the load
  card or the register Toast; the screenshots above are for the owner's look.
- `toBeVisible` passes at opacity 0; the Toast assertions rely on its text and
  role, and the screenshot test checked opacity 1 for the register Toast only.
