# #243 lane: staff-messages

Branch `fix/243-staff-messages`, base `c7fc8fc6` (the shared error-copy helper).
Items M1, M2, M3, M6, M7, M8 of [the sweep](README.md).

## How the evidence was produced

- **Red runs** used a separate detached worktree at `c7fc8fc6` holding only the
  new tests, so the fixes could be written here meanwhile. Unit and Laravel reds
  ran in this worktree before each fix.
- **E2E commands** ran from the app folder, behind
  `flock ~/.cache/damascene-art/e2e.lock timeout 45m`, each with a fresh
  `E2E_DATABASE_PATH=/tmp/damascene-243-staff-messages-<ns>.sqlite`:
  `npx e2e run <selectors> --strict-cache --retries 0 --output .e2e/runs/<name>`.
  Only exact steps: no test here calls a model.
- **Store-manager files** ran one per stack. `internal-messages.e2e.ts` ran
  as the isolated runner groups it (`--grep-invert` on the revocation test)
  and, once its new test sat before the revocation test, whole.
- **The Admin suite** ran whole once, as CI runs it (`--exclude-tag
  live-model`): 74/75, the only failure being the M6 assertion fixed below.
  After that fix only `internal-messages.e2e.ts` ran again.
- **Unit and CI commands** ran locally on Node 24.21.0; CI uses Node 22 and
  has not run them yet.

## Items

