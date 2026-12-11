# Lane staff-shared: notifications, sign-out and the live gallery

Branch `fix/243-staff-shared`, base `c7fc8fc6`. Items N1 to N5, M4 and M5 of
[#243](README.md).

Every E2E run below:

- used exact steps only (no `agent.*` step);
- ran with `--strict-cache --retries 0` and a fresh `E2E_DATABASE_PATH`;
- waited for the shared E2E lock.

The Admin runs also passed `--exclude-tag live-model`. Every report checked
records `modelTokens: 0`: the full Admin run (243-ss-15) and every run from
243-ss-16 to -40. Run folders are under each app's
`.e2e/runs/243-ss-<n>/`. Test line numbers are at the branch head.

## Runs

| Run | App | What | Result |
| --- | --- | --- | --- |
| 243-ss-1 | Admin | red: the #243 tests and the two changed gallery tests, no fix applied | 9 of 9 failed, each on the behaviour (below) |
| 243-ss-3 | store-manager | red: the same for the branch and online manager | 7 of 7 failed, each on the behaviour |
| 243-ss-4 | Admin | green: `notification-deep-links`, `staff-session`, `product-gallery`, `real-size-uploads` | 28 passed |
| 243-ss-5 | store-manager | green: the same four files | 20 passed |
| 243-ss-6 | Admin | deliberate breaks (N3, N4 single read, M5) | 3 of 3 failed, each on the behaviour |
| 243-ss-7 | store-manager | deliberate breaks (N3, N4 single read, M5) | 3 of 3 failed, each on the behaviour |
| 243-ss-11 | Admin | red, second round (see "Second round"); Escape handling deliberately removed | 4 failed, 5 passed |
| 243-ss-12 | store-manager | red, second round | 4 failed, 4 passed |
| 243-ss-13 | Admin | deliberate break: a `product=` link does not open the details | 1 failed (N1), 1 passed |
| 243-ss-14 | store-manager | the same break | 1 failed (N1), 1 passed |
| 243-ss-15 | Admin | green and dependent flows: the whole suite | 78 passed (27 files) |
| 243-ss-16 to -31 | store-manager | green and dependent flows, one seeded stack per file (see the list after this table) | every file passed |
| 243-ss-32 | Admin | deliberate break: closing the details keeps `product=` | 1 failed (N1), 1 passed |
| 243-ss-33 | store-manager | deliberate break: the details host no longer closes before an action | 1 failed (N1, refill step), 1 passed |
| 243-ss-34 | store-manager | deliberate break: closing the details keeps `product=` | 1 failed (N1), 1 passed |
| 243-ss-35, -36 | store-manager | dependent: `internal-messages`, split as `scripts/e2e-isolated.js` splits it (the revocation test alone in -36) | 1 passed, 1 passed |
| 243-ss-37, -38 | store-manager | dependent: `returns`, `daily-log-returns` | 1 passed each |
| 243-ss-40 | store-manager | dependent: the opt-in `treasury-cross-panel` (`E2E_TREASURY_CROSS_PANEL=true`), which opens a treasury notification | 1 passed |

The store files and their results:

- The four changed files: `notification-deep-links` 7, `staff-session` 9,
  `product-gallery` 3, `real-size-uploads` 4.
- Product files: `products` 5, `restock-requests` 4, `gallery-window-states` 4,
  `product-marketing-scenes` 2, `add-window-scenes` 4,
  `marketing-scene-source` 3.
- Pages the header and links reach: `navigation-shell` 3, `order-fulfillment` 1,
  `branch-settlements` 1, `dashboards` 4, `stock-transfers` 2,
  `support-and-fulfillment` 1.

The first dependent runs (243-ss-8 to -10) died in a network outage: the stack
did not open within 2 minutes. They were replaced by 243-ss-15 to -31. Run
243-ss-39 started `treasury-cross-panel` without its opt-in variable and ran no
test; 243-ss-40 replaced it.

Other checks at the branch head:

- `php artisan test`: 692 passed. `composer lint`: pass.
- `npm run lint` in `Admin-panel` and `store-manager-dashboard`: 0 errors. There
  are 3 warnings, all in files this lane did not touch (`Admin-panel` `Toast.jsx`
  and both `MarketingScenePage.jsx`).
- The changed `frontend/shared` files linted with the Admin config: clean.
- `node --test tests/staff-navigation.test.mjs`: 9 passed. Across all of
  `frontend/tests/*.test.mjs`, 36 passed and 1 failed:
  `e2e-reverb-lifecycle.test.mjs` cannot load `frontend/node_modules/e2e`,
  which is not installed in this worktree. This lane did not touch that test.

## Items

### N1: order and low-stock notifications open their record (Admin and branch manager)

- **Tests:**
  - Laravel: `backend/tests/Feature/System/StaffNotificationLinksTest.php:24,37,50`.
  - Unit: `frontend/tests/staff-navigation.test.mjs:56-100`.
  - E2E Admin: `notification-deep-links.e2e.ts:144` and `:186` (dead link).
  - E2E store: `notification-deep-links.e2e.ts:187` and `:241` (dead link).
- **Seen red:**
  - Laravel: the link was `/admin/orders/1`, not the routed form.
  - Unit: `expected a page, got not-found`.
  - Admin (243-ss-1): after tapping `/admin/orders/6` the URL stayed `/`.
  - Store (243-ss-3): `/store/orders/1` left the URL at `/store/`.
  - Both apps: a dead link showed no alert.
  - Second round (243-ss-11/-12): «نقل بضاعة» from a linked product left
    `?tab=transfers&product=10` (Admin `:183`) and `&product=11` (store `:238`).
  - Closing the details, with its `onFilterChange` call removed, left
    `?tab=warehouse&product=10` (243-ss-32, Admin `:169`) and
    `?tab=inventory&product=11` (243-ss-34, store `:212`).
  - The refill window, with the details host no longer closing before an
    action, left `?tab=inventory&product=11` (243-ss-33, store `:229`).
  - 243-ss-13/-14 (break: a `product=` link does not open the details): the
    product dialog had `no node`, Admin `:165`, store `:209`.
- **Fix commits:** `08ef4254`, `565bdd00`, `99deb6d9`.
- **Green:** `php artisan test` 692 passed;
  `node --test tests/staff-navigation.test.mjs` 9 passed; 243-ss-15, -16.
- **What changed:**
  - The server now writes the routed form: `/admin/orders?tab=all-orders&order=`,
    `/admin/products?tab=warehouse&product=`, `/store/fulfillment-tasks?allocation=`
    or `?order=`, and `/store/products?tab=inventory&product=`.
  - Stored links in the old path form still open: `notificationLocation()` in
    `staffRouter.mjs` maps `/orders/{id}` and `/products/{id}` per role.
  - A branch manager has no orders page, so an order opens its fulfillment
    tasks (owner question 2).
  - A product link opens the product's details window. Leaving it drops
    `product=` from the address, so the details do not reopen. That covers
    closing it, the refill window and an action that moves to another tab.
  - The details host closes before each action. The tab change used to rebuild
    the query from the same stale address and brought `product=` back; the hubs
    now drop it with the tab.
  - The refill path already dropped it, because the host closes the details
    first: 243-ss-12 passed that step before any fix. It was seen red by
    removing that close (243-ss-33).
  - A link no page matches keeps the panel open with «تعذّر فتح هذا الإشعار:
    صفحته غير متاحة.».
  - The stored allocated-order link `/store/order-fulfillment-tasks` already
    opened through its legacy alias. The unit test checks it; it was red when
    the alias was removed.

### N2: a settlement notification selects its record

- **Tests:** `staff-navigation.test.mjs:110`; Admin
  `notification-deep-links.e2e.ts:197`; store `notification-deep-links.e2e.ts:252`
  (online manager).
- **Seen red:**
  - Unit: `settlementId` `undefined !== 9`.
  - Admin: focus stayed `""`, expected `dashboard-settlement-2`.
  - Store: `""`, expected `dashboard-settlement-1`.
- **Fix commit:** `565bdd00`.
- **Green:** unit 9 passed; 243-ss-15, -16.
- **What changed:**
  - `buildNavigationOptions` reads `settlement=` as `settlementId`, as the
    pages expect.
  - The store seed has no settlement, so the store test has the online manager
    send one first.
  - The branch manager's form has unit coverage only.

### N3: a failed sign-out shows a message; realtime disconnects only after success

- **Tests:** Admin `staff-session.e2e.ts:137`; store `staff-session.e2e.ts:244`.
- **Seen red:**
  - 243-ss-1/-3: no alert in «قائمة الحساب» after a 500.
  - 243-ss-6/-7, sign-out fixed but the connection cut before the request:
    `expected "disconnected" to be "connected"`. That check is now Admin `:170`
    and store `:277`.
  - 243-ss-11/-12, the 500 held until the menu was closed: the menu alert had
    `no node`, Admin `:168` and store `:275`.
- **Fix commits:** `44b2a062`, `290e1114`.
- **Green:** 243-ss-15, -17.
- **What changed:**
  - Both contexts close the Reverb connection only after a 2xx or 401. Anything
    else, a rejected request included, returns `false`.
  - The menu stays open while signing out and says «تعذّر تسجيل الخروج، أعد
    المحاولة.».
  - A failure that lands after the menu was closed opens the menu again.

### N4: a failed «قراءة الكل» or single read shows a message

- **Tests:** Admin `notification-deep-links.e2e.ts:210`; store
  `notification-deep-links.e2e.ts:277`.
- **Seen red:**
  - 243-ss-1/-3: no alert in the panel after «قراءة الكل» failed.
  - 243-ss-6/-7, no toast wired: the single-read toast had `no node`.
  - 243-ss-11/-12, the 500 held until the panel was closed: the panel alert had
    `no node`, Admin `:234` and store `:301`.
- **Fix commits:** `64821847`, `290e1114`.
- **Green:** 243-ss-15, -16.
- **What changed:**
  - «قراءة الكل» reports inside the panel, and opens it again when the failure
    lands after it was closed.
  - A single read fails after the panel has closed on the way to the record.
    The app's existing toast says «تعذّر تعليم الإشعار كمقروء، أعد المحاولة.»
    (Admin `:240`, store `:307`).
  - The notifications stay unread.

### N5: every unread notification is reachable

- **Tests:** Admin `notification-deep-links.e2e.ts:244`; store
  `notification-deep-links.e2e.ts:311`.
- **Seen red:** 12 buttons, expected 15.
- **Fix commit:** `678ba952`.
- **Green:** 243-ss-15, -16.
- **What changed:**
  - The panel lists every notification it loads. Its list already scrolls
    (`max-height: 320px`).
  - The server returns every notification, unpaged.
  - Each app has a full notifications page that no route mounts
    (`Admin-panel/src/pages/admin/Notifications.jsx`,
    `store-manager-dashboard/src/pages/NotificationsPage.jsx`; owner
    question 1).

### M4: deleting a gallery photo asks for confirmation (Admin and online manager)

- **Tests:**
  - Admin: `product-gallery.e2e.ts:202-220` and `:299`,
    `real-size-uploads.e2e.ts:73-74`.
  - Store: `product-gallery.e2e.ts:167-184`, `real-size-uploads.e2e.ts:102-103`.
- **Seen red:**
  - Admin: no «تأكيد حذف الصورة 2» group. The last-photo test's delete went out
    on the first tap (`waitForResponse` timed out).
  - Store: no «Confirm deleting photo 2» group.
  - 243-ss-11/-12, Escape handling removed: Escape closed the whole edit window
    (`no node`, Admin `:216`, store `:180`).
- **Fix commits:** `6426321f`, and `41ca73b1` (the Escape steps).
- **Green:** 243-ss-15, -18, -19.
- **What changed:**
  - Only a saved photo in the live «تعديل البطاقة» gallery asks, because that
    delete is permanent.
  - Draft photos and a proposal's saved photos stay one tap: they are
    reversible until the form is sent. `products.e2e.ts` taps a proposal's
    saved photo once and passed in 243-ss-20.
  - The confirmation replaces the card's actions inline, like the coupon cards:
    «حذف هذه الصورة من المعرض نهائياً؟», «حذف», «إلغاء».
  - Focus goes to «إلغاء». Escape cancels without closing the window.
  - A modal was not used: the app `Modal` closes on any Escape at document
    level, so a nested one would close the edit window too.
  - **Needs owner design approval (prototype).**

### M5: a scene photo deleted from the gallery stops showing «مضافة إلى المعرض»

- **Tests:** Admin `product-gallery.e2e.ts:434`; store
  `product-gallery.e2e.ts:234-239`.
- **Seen red:** 243-ss-6/-7, the scene section as before: «مضافة إلى المعرض» /
  «Added to gallery» count expected 0, observed 1.
- **Fix commit:** `e647457a`.
- **Green:** 243-ss-15, -18.
- **What changed:**
  - The section remembers which gallery photo the saved scene became.
  - Once that photo is gone, the scene preview clears and «توليد المشهد» is
    offered again. The approved draft is published once, so it cannot be added
    a second time.

### Second round

A review after the first green asked for three more paths:

- a linked product's details actions;
- a failure that lands after its popover was closed;
- Escape on the delete confirmation.

The tests were extended first. Run 243-ss-11/-12 showed each new step red:

- the Escape steps through a deliberate break, since the Escape handling was
  already in place;
- the other steps on the shipped code.

Then came the fixes `99deb6d9` and `290e1114` and the test commit `41ca73b1`.
Three N1 steps had never been seen red, because an earlier step failed first
or the behaviour already worked:

- the linked details opening (broken on purpose in 243-ss-13/-14);
- closing the details (243-ss-32, -34);
- the refill window (243-ss-33).

## Messages

These texts are action-specific literals, not `apiErrorMessage`:

- «تعذّر تسجيل الخروج، أعد المحاولة.»
- «تعذّر تعليم الإشعارات كمقروءة، أعد المحاولة.»
- «تعذّر تعليم الإشعار كمقروء، أعد المحاولة.»
- «تعذّر فتح هذا الإشعار: صفحته غير متاحة.»

The reasons:

- The sign-out gets a `Response`, not a thrown request error.
- A dead link makes no request.
- For the reads, `apiErrorMessage`'s status copy (for example «حدث خطأ في
  الخادم، أعد المحاولة بعد قليل.» for a 500) would not say what failed.

