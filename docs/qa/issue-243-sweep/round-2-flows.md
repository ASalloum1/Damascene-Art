# #243 round 2, flows lane: 16.7, 16.15, 16.16, 16.19 and cancel errors

Branch `fix/243-r2-flows`, from `027fc913`. The owner's decisions are in
`owner-decisions-2026-12-11.md` (16.7, 16.8, 16.15, 16.16, 16.19, Q52).
[The sweep README](README.md) maps the round 1 ids (C3, N1, M5).

## How each item was checked

- **Backend.** From `backend`: `php artisan test --filter '<class or test>'`
  for each item, then the whole suite once, serially (ParaTest is not
  installed): 724 passed, 9424 assertions. Pint ran through the pre-commit
  hook on every backend commit.
- **Red.** Each new or changed test was run against the code before its fix.
  Where the old code already passed a new test, the code it guards was broken
  on purpose instead, and the test was seen failing.
- **E2E.** Exact steps only, no `agent.*` step; every report records
  `modelTokens 0`. Each run had a fresh database and went through the shared
  slot wrapper:

  ```sh
  E2E_DATABASE_PATH=/tmp/damascene-243r2-flows-<n>.sqlite \
    ~/.local/share/damascene-art/e2e-slot.sh timeout 45m \
    npx e2e run tests/staff-sessions.setup.e2e.ts tests/<file>.e2e.ts ... \
    --retries 0 [--exclude-tag live-model] --output .e2e/runs/<name>
  ```

  The red runs (`flows-admin-red`, `flows-sm-red`) used the new tests on the
  unchanged frontend; the green runs (`flows-admin-green`, `flows-sm-green`)
  used the fixed frontend. Both are under each app's `.e2e/runs/`.
- **Frontend checks.** `npm run lint` and `npm run build` in Admin-panel and
  store-manager-dashboard (0 errors; the warnings are in files this lane did
  not touch), shared lint (0 errors), `node --test shared/*.test.mjs` (81
  passed).

- **Dependent flows.** After the fixes: the whole Admin suite
  (`flows-admin-full`, `--exclude-tag live-model`) 96 of 96 passed, and the
  store-manager isolated runner (`npm run test:e2e:ci`,
  `.e2e/ci-isolated/flows-243r2-full`) 90 of 90 passed. Both ran before the
  focus follow-up `86b0b863`; that commit's own run covers the two files it
  touches.
- **`composer lint`** passed.

## Ledger