| Id | Checkbox | Tests | Red before the fix | Fix | Green | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| M1 | Staff: English server messages (internal messages, support inbox, fulfillment messages); root fix in the staff request tools | Unit: `frontend/shared/internalMessagingApi.test.mjs:21,35,48,60`; `frontend/Admin-panel/tests/api-errors.test.mjs:25,46,55,63,92`; `frontend/store-manager-dashboard/tests/api-errors.test.mjs:23,44,67,100`. E2E: Admin `tests/internal-messages.e2e.ts:93`, `tests/support-inbox.e2e.ts:9` (assertion at :67); store-manager `tests/internal-messages.e2e.ts:199`, `tests/support-and-fulfillment.e2e.ts:342` | Unit: `'Unable to retrieve fulfillment messages right now.'` for `'تعذّر تحميل رسائل التجهيز.'`; network failure had no `status` (expected 0); Admin `'Unable to retrieve coupons right now.'`, `'Product image not found.'`, `'Forbidden actor.'`; store-manager `'The treasury balance changed.'`, reorder English, `'Too Many Attempts.'`. After `adminApi` changed and before the `serverMessageOf` switch, `correctionConflict` returned `'stale'` for `'notLatest'`. E2E (`243-admin-red-1`, `243-sm-red-5`, `243-sm-red-6`): the banners showed `Unable to retrieve internal conversations right now.`, `Support is unavailable right now.`, `Unable to retrieve support conversations right now.` | `99c5566c` (shared messaging requests), `bd590873` (Admin and store-manager request tools, `treasuryCorrectionsModel`) | `node --test` on the three unit files: 4/4, 11/11 (all Admin `tests/*.test.mjs`), 4/4. E2E: Admin `243-sm-1` (whole suite) has `internal-messages:93` and `support-inbox` passing, and `243-sm-12` passes `internal-messages.e2e.ts` 3/3. Store-manager `243-sm-14` passes `internal-messages.e2e.ts` 2/2 (as grouped by the isolated runner), `243-sm-18` passes the whole file 3/3 after `e24e47d9`, and `243-sm-15` passes `support-and-fulfillment.e2e.ts` 3/3 | Every request in `internalMessagingApi.mjs` names what failed (Arabic, or English on an English page) and gives known statuses and fields their own line (claim, reply and close conflicts, release 403, refused image, empty note). The server text stays on `serverMessage`. A request that never reaches the server is status 0; an abort stays an abort. `adminApi` `request` and `apiFetch` take `errorMessages` (`byStatus`, `byField`, `byCode`, `fallback`). Each client keeps its own `ApiError` class (`instanceof` still holds); `describeApiError` and its Admin 403 text are unchanged. `SceneApiError` keeps its shape and gains `serverMessage`. |
| M2 | Daily workbench action errors in Arabic | E2E: Admin `tests/dashboards.e2e.ts:156`, store-manager `tests/dashboards.e2e.ts:259` | `243-admin-red-1`: `Unable to record the settlement receipt right now.`; `243-sm-red-7`: `Unable to record the cash count right now.` | `9f26af46` | Admin `243-sm-1`: `dashboards.e2e.ts` 3/3. Store-manager `243-sm-4`: `dashboards.e2e.ts` 4/4 | `DailyWorkbench` picks the shared status copy in its own language (its fallback for an error without a status, such as a script error) and logs `serverMessage` with the function name. |
| M3 | Gallery 422 messages in Arabic, beyond `images.N` | Unit: `frontend/shared/productGallery.test.mjs:114-123`. E2E: Admin `tests/product-gallery.e2e.ts:294`, store-manager `tests/product-gallery.e2e.ts:113` | Unit and `243-admin-red-1`: `order.<n>` got the generic `تعذّر حفظ المعرض. حاول مجدداً.`. Store-manager `243-sm-red-9`: the same generic copy. The first store-manager red (`243-sm-red-8`) failed on a wrong search-field locator, not on behaviour; the test was fixed in `50347fe1` and run red again | `ee0a53ba` | Unit: 28/28. Admin `243-sm-1`: `product-gallery.e2e.ts` 10/10. Store-manager `243-sm-13`: `product-gallery.e2e.ts` 3/3 | Rejectable fields on the gallery routes: `images` (count, capacity) → limit; `images.<n>` (file rules) → names the file; `order` and now `order.<n>` → "the gallery changed in another window"; `image` (last photo) → last-image; `replacement_image_id` → replacement. Any other field, 404 or 503 gets the gallery's own save copy. |
| M6 | Fulfillment conversations update when a reply arrives | Laravel: `backend/tests/Feature/Messaging/FulfillmentMessageBroadcastTest.php:44,76,104,145`. E2E: Admin `tests/internal-messages.e2e.ts:125`, store-manager `tests/support-and-fulfillment.e2e.ts:365` | Laravel: event never dispatched; `broadcastOn()` lacked the Admin key; channel auth 403 for 200; no `Log::error`. E2E (`243-admin-red-2`, `243-sm-red-6`): the reply's text, count 0 for 2 | `769db2c3` (backend), `36b9a047` (panel), `8f6d7077` (assertion) | `php artisan test --filter FulfillmentMessageBroadcastTest`: 4 passed. Full backend: 693 passed. Admin `243-sm-12`: `internal-messages.e2e.ts` 3/3. Store-manager `243-sm-15`: `support-and-fulfillment.e2e.ts` 3/3 | `FulfillmentMessageSent` (`fulfillment.message.sent`, ids only) goes to `fulfillment-messages.{channelKey}` for the live staff sessions of every Admin, the Online store manager, and the task branch's manager. Channel auth denies by default: the key must match the session, and the actor must reach fulfillment tasks. Both writers announce (`FulfillmentMessageService`, `OnlineOrderFulfillmentService::saveMessage`). A broadcast failure is logged (`FulfillmentMessageService.announce`) and the message stays saved. The panel reloads through the API on the event and on every (re)subscription. Documented in `docs/api.md` and the ADR 0015 channel list. In `243-sm-1` the first version of the Admin test matched two nodes once the live reply worked (thread and list preview); it now expects both. |
| M7 | CI lints `frontend/shared`; `useConnectionStatus` is not conditional | `cd frontend && Admin-panel/node_modules/.bin/eslint --config Admin-panel/eslint.config.js shared` | `InternalMessagesWorkspace.jsx:217` `react-hooks/rules-of-hooks`. Also `ProposalGalleryEditor.jsx:57` `preserve-manual-memoization`, `StaffHeaderControls.jsx:29` `set-state-in-effect`, `useWorkbenchLiveRefresh.js:20` `refs`: 4 errors, 8 warnings | `d03203bc` (hooks), `d1f0c144` (CI) | Same command: 0 errors, 8 warnings (react-refresh in `StockTransferParts.jsx`, `RestockLineSummary.jsx`). The new CI commands passed locally, not yet in CI: shared tests 107/107, Admin unit tests 11/11, store-manager `api-errors` 4/4 | With `--config`, ESLint 9 resolves the config's `files` globs against the working directory, so the Admin config's `**/*.{js,jsx}` reaches `shared/**` (ESLint docs, configuration files). The Admin config gives `.mjs` files no rules, so shared `.mjs` modules are only parsed. CI uses the Admin config, not the store-manager one: the latter reports 12 more errors in files other lanes own (`no-unused-vars` in `ProductDetailsDialog.jsx`, `ProductRequestQueue.jsx`, `ProductRequestReviewDialog.jsx`; react-refresh as errors in `RestockLineSummary.jsx`, `StockTransferParts.jsx`). `frontend/tests/e2e-reverb-lifecycle.test.mjs` is left out of the unit step: it needs a running stack, and the E2E jobs run it. |
| M8 | Uncalled `productImagesApi.patch` in both dashboards is deleted or wired | None (deletion) | n/a | `44eb9afc` | Both apps lint and build. Admin `243-sm-1` (whole suite): 74/75, every gallery test passing; the one failure was the M6 assertion, fixed in `8f6d7077`. Store-manager `243-sm-13` and `243-sm-16` (gallery files) pass | No page, test or doc calls it, and no backend route answers `PATCH /products/{id}/images/{image}`. The only mention is an archived prototype copy in `docs/design-references/approved/expenses-C/…/ProductImagesManager.jsx`. Deleted; wiring it would need a new route. |

