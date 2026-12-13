# #243 store-manager lane: S1 to S9

Branch `fix/243-store-manager`, from `c7fc8fc6`. The lane covers the
store-manager dashboard (`frontend/store-manager-dashboard`) and its backend
routes, controllers and services. [The sweep README](README.md) maps every
item to its lane.

## How each item was checked

- **E2E.** Every E2E run used exact steps only, with no `agent.*` step. Each
  green report records `modelTokens 0`. Each run had its own fresh database:

  ```sh
  flock ~/.cache/damascene-art/e2e.lock timeout 45m \
    env E2E_DATABASE_PATH=/tmp/damascene-243-store-manager-<ns>.sqlite \
    npx e2e run tests/<file>.e2e.ts --strict-cache --retries 0 --output .e2e/runs/243-sm-<tag>
  ```

  That runs from `frontend/store-manager-dashboard`, and the report is
  `.e2e/runs/243-sm-<tag>/report.json`.
- **Backend.** Tests run from `backend` with an `APP_KEY` passed in the
  environment, because this worktree has no `.env`:

  ```sh
  APP_KEY=base64:… APP_ENV=testing php artisan test --filter '<class>'
  ```

  CI creates `.env` from `.env.example` instead. Without a `.env`,
  `php artisan test` marks every test with a warning, `file_get_contents(backend/.env):
  Failed to open stream`. `vendor/bin/phpunit` reports the same tests as plain
  `OK`.
- **Red reruns.** A red that a feature-missing locator caused, rather than
  behaviour, does not count. For those items the backend red is the evidence.

## Ledger

| Id | Checkbox in #243 | Test (file:lines) | Red before the fix | Fix commit | Green run |
| --- | --- | --- | --- | --- | --- |
| S1 | Expense entry succeeds with the category the list shows (branch and online manager) | `tests/expenses-vendors.e2e.ts:107-128` (both personas) | `243-sm-s1-red`: the saved row never appeared (`toHaveCount` expected 1, observed 0) for `store-manager` and `online-manager`; the trace shows a 422 asking to check the fields | `492ea98d` | `243-sm-s1-green`: 4 of 4 passed; rerun at the final tree `243-sm-s1-final`: 4 of 4 |
| S2 | POS: open elsewhere (409) shows Arabic text and retry; «بيع جديد» and «العودة للتعديل» show failures | `tests/pos-sales.e2e.ts:490-550` | `243-sm-s2-red`: no alert «نقطة البيع مفتوحة في تبويب أو جهاز آخر» (no node) while the lease answered 409. `243-sm-s2-red2`: no alert for a failed return to editing; the 409 on confirm showed «Available stock changed.» instead of the Arabic text; no «تعذّر بدء بيع جديد، أعد المحاولة.» | `1108a908` | `243-sm-s2-green`: `pos-sales.e2e.ts` 4 of 4 passed |
| S3 | Returns: no «الخزينة الحالية · 0» before a search; Arabic damage types and order status; non-delivered order message | `tests/returns.e2e.ts:167-228`; `ReturnWorkflowSystemTest.php:66-73` (`order_status`), `:188` (`status_label`) | `243-sm-s3s4-red`: treasury text present before a search (count 1, expected 0); the alert read «تعذّر فتح الطلب. راجع الرقم وحاول مرة أخرى.» instead of «يمكن إرجاع الطلبات المسلّمة فقط»; no «· تم التسليم»; the damaged unit read `handling_damage` (2 assertions). Backend: `data.order.status_label` was null, and the 422 had no `order_status` key | `5cabdef2` (the E2E test landed with `28a29b06`) | `243-sm-s3s4-green`: `returns.e2e.ts` 2 of 2 passed; backend filter green (see Checks) |
| S4 | A draft return visit can be deleted before confirming | `ReturnWorkflowSystemTest.php:632-680` (deleted, confirmed refused 409, other branch refused 404); `tests/returns.e2e.ts:167-228` (button, dialog, API) | Backend: every DELETE answered 405, because the route did not exist. The E2E's missing «حذف المسودة» button (`LOCATOR_NOT_FOUND`) shows the feature was absent; it does not count as a behavioural red | `28a29b06` | backend filter green; `243-sm-s3s4-green` |
| S5 | Phone scanner after 401 returns to pairing; «الربط غير متاح» clears after success | `tests/phone-repeat-video.e2e.ts:117-145` | `243-sm-s5s6-red`: «الربط غير متاح حالياً.» stayed visible after a successful heartbeat; «امسح رمز الاقتران من اللابتوب للبدء.» absent after the 401 | `5f4f7e9c` | `243-sm-s5s6-green`: `phone-repeat-video.e2e.ts` 4 of 4 passed |
| S6 | Phone scanner: a non-store QR shows the desktop camera's warning | `tests/phone-repeat-video.e2e.ts:147-187`; `tests/scan-presentation.test.mjs:26-32` | `243-sm-s5s6-red`: no status «هذا الرمز ليس ملصق صنف من الفن الدمشقي.» (no node). Unit: `observe` returned `null` for `https://example.com/menu` | `1f4f3d79` | `243-sm-s5s6-green`; `npm run test:unit` 14 of 14 |
| S7 | A revoked phone leaves the list (verify) | `backend/tests/Feature/Pos/PhonePairingTest.php:117-118` (in the test at `:102`) | It already worked, so the check was broken on purpose. Replacing the `token_id` foreign key with a plain column in `2026_12_04_000001_create_pos_phone_pairing_tables.php` gave `PhonePairingTest.php:117`, "Failed asserting that actual size 1 matches expected size 0." The migration was then restored, with no diff. The evidence is at API level, not the UI list | `c0427a4e` (test only) | `phpunit --filter test_manager_can_rename_and_revoke_a_paired_phone`: OK, 1 test, 17 assertions |
| S9 | Uncalled store-manager API code and routes are deleted or wired | `StoreManagerPortalTest.php:118-132` | `GET inventory`, `GET reports` and `POST pos/sales` answered 200 instead of 404 | `81d95d61` | backend filter green |