No server `message` is shown anywhere. This departs from the brief's wording
("use `apiErrorMessage`"), so it is listed as owner question 6.

## Owner questions

1. The notifications pages in both apps are complete but routed nowhere. Route
   them (a header «عرض الكل» link, which needs a prototype) or delete them?
2. A branch manager's notification for an order without allocations opens
   «طلبات التجهيز», which cannot point at the order (its tasks carry no order
   id). Keep that, or drop the notification for such orders?
3. M4's inline confirmation inside the photo card is new UI: approve it or
   prototype another form.
4. M5 clears the scene once its photo is deleted. The alternative (keep the
   preview and re-publish the same draft) needs a backend change, because a
   published draft is saved only once.
5. `frontend/tests/*.test.mjs` (including `staff-navigation.test.mjs`) runs in
   no CI job.
6. The four header and toast messages are action-specific literals rather than
   `apiErrorMessage` copy (see "Messages"). Keep them, or switch to the generic
   status copy?

## Not verified

- The branch manager's settlement link has unit coverage only; the E2E seed has
  no branch settlement.
- No visual comparison was made of the inline confirmation or the header
  notices: none against a reference (there is none, see owner question 3) and
  none at a narrow width or in dark mode. E2E only checks their roles and text.

## Edits outside the lane's files

- `backend/tests/Feature/System/WholeSystemFlowTest.php`: its order-link
  assertion now expects the routed form.
- `Admin-panel/src/App.jsx`, `store-manager-dashboard/src/App.jsx`: the
  notification handler uses `notificationLocation()` and answers `false` for a
  link no page matches. The store `App.jsx` also shows the single-read toast.
- `Admin-panel/src/components/layout/AdminLayout.jsx`: the single-read toast.
- `AdminProductsHub.jsx`, `WarehouseInventory.jsx`, `ProductsHubPage.jsx`,
  `InventoryPage.jsx`: a `product=` link opens that product's details, and the
  hubs' details actions drop it. The admin-pages lane's B9 edits the same Admin
  files (risk of a merge conflict).
- Admin `product-gallery.e2e.ts`, `real-size-uploads.e2e.ts`; store
  `product-gallery.e2e.ts`, `real-size-uploads.e2e.ts`: the confirmation step.
- `frontend/shared/StaffHeaderControls.jsx`: its existing
  `react-hooks/set-state-in-effect` error is fixed (adjust state during
  render). The staff-messages lane's M7, which adds CI lint for `shared`, may
  touch the same lines.