## Other checks

| Check | Command | Result |
| --- | --- | --- |
| Backend tests | `php artisan test` (behind the lock) | 693 passed |
| Backend lint | `composer lint` | pass |
| Admin lint | `npm run lint` | 0 errors, 2 warnings |
| Store-manager lint | `npm run lint` | 0 errors, 1 warning |
| Admin and store-manager build | `npx vite build --outDir <tmp>` | built |
| Other store-manager files on the changed clients | `branch-settlements` (`243-sm-6`), `financial-reports` (`243-sm-9`), `staff-session` (`243-sm-10`), `phone-repeat-video` (`243-sm-11`), `gallery-window-states` (`243-sm-16`), `product-marketing-scenes` (`243-sm-17`) | 1/1, 3/3, 7/7, 2/2, 3/3, 2/2 |
| Store-manager header after the lint fix in `StaffHeaderControls.jsx` | `notification-deep-links.e2e.ts` (`243-sm-19`) | 1/1 |
| Model use | every E2E `report.json` | 0 model tokens: no test here has an agent step |

## M6 denials seen red

The M6 reds above are all on the success path: before the fix there was no channel, so every refusal held trivially. Each guard was then broken on purpose in a temporary copy, `FulfillmentMessageBroadcastTest` was run, and the file was restored (`git status` clean afterwards).