## Notes and decisions

- **S1.** The dialog showed «مستلزمات» but its state was empty, so the
  first save sent no category. It now opens on `supplies`, the option the
  select already showed.
- **S2.**
  - A lease failure keeps the POS unready and shows an alert with
    «إعادة المحاولة». The alert is the page's existing error style, with
    the same button used elsewhere on the page.
  - A failure other than 409 falls back to the shared copy from
    `apiErrorMessage`.
- **S3.**
  - The lookup now returns `status_label` from `ApiPresenter::orderStatusLabel`.
  - An undelivered order is refused with a 422 on `order_status` in both the
    lookup and draft creation. The `order_number` key is left to the five
    saved-amount review errors, which the page now explains separately.
  - Unknown damage reasons show «سبب غير محدد».
- **S4.**
  - Deletion locks the visit and accepts only a draft of the manager's
    branch. It deletes the unit decisions first, because their foreign key
    restricts deletes, and then the visit.
  - It never touches stock or treasury.
  - The row gains a ghost «حذف المسودة» button, and the dialog is the
    existing `ConfirmModal`. Neither needs a new layout.
- **S5.**
  - After a 401 the phone clears its token and device and shows
    «انتهى ربط هذا الهاتف.» above the pairing prompt.
  - Other failures show «الربط غير متاح حالياً.» until the next successful
    heartbeat.
- **S6.**
  - `createScanPresentation().observe` now reports any new code once, not
    only store labels.
  - The only caller, the phone page, sends store labels to the server and
    shows the desktop warning for the rest. `isStoreLabel` and the warning
    text now live in `utils/scanPresentation.js` for both scanners.