| Item | Test (file) | Red before the fix | Fix commit | Green run |
| --- | --- | --- | --- | --- |
| 16.7 server: a restock transfer can be cancelled, its line reopens | `backend/tests/Feature/storeManagers/StockTransferCancellationTest.php`: the admin cancels (403 for the source and the requesting branch, 16.8), a replay adds no event, the line reads pending with 2 remaining and 0 transferred, the history gains `transfer_cancelled`, another branch can then be allocated; a cancelled restock transfer no longer blocks deleting its product; reopening from each state | 3 new tests failed with `409 transfer.restock_allocated` at the cancel. Breaking `RestockReviewService::reopened` turned the awaiting-purchase reopen red; breaking `transferred` in `RestockProgress` turned 2 tests red | `e0176837` | 7 passed; every restock test (`--filter Restock`) 20 passed, 568 assertions |
| 16.7 UI: cancel button for a restock transfer | Admin `tests/stock-transfers.e2e.ts` «an admin cancels a restock transfer and its request line opens again» | `flows-admin-red`: no «إلغاء التحويل» on the restock transfer (`LOCATOR_NOT_FOUND`) | `9b48afe5` | `flows-admin-green`: stock-transfers 4 of 4 |
| 16.15 notify a branch only on an assigned task | `StaffNotificationLinksTest` (no task, no branch notification), `OnlineOrderFulfillmentSystemTest` (a replacement task notifies the new branch, linking `/store/fulfillment-tasks?allocation=<id>`), `WholeSystemFlowTest` (the branch notification links its task) | The no-task and replacement tests failed on the old code. `WholeSystemFlowTest` passed on the old code; skipping the assignment notification turned it red | `ebd97b6c` | 12 passed across the three classes |
| 16.16 server, path (a): the photo the scene came from is deleted | `StaffSceneGenerationTest::test_the_scene_stays_after_the_photo_it_was_generated_from_is_deleted` | Passed on the old code: deleting the source photo never touched the scene's gallery copy, public file or preview. Making the gallery delete also remove scenes turned it red | `14ed6273` | 52 passed (scene and marketing-scene classes) |
| 16.16 server, path (b): the scene's own gallery copy is deleted | `StaffSceneGenerationTest::test_the_scene_stays_viewable_and_can_return_after_its_gallery_copy_is_deleted`; `ProductRequestMarketingSceneTest` private-draft counts | Before: the signed preview answered 404 after the gallery copy was deleted (publication dropped the private image, and the gallery delete queued the public file's cleanup), and saving again returned the old success without a gallery row. 3 tests failed against the old controller | `14ed6273` | 52 passed |
| 16.16 UI (M5): the section after the gallery copy is deleted | Admin and store-manager `tests/product-gallery.e2e.ts`: no «مضافة إلى المعرض» / «Added to gallery», the preview stays, a `no-store` fetch of it answers 200, «إضافة إلى المعرض» adds it again | `flows-admin-red` and `flows-sm-red`: the preview was gone (no node) | `cf7daf28` | `flows-admin-green`: product-gallery 11 of 11; `flows-sm-green`: 3 of 3 |
| 16.19 server: status events and channel | `backend/tests/Feature/Messaging/FulfillmentStatusBroadcastTest.php` (each action announces the order, the audience, channel auth incl. a storeless manager and a customer, a failed announcement keeps the change and logs); `OnlineOrderFulfillmentSystemTest` dispatch count | The class did not exist: 5 failures. Removing the dispatch turned 3 red, removing the channel turned the auth test red, widening the recipients turned the audience test red | `2afb235a` | 18 passed (broadcast, system and revocation filters) |
| 16.19 UI: Admin warehouse view | Admin `tests/warehouse-fulfillment.e2e.ts` «a warehouse task changed in another session updates the open page without a reload»: a second session moves the task through the API (hands it off while it is reserved, receives it once it is on its way), and the open page shows the new status while a marker set before the change survives | `flows-admin-red`: the page never joined `private-fulfillment-status.*`. `flows-admin-break-a` (the server's dispatch made a no-op): the card stayed «بالطريق إلى الأونلاين» instead of «مستلم لدى الأونلاين» | `405d7b4c` | `flows-admin-green` (receive path, after the hand-off test): 3 of 3; `flows-admin-live-reserved` (the test alone, hand-off path): passed |
| 16.19 UI: branch task cards and online order page | store-manager `tests/order-fulfillment.e2e.ts`: the online manager keeps the order page open while the branch manager, in a second browser, hands off (the order page shows «بالطريق إلى الأونلاين»); the online manager receives it and the branch card shows «مستلم لدى الأونلاين»; neither page reloads | `flows-sm-red`: the online order page never joined `private-fulfillment-status.*`. `flows-sm-break-a` (no dispatch): the order page never showed «بالطريق إلى الأونلاين». `flows-sm-break-b` (the branch page ignores the event): the branch card never showed «مستلم لدى الأونلاين» | `405d7b4c` | `flows-sm-green`: 1 of 1 |
| 16.19 follow-up: a link still focuses its record | store-manager `tests/order-fulfillment.e2e.ts` «a link to an allocation on a later order focuses that allocation» (a routed list puts a copy of the order first) | `flows-sm-focus-red`: the focus-once guard from `405d7b4c` recorded the link before its order was selected, so the allocation was never focused | `86b0b863` | `flows-sm-focus-green`: order-fulfillment 2 of 2, notification-deep-links 6 of 6 |
| Item 9: transfer cancel errors (C3) as Toasts | Admin `tests/stock-transfers.e2e.ts` (routed 409) and store-manager `tests/stock-transfers.e2e.ts` (routed 403): the Arabic refusal is an alert inside the «الإشعارات» region, not in the page, and never the server's English | `flows-admin-red`, `flows-sm-red`: no alert in the Toast region (the text was inline) | `512eadfa` | `flows-admin-green`, `flows-sm-green` |

Error display classes this lane added or changed:

| Error | Class | Shown as |
| --- | --- | --- |
| Admin transfer cancel refused or failed | Operation error | Toast (`showToast`, type `error`) |
| Branch transfer cancel refused or failed | Operation error | Toast (`showToast`, type `error`) |
| Live status reload failed (Admin warehouse view) | Background reload | Logged only; the last list stays. The visible «تحديث المهام» and the first load keep the existing «could not load» path |
| Live status reload failed (branch task cards, online order page) | Load failure | The existing «could not load» notice with «إعادة المحاولة» from `useStoreResource`; the last list stays under it |

PR #267 added no other error display to this lane's frontend files
(`git diff origin/sandbox...027fc913` over them shows only the two cancel
errors), so these are all of item 9's errors here.

## Open for the owner/coordinator

- **Branch cancel button for restock transfers.** The brief asks for the
  button on both transfer pages, but every restock allocation is created by
  the admin, and 16.8 lets only the admin cancel an admin-directed transfer.
  The branch page therefore never shows it for a restock transfer; only the
  dead `restock_allocated` condition was removed there. Confirm this reading.
- **Reopening a closed line** clears its `closed_quantity` and
  `close_reason`, so its remaining quantity counts again. Reopening a
  manager-estimate line that was completed returns it to pending. A line
  awaiting purchase stays awaiting purchase. Confirm these choices.
- **Direct-add scenes.** `ProductRequestService::publishDirectScene` still
  drops the private image when a scene is added to a new card, so that scene
  cannot return after its gallery copy is deleted. It is outside this lane's
  item and files.
- **ADR 0011** (not this lane's file) could say that the private original of
  a published scene now stays stored.
- **Scenes published before this change** have no private image, so saving
  them again answers 409 (documented in `docs/api.md`).
- **Legacy `?order=` notification links.** `shared/staffRouter.mjs` (another
  lane's file) still accepts them, which keeps notifications stored before
  16.15 working.
- **Other transfer action errors** (ship, receipt, found, lost) on the Admin
  page still show inline. They predate PR #267, so item 9 does not cover them.

## Not verified

- No status event is sent when checkout first allocates an order
  (`OrderStockAllocator` / `CustomerPortalService`) or when the Admin changes
  an order's status through `orders/{order}/status`; those writers are not
  this lane's files. A page open at that moment updates on its next reload or
  resubscription.
- The live pages were checked with Reverb on the E2E stack only, not across a
  dropped and restored connection in the browser (the reload on
  resubscription is the same pattern as the fulfillment messages panel).
- Screenshots and a visual comparison were not asked for and were not taken.