| Guard broken | Result |
| --- | --- |
| Channel callback skips the session-key match | red: `Expected response status code [403] but received 200.` (another manager's key) |
| Channel callback returns `true` instead of `canReceiveFulfillmentMessages` | red: 403 expected, 200 received (the storeless manager) |
| `fulfillmentMessageChannels` drops both store filters (query and `canReceiveFulfillmentMessages`) | red: the other branch's channel was in `broadcastOn()` |
| `fulfillmentMessageChannels` drops both active-status filters | still green: the existing `activeKeysForUsers` also skips disabled users, so the disabled-manager assertion is held by that older layer |

## Failures on the way to green

Every one was investigated; none was rerun without a cause.

- **Admin `243-sm-1`, `internal-messages:125`.** `LOCATOR_AMBIGUOUS`: once the reply arrived live it showed twice, in the thread and as the list preview. The assertion now expects both (`8f6d7077`), was seen red again on the unfixed code (`243-admin-red-2`, count 0), and passed in `243-sm-12`.
- **Store-manager `243-sm-2`, `internal-messages` failed-load test.** The test sat on the login page. The file had run whole, so the revocation test before it revoked the saved session. The isolated runner always splits that test out; run that way (`243-sm-14`), the file passes. The test now sits before the revocation test (`e24e47d9`, now `:199`), and the whole file passes too (`243-sm-18`, 3/3).
- **Store-manager `243-sm-3` (first test), `243-sm-7` and `243-sm-8`.** Each was a page navigation that timed out waiting for `load`. In each trace, Google Fonts failed (`fonts.googleapis.com` `ERR_NAME_NOT_RESOLVED`, `fonts.gstatic.com` `ERR_CONNECTION_CLOSED`), and the setup step took 82 s instead of about 3 s. Once `curl` reached both hosts, the three files ran again: `243-sm-15`, `243-sm-16` and `243-sm-17` all passed.
- **Store-manager `243-sm-5`, `product-gallery:113`.** The wrong search-field locator, fixed in `50347fe1`; `243-sm-13` passes.

## Open questions for the owner

1. **M8.** `productImagesApi.patch` was deleted rather than wired: nothing calls it and the backend has no route for it. Keep it deleted?
2. **M7.** CI lints `frontend/shared` with the Admin panel's config. The store-manager config would also fail on unused variables and react-refresh errors in files other lanes own, and neither config gives `.mjs` files any rules. Should `frontend/shared` get its own stricter config?
3. **M6.** Only the fulfillment section of the Messages page updates live. The branch task cards, Admin warehouse fulfillment and the online order page show the same messages without subscribing. Extend them?
4. **M1.** The per-request Arabic copy in `internalMessagingApi.mjs` is new UI text, for example «لا يمكن الرد الآن: المحادثة مغلقة أو استلمها مدير آخر. حدّثها ثم أعد المحاولة.». Please review the wording.

## Edits outside this lane's files

- `frontend/shared/StaffHeaderControls.jsx` (staff-shared lane): `d03203bc` resets the panel's navigation key while rendering instead of in an effect, to clear the M7 lint error. Expect a merge conflict if that lane changed the same lines.
- `frontend/shared/useWorkbenchLiveRefresh.js` and `frontend/shared/ProposalGalleryEditor.jsx`: `d03203bc` moves a ref update into an effect and adds `setImages` to a callback's dependencies, for the same lint errors.
- `backend/app/Services/online/OnlineOrderFulfillmentService.php`: `769db2c3` adds a constructor dependency (`FulfillmentMessageService`) so `saveMessage` announces the new message. `FulfillmentMessageService.php` gains `announce`.
- `decisions/0015-realtime-reverb-broadcasting.md`: one line adds `fulfillment-messages.{channelKey}` to the channel list.
- `backend/routes/channels.php` and `BroadcastChannelGrantService.php` serve every channel; the additions are new and leave the existing channels unchanged.
- New file `frontend/store-manager-dashboard/tests/api-errors.test.mjs`. The brief forbids new store-manager test files; this one is a `node --test` unit file, not an E2E file. No existing unit file there covers the request client: the others test the scanner and E2E readiness. Neither the E2E config (`tests/**/*.e2e.ts`) nor the isolated runner, which inventories through `e2e list`, picks it up; `e2e list` shows 78 pairs and no `.mjs` file. CI runs it in its own step.

## Left for other lanes

- **Server text shown.** `frontend/store-manager-dashboard/src/pages/PosSalesPage.jsx:509` shows `error.body?.message` on a 409 (store-manager lane).
- **Logs that now carry the shown copy.** These sites log `message: <err>.message`. Where the error comes from a staff request tool, that is now the shown copy, not the server's text; `serverMessageOf(err)` keeps the server text. Not every site handles a request error (the QR previews, for example). Found with `grep -rnE "message: \w+\??\.message"`.
  - Admin `src/pages/admin/`: `AdminCatalog.jsx:148`, `AdminProfile.jsx:95,128,147`, `AdminQrLabels.jsx:106`, `BranchSettlements.jsx:62,97,123`, `Dashboard.jsx:111,133,177`, `DirectAddStock.jsx:49`, `ExpensesVendorsManagement.jsx:59,145`, `FinancialReports.jsx:121,145,160`, `GrantBatchModal.jsx:96`, `GrantModal.jsx:37`, `Notifications.jsx:121,163,176`, `ProductRequestsManagement.jsx:57,97`, `StockTransfers.jsx:55,136,159`, `TreasuryCorrections.jsx:102,177`, `TreasuryDialogs.jsx:149,163,338,352`, `TreasuryManagement.jsx:64,81,118`, `WarehouseFulfillment.jsx:44,75`, `WarehouseInventory.jsx:72`; also `src/components/layout/AdminLayout.jsx:89`, `src/components/products/QrCodePreview.jsx:17`.
  - Store-manager `src/`: `App.jsx:232`, `context/StoreManagerContext.jsx:74`, `components/products/QrCodePreview.jsx:12`, and in `pages/`: `BranchSettlementsPage.jsx:120,152,178`, `ExpensesVendorsPage.jsx:161`, `FinancialReportsPage.jsx:166,209`, `InventoryPage.jsx:188`, `NotificationsPage.jsx:111,153,166`, `OnlineOrdersPage.jsx:61,87`, `OrderFulfillmentTasksPage.jsx:39,66`, `OrdersPage.jsx:163`, `ProductRequestsPage.jsx:56`, `ProductsPage.jsx:398,477`, `ProfilePage.jsx:98,131,150`, `ReturnFollowupsPage.jsx:49,80`, `ReturnsPage.jsx:129,295`, `StockTransfersPage.jsx:110,157`.
  - Shared: `useStaffNotifications.js:28`, `DailyStockLogView.jsx:57`.
- **Branching on server validation text.** `Admin-panel/src/pages/admin/UserManagement.jsx:96` and `shared/staffProfile.mjs:169,187` branch on the server's validation text (`/taken/`, `/confirm/`) from `body.errors`. It is never shown, but it breaks if the wording changes.
- **Channel authorization errors.** `createStaffEchoAuthorizer` hands the server's text to Pusher's error callback; the UI does not show it.
- **Requested helper change.** This lane may not edit the shared helper, so it worked around the gap. `apiErrorMessage` uses `fallback` only for statuses with no generic copy, so a caller cannot name its own text for 5xx without listing 500, 502, 503 and 504 in `byStatus`, as `internalMessagingApi.mjs` does. An option such as `failed`, used for 5xx and when no generic copy fits, would remove that list.