- **S9: deleted, not wired.**
  - `GET /store-manager/inventory`, `GET /store-manager/reports` and
    `POST /store-manager/pos/sales` are gone with their `PortalController`
    methods.
  - `storeApi.createPosSale`, `createProduct`, `updateProduct`,
    `deleteProduct` and `updateProductStatus` are gone. No route existed for
    the product calls.
  - The legacy sale route also bypassed the POS draft lease.
  - `PointOfSaleTest` and `PosCheckoutStockCompetitionTest` now call
    `PointOfSaleService::confirmSale`, the service behind `pos/draft/sale`,
    so their stock, treasury and idempotency coverage stays.
  - `docs/api.md` lost those sections and the four product routes that never
    existed.

## Checks

| Check | Result |
| --- | --- |
| Backend filter: `ReturnWorkflowSystemTest`, `PhonePairingTest`, `StoreManagerPortalTest`, `PointOfSaleTest`, `PosCheckoutStockCompetitionTest` | 47 passed, 623 assertions (warnings: missing `.env` only) |
| `composer lint` (Pint) | pass |
| `npm run test:unit` (store-manager) | 14 of 14 |
| ESLint on the changed store-manager files, and the pre-commit hook on each commit | pass |
| Dependent E2E: `phone-pairing.e2e.ts` (`243-sm-dep-phone-pairing`), `pos-draft-recovery.e2e.ts` (`243-sm-dep-pos-draft-recovery`) | 6 of 6 and 2 of 2 passed, `modelTokens 0` |
| Dependent E2E: `qr-finder-regression.e2e.ts` (`243-sm-dep-qr-finder`), which tests the ZXing decoder, not the modal's warning | 2 of 2 passed, `modelTokens 0` |
| `npm run lint` (store-manager) | 0 errors; 1 warning in `MarketingScenePage.jsx:344`, which predates this branch |
| Vite build into a temporary folder | pass; the chunk-size notice predates this branch |
| `php artisan test` (whole backend) | 693 tests, 0 failures, 8806 assertions; 688 carry the missing-`.env` warning |
| `vendor/bin/phpunit --display-warnings` (whole backend) | `OK (693 tests, 8806 assertions)`, no warnings, so the artisan warnings are only the missing `.env` |

## Left unfixed or unverified

- **`order` key in update and confirm.** `CustomerReturnService::updateDraft`
  and `confirmVisit` still refuse an order that is no longer delivered under
  the key `order`. That happens only when an order's status changes after
  its draft was created. The page then shows its generic save or confirm
  copy, not «يمكن إرجاع الطلبات المسلّمة فقط».
- **Desktop camera warning.** No test reaches the warning in
  `PosCameraScannerModal`. The change only moved the check and its text into
  `isStoreLabel` and `notStoreLabelMessage`, which keep the same pattern (any
  letter case) and the same Arabic and English text.
- **S7.** The evidence is at API level: the device list is empty and the row
  is gone. No UI test checks the paired-phones list after a revoke.

## Open questions for the owner

1. **S9.** Should the branch have an inventory or reports page of its own?
   - This lane deleted the routes rather than wiring them.
   - `BackofficeService::inventory()` and `reports()` now have no store-manager
     caller. They belong to the admin-backoffice lane and were left in place.
   - The dashboard's reports page still reads mock data. In live mode
     (`src/api/reports.js`) it calls `/api/store-manager/reports/*` routes that
     do not exist. That is outside this sweep.
2. **S3.** The undelivered-order refusal moved from `order_number` to
   `order_status`, which changes the API contract. Every caller in this
   repository is updated. Is any outside client relying on the old key?
3. **S1.** Should the expense dialog keep a default category (now
   «مستلزمات»), or start empty and require a choice?
4. **Design.** The S2 lease alert and the S4 delete button and dialog reuse
   existing patterns and need no new layout. They are listed here for spec
   #157's design pass.
5. **Docs.** `docs/status/PROJECT-STATUS.md:140-141` still lists the two
   removed GET routes. This lane does not own that file.
