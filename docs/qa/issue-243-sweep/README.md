# Issue #243: wiring and message defects from the three-app sweep

Branch `fix/243-sweep-wiring-messages`, base `sandbox` at `39e9ad5f` (holds
#96 and #230). Six lanes ran in parallel worktrees, each on its own items; each
lane's file in this folder lists, per item, the regression test, the failure
seen before the fix, the fix commit and the passing run.

## Rules every item follows

- A regression test seen failing on the behaviour before the fix: E2E for the
  path a user sees, a Laravel feature test for each backend change, a
  `node --test` file for a pure helper.
- The UI never shows the server's `message`. Request tools throw errors whose
  `message` comes from `frontend/shared/apiErrorMessages.mjs` (Arabic or
  English by the page language, chosen by code, 422 field or status) and keep
  the server text on `serverMessage` for logs.

## Item map

| Id | Checkbox in #243 | Lane |
| --- | --- | --- |
| A1 | Customer: English server messages (cart, register, contact, addresses, checkout, return request) | [customer](customer.md) |
| A2 | Cart: line price uses `current_unit_price` | customer |
| A3 | Failed address delete keeps the list and shows the error in the dialog | customer |
| A4 | Cart coupon stays shown after applying and can be removed | customer |
| A5 | Cart survives an empty `item.product` (verify) | customer |
| A6 | Cart images go through `resolveImageUrl` (verify) | customer |
| A7 | Return section copy says «المنتجات», not «القطع» | customer |
| B1 | Admin: deleting a product card reports success only on success and explains 409/422 | [admin-pages](admin-pages.md) |
| B2 | Admin treasury «كشف» shows loading and errors and works after a failure | admin-pages |
| B3 | Admin home: management treasury load failure shows a message and retry | admin-pages |
| B4 | Admin inventory product details: online visibility switches show their error in the dialog | admin-pages |
| B5 | Admin warehouse fulfillment shows the server's `status_label` | admin-pages |
| B6 | Admin treasury report: Arabic movement names, no raw `site.timezone` | admin-pages |
| B7 | Admin order opened from a direct link: the status list shows its real status | admin-pages |
| B8 | Admin orders table: sort icons sort or go; checkboxes go | admin-pages |
| B9 | Admin inventory tab: «تعديل البطاقة» reopens every time; «تحويل مخزون» selects the product | admin-pages |
| C1 | Users and stores: «بدون متجر» and a cleared phone are saved | [admin-backoffice](admin-backoffice.md) |
| C2 | Admin can report found stock on a warehouse transfer in `shortage` | admin-backoffice |
| C3 | A transfer in `awaiting_sender` can be cancelled (route and button) | admin-backoffice |
| S1 | Expense entry succeeds with the category the list shows (branch and online manager) | [store-manager](store-manager.md) |
| S2 | POS: open elsewhere (409) shows Arabic text and retry; «بيع جديد» and «العودة للتعديل» show failures | store-manager |
| S3 | Returns: no «الخزينة الحالية · 0» before a search; Arabic damage types and order status; non-delivered order message | store-manager |
| S4 | A draft return visit can be deleted before confirming | store-manager |
| S5 | Phone scanner after 401 returns to pairing; «الربط غير متاح» clears after success | store-manager |
| S6 | Phone scanner: a non-store QR shows the desktop camera's warning | store-manager |
| S7 | A revoked phone leaves the list (verify) | store-manager |
| S9 | Uncalled store-manager API code and routes are deleted or wired | store-manager |
| N1 | Order and low-stock notifications open their record (Admin and branch manager) | [staff-shared](staff-shared.md) |
| N2 | Settlement notification selects its record | staff-shared |
| N3 | Failed logout shows a message; realtime disconnects only after success | staff-shared |
| N4 | Failed «قراءة الكل» or single read shows a message | staff-shared |
| N5 | Every unread notification is reachable, not only the latest 12 | staff-shared |
| M4 | Deleting a gallery photo asks for confirmation (Admin and online manager) | staff-shared |
| M5 | A scene photo deleted from the gallery stops showing «مضافة إلى المعرض» | staff-shared |
| M1 | Staff: English server messages (internal messages, support inbox, fulfillment messages), root fix in the staff request tools | [staff-messages](staff-messages.md) |
| M2 | Daily workbench action errors in Arabic | staff-messages |
| M3 | Gallery 422 messages in Arabic, beyond `images.N` | staff-messages |
| M6 | Fulfillment conversations update when a reply arrives | staff-messages |
| M7 | CI lints `frontend/shared`; `useConnectionStatus` is not conditional | staff-messages |
| M8 | Uncalled `productImagesApi.patch` in both dashboards is deleted or wired | staff-messages |

## Changes made while merging the lanes

| Change | Test | Red before the change | Commit |
| --- | --- | --- | --- |
| Field patterns take `*` for an index anywhere (`items.*.unit_ordinal`), asked for by the customer lane | `frontend/shared/apiErrorMessages.test.mjs` «a * stands for one numeric segment…» | the 422 got the generic field copy instead of the caller's | `b26fca79` |
| `byStatus['5xx']` names every server error at once, asked for by the staff-messages lane; messaging requests use it | same file, «byStatus 5xx names every server error…» | a 502 got the generic server copy | `35559d7b`, `a91742cc` |
| The store-manager treasury report heading dropped the raw timezone id, the same defect B6 fixes on the Admin report | `frontend/store-manager-dashboard/tests/financial-reports.e2e.ts:4` | `expect.toHaveCount failed`: «Asia/Damascus» shown once (run `243-parent-tz-red`) | `36a23872`, green run `243-parent-tz-green` 3/3 |
| The store-manager return test drives the customer return form with A7's wording («طلب إرجاع المنتج 1 …», «ملاحظة المنتج 2») | `frontend/store-manager-dashboard/tests/returns.e2e.ts:60` | the full isolated run: `LOCATOR_NOT_FOUND` on «طلب إرجاع القطعة 1 من Mosaic Mirror» (the page shows «طلب إرجاع المنتج 1 …») | `bac55c67`; full isolated run `.e2e/ci-isolated/54a6004b-…` passed 90/90 |
| Review: `frontend/shared` gets its own lint config (`Admin-panel/eslint.shared.config.js`: recommended and React hooks rules on `.js`, `.jsx` and `.mjs`); CI uses it; an unused `useMemo` import goes | the CI step's command | `'useMemo' is defined but never used`; a probe `.mjs` with an unused and an undefined name passed the Admin config and failed the new one | `d6c76ced`; the same command: 0 errors, 8 warnings |

Merge conflicts: `StockTransfers.jsx` (both state lines kept) and
`StaffHeaderControls.jsx` (both lanes moved the route-change close into render;
the staff-shared version, which also clears its notice, was kept).

## Round 2 (owner review of PR #267, 2026-12-12)

The owner answered the PR's open questions (decisions 16.x, 17.x and Q52 in
the coordinator's decisions file) and approved one more round. Three lanes
ran in parallel from `027fc913` (the PR head plus sandbox's #269); each
lane's file lists its tests, the failure seen first, the fix and the passing
run.

| Lane | Items | Ledger |
| --- | --- | --- |
| customer | 16.4 email errors by rule code; Q52 "already registered" Toast and the field mark (its «تسجيل الدخول» action was removed on 2026-12-13, below); registration rate limit; the error display rule in the customer app | [round-2-customer](round-2-customer.md) |
| flows | 16.7 cancelling a restock transfer reopens its line; 16.15 branch notified only on assignment; 16.16 the scene survives photo deletion; 16.19 live fulfillment status; transfer cancel errors as Toasts | [round-2-flows](round-2-flows.md) |
| staff | the error display rule in the staff apps (B1, B4 Toasts; B2, B3 load cards; S2, S4, messaging); 16.10 checked; 16.13 empty expense category; 16.20 «مدير المتاجر»; 13a funding dialog balance; 13b English names of the two system locations; 13c bundled QR label fonts | [round-2-staff](round-2-staff.md) |

Done on the merged branch:

| Change | Test | Red before the change | Commit |
| --- | --- | --- | --- |
| A failed gallery save (delete, reorder, upload) in the card's edit window is a Toast (M4 under the error display rule); it needed `LiveCardGallery.jsx` from the flows lane and the editor from the staff lane | Admin `product-gallery.e2e.ts` (2 tests), `real-size-uploads.e2e.ts` (1); store `product-gallery.e2e.ts` (1) | `expect.toBeVisible failed` on the Toast, all 4 | tests `9e268411`, fix `9258966f`; green: Admin 18/18, store 4/4 |
| The Admin and store-manager Toast progress bar runs for the Toast's own time (the 8 s card-delete refusal outlived its 4 s bar) | Admin `product-card-actions.e2e.ts` | `expected "4s" to be "8s"`; the first check read an earlier 4 s Toast, so after `f90ab329` (read it by its text) it was seen red again with the inline duration removed | test `a18c4d28`, `f90ab329`, fix `0d093ca6`; green: the file 4/4 |
| Checkout's new fulfillment tasks and the Admin completing a shipped order announce live status (16.19 writers outside the flows lane) | `LocationManagedCheckoutTest`, `OnlineOrderFulfillmentSystemTest` | `dispatched 0 times instead of 1 time`, both | tests `51a38a6d`, fix `bd061427` |

The owner's error display rule is ADR 0034; «مدير المتاجر» is in `GLOSSARY.md`.

Final checks, 2026-12-12. The static checks and the full E2E suites ran on `d64c0fdc` (all three lanes and the merged-branch fixes); only the progress-bar test changed after that (`f90ab329`), and its file was rerun:

| Check | Result |
| --- | --- |
| Backend: `composer lint`, `php artisan test` | pass; 736 tests |
| Lint and build: customer, Admin, store manager, shared (Admin's `eslint.shared.config.js`) | pass |
| Unit tests: store manager (`test:unit`, api-errors), Admin, customer (including `vite-proxy.test.mjs`, 28 pass), shared, `test:dev-tools` | pass |
| Customer E2E, full (`--exclude-tag live-model`) | 114/114; one `agent.act` step replayed from cache, zero model calls |
| Admin E2E, full (`--exclude-tag live-model`) | 101/102: the progress-bar check read the wrong Toast (above); after `f90ab329`, `product-card-actions.e2e.ts` 4/4 |
| Store manager E2E, isolated runner (`test:e2e:ci`) | 92/92; its tests have no `agent.*` steps, so zero model calls |
| Store manager standalone login | 3/3 |

The store-manager Toast got the same progress-bar change, but no store-manager
caller shows a Toast for longer than the default 4 s, so no test of it can fail;
it is unverified there.

## Owner review, 2026-12-13: a Toast only informs

The owner ruled that a Toast only informs: no action button, and a plain close X
with no box (ADR 0034). The customer app has no global button reset, and its
Toast and `Modal` close buttons never cleared the browser's native button, so
both drew a grey box with a border.

| Change | Test | Red before the change | Commit |
| --- | --- | --- | --- |
| The email-taken Toast has no «تسجيل الدخول» button; the X closes it, the field mark stays, and the page's own «Sign in» leads to sign-in | customer `register.e2e.ts` | the Toast held 2 buttons, wanted 1; then, with the action removed, `expected "outset rgb(239, 239, 239)" to be "none rgba(0, 0, 0, 0)"` | test `6b21b1c5`, fix `9e932f6f` |
| The customer `Modal` close X (the cart's remove window) has no native box | customer `cart.e2e.ts` | `expected "rgb(239, 239, 239) 2px" to be "rgba(0, 0, 0, 0) 0px"` | test `51576792`, fix `9e932f6f` |

Checks on `03be0941`: customer lint, build and unit tests (28) pass; customer
E2E full 114/114. Only the customer app changed: the Admin and store-manager
close buttons are covered by their apps' global `button` reset.
