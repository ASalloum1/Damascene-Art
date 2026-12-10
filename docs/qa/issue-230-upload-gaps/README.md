# Issue #230: the upload gaps #203 left

Branch `feat/implement-issue-230`, base `sandbox` at `b6c3840d`. All runs
were on the owner's Linux laptop on 2026-12-10, each E2E run on a fresh
`E2E_DATABASE_PATH`. Round 3 ran after the owner approved the «دعم الزبائن»
design and it was ported.

## Owner decisions (2026-12-10)

- The old single `image` field on the product-request routes is removed: each
  route refuses it with 422.
- The gallery window's reload after a failed save is approved (it was not in
  the brief).
- The staff «محادثة دعم جديدة» form gets a photo button inside #230. Its design
  came from a separate `/prototype` session (`docs/agents/approved-ui.md`).
- From that prototype the owner approved layout **B** for the whole «دعم الزبائن»
  tab and photo control **C** ([approval on #230](https://github.com/ASalloum1/Damascene-Art/issues/230#issuecomment-7591908469)):
  - **Reference:** branch `prototype/230-support-start-photo`, commit
    `dda614cd327f1525d13a3c985bc739e2625a1a62`, page
    `/admin/messages?tab=support&variant=B`; the online manager's
    `/store/messages?tab=support&variant=B`.
  - **Also decided:**
    - A first message may be a photo alone.
    - In every Messages tab the reply row sits on one level with an icon-only
      send, the work area does not lift on hover, and disabled secondary
      buttons look disabled.

## Claims and evidence

| Claim | Evidence |
| --- | --- |
| Each upload path in the brief's table that has a window accepts a photo at its rule's maximum, through the window and the real backend | `tests/real-size-uploads.e2e.ts` in each app. Admin: a support reply and an internal message (5120 KB), the marketing scene's source (10240 KB), and a photo added while reviewing a branch's gallery proposal (5120 KB). Customer: a support request through «تواصل معنا» and its reply (5120 KB). Store manager: a branch's gallery proposal photo and one the online manager adds before approving it (5120 KB). Each step was red with its rule set 1 KB below the file: Admin failed at the reply, the message, the scene and the review (`expected 422 to be 201`/`200`); customer at the request, then, with only the reply's rule lowered, at the reply; store manager at the proposal, then, with only the review's rule lowered, at the review. |
| The server stores each message photo at the size sent | The message steps compare the response's `attachments[].size_bytes` with the file. Red when the client sent the photo 1 KB short (the server still answered 201), each at its own check (`expected [5241856] to equal [5242880]`): the Admin reply and internal message in one run, then the customer request and, in a second run, the customer reply. |
| Every message photo rule refuses 5121 KB | `MessagePhotoSizeLimitsTest`: staff support start and reply, internal message, contact-us, customer support start and reply. Each assertion was red at its own line with only its rule raised to `max:5122`. |
| The product-request routes refuse the old single `image` field | `ProductRequestWorkflowTest::test_every_product_request_route_refuses_the_old_single_image_field`: the branch request, both direct additions and both reviews answer 422 on `image`, and the pending request stays pending. Red before the change (the branch request answered 201), then each later line red at its own line with only its rule loosened to `nullable` (`200` on the reviews, no `image` error on the direct additions). |
| Staff see every failed gallery save in their language | `frontend/shared/productGallery.test.mjs`: the last photo, a refused file, the five-photo limit, a gallery changed elsewhere, the primary's replacement, and one fallback for any other failure, in Arabic and English. Admin `tests/product-gallery.e2e.ts`: after another window deleted the other photo, deleting the last one shows «لا يمكن حذف الصورة الوحيدة المتبقية…» and the window reloads to the one photo the server kept. Red with the editor from `b6c3840d`, which showed the server's "A product must keep at least one image."; seen red again there after the test moved from the real-size file. |
| The test stand-ins serve the scene service's themes under their real names | `tools/dev/tests/scene-themes.test.mjs` compares `sceneThemes()` with `list_themes()` from `ai-services/scene-generation/app/themes.py` (7 themes). Red with the reader missing and with a reader broken on purpose. The reader stops on an entry it cannot read: fields in another order, or a key outside the id pattern (red before its entry count was loosened). The Admin and store-manager scene tests choose the theme by the names `frontend/tests/support/sceneTheme.mjs` reads from that same file, with no browser stub of the list. |
| `docs/api.md` describes the custom-order photo as `StoreSpecialOrderRequest` checks it | An optional uploaded JPG, PNG or WEBP of at most 10 MB, sent as multipart; the response returns the stored path. `StoreSpecialOrderTest` sends a URL string and gets 422 with no order created; red (201) with the rule loosened to `nullable\|string`. |
| No large file is committed, and no new step is a live-model step | The photos are written at run time by `frontend/tests/support/realSizePhoto.mjs` into a temporary directory. No new test has the `live-model` tag or an agent step. |
| A staff member can start a support conversation with a photo alone at the size limit, through the «محادثة دعم جديدة» dialog | Admin `tests/real-size-uploads.e2e.ts` ("an admin starts a support conversation with a photo alone, then replies with one, at the size limit"). The dialog shows a 5120 KB photo as «5 ميغابايت من 5 ميغابايت», then refuses one 1 KB larger with its size and the limit and keeps the first. It then starts the conversation with a 5120 KB photo and no text: the stored message has a null body, `attachments[].size_bytes` equals the file, and the thread shows the photo. Red twice: with the client check removed, the over-limit message never appeared; with the photo left out of the request, the start answered 422 (`expected 422 to be 201`). |
| A failed start explains itself inside the dialog and keeps what was typed | Admin `tests/support-inbox.e2e.ts`: a stubbed 503 on the start shows "Support is unavailable right now." in the dialog's alert, and the subject stays filled. Red with the error sent to the page banner behind the modal (no alert in the dialog). |
| The «دعم الزبائن» tab follows layout B: grouped list, start dialog, claim bar, closed and locked banners | Admin `tests/support-inbox.e2e.ts` starts a thread in the dialog, which leaves it claimed by the starter, replies with a photo and closes it. The thread then sits in the «مغلقة» group, collapsed until its toggle opens it. In English at 390 px the test reopens it and finds «Claim conversation» again with no «Release»; the dialog fits the phone screen and Escape cancels it. Store manager `tests/support-and-fulfillment.e2e.ts`: the online manager claims and replies. Once the admin takes the conversation over, the online manager finds it under «With a colleague», where the locked banner replaces the reply box, «Claim conversation» and «Close». Red twice: with «مغلقة» open from the start (`aria-expanded` "true"), and with the locked banner switched off (no banner text). The look is checked in the comparison below. |
| At 390 px the support header leaves no «·» hanging, in Admin and for the online manager | `supportHeaderAtPhoneWidth` in both support tests reads the header in English dark at 390 × 844: name and email do not overlap, the dot is hidden, and the page has no side scroll. Red with the phone rule switched off (`dotShown: true`). |
| The customer sees a conversation a staff member started with a photo alone | customer-guest `tests/customer-support.e2e.ts` ("a support conversation started with a photo alone shows the photo to the customer"): the list row reads «صورة مرفقة», the photo loads, and the bubble has no text. Red with that fallback removed: the row showed only the subject, date and status. |
| Round 1: full suites pass as CI runs them | On `5de4adc5`: customer 62/62 with `--exclude-tag live-model`; store-manager 67/67 through `npm run test:e2e:ci` and its standalone run 3/3 with `--strict-cache`; backend 635 passed and `composer lint` clean; dev-tools 87 passed. Admin failed 2 of 59 there: `signInStaff` passed a credential's password, an e2e Secret, into `browser.evaluate` (`POLICY_DENIED`). After the fix in `c5487708`, which changes only that Admin test helper, Admin passed 59/59. |
| Round 2: the files changed after the owner's review pass | On `4fa2c36f` (shared test helpers, the moved test, the removed field): Admin's five changed files 22/22 with `--exclude-tag live-model`, counting the sign-in setup, (product gallery, real-size uploads, scene source, orders and reviews, warehouse allowances); store-manager's nine changed files each on its own database with `--strict-cache`, as its isolated runner does, all passed (real-size uploads, scenes, scene source, daily log, restock, order fulfilment, branch settlements, returns, phone pairing); backend 636 passed and `composer lint` clean. The store-manager plan still lists 67 tests in 32 runs. |
| Round 3: full suites pass after the port | On `2563bb69`, with the two support tests' new steps already in the working tree; `fff4e39f` committed them unchanged, and the customer suite does not load either file. Customer 63/63 and Admin 59/59, both with `--exclude-tag live-model`. Store manager 67/67 in 32 runs through `npm run test:e2e:ci`, the revocation test in its own run (7.5 s), and its standalone run 3/3 with `--strict-cache`. Backend and dev-tools were not rerun: no commit since round 2's `4fa2c36f` touches `backend/` or `tools/`. |
| Round 4: the branch still passes after merging `sandbox` with #96 (`c5d63aec`) | On the merge `40acea24`. Conflicts: #96's linked-record labels («تقييم المنتج», «تقييم المتجر») moved into `supportInbox/supportInboxText.js`, and the customer E2E config keeps both branches' customers. Backend 689 passed and `composer lint` clean; each app's lint has no errors and builds. Admin 19/19 with `--exclude-tag live-model`, counting the sign-in setup (support inbox, internal messages, real-size uploads, and #96's review moderation, which opens a support thread from a review and finds «تقييم المنتج Mosaic Mirror»). Store manager, each file on its own database with `--strict-cache`: support and fulfilment, internal messages, and the revocation test in its own run, each passed; real-size uploads 4/4 and review moderation 3/3, both counting the setup. Customer suite 96/96 with `--exclude-tag live-model`. The merge reaches the support tab only through those labels and #96's darker light-mode `--color-text-secondary` (`#6A625C`, a contrast fix from #96). The layout is untouched, so the comparison was not repeated; its screenshots show the lighter grey from before the merge. |

## Design comparison: layout B and photo C

- **Reference:** `prototype/230-support-start-photo` at `dda614cd`, `?variant=B`
  with photo C. **Application:** the tree committed as `d98bfb76`; later
  commits change only tests and docs.
- **Scenario:** the same seeded conversations on both sides, one in each group,
  for the Admin and for the online manager, and a 1 KB photo for the dialog
  states. One scratch E2E script captured both sides at 1280 × 900,
  1024 × 768 and 390 × 844, in Arabic light and English dark, after the page
  and its fonts had loaded.
- **Verdict:** a review agent that did not write the port compared all 20
  pairs (16 Admin, 4 online manager) at concept level and found no deviation.
  Its first pass found 3 pairs captured mid-load and a fallback font on the
  online manager's side; the capture now waits for both, and the retaken pairs
  match.
- **Differences that are not deviations:**
  - The app's subtitle describes the support tab. The handoff listed the
    prototype's internal-tab subtitle as an old bug.
  - The prototype's floating variant switcher is gone.
  - The app's over-limit message says 5.1 MB where the prototype rounded to 5.
  - English previews in the Arabic list now sit on the left with their
    punctuation in place. The prototype put "?" and "." at the wrong end, and
    split the sender's name from the date.
- **Committed pairs** in [`comparison/`](comparison/), prototype on the left
  and app on the right:

  | File | Shows |
  | --- | --- |
  | `admin-1280-ar-light-unclaimed.jpg` | the claim bar, the previews and the meta line |
  | `admin-1280-ar-light-colleague.jpg` | take over and release |
  | `admin-1280-ar-light-closed.jpg` | the closed banner with «إعادة فتح», and «مغلقة» opened |
  | `admin-1280-ar-light-dialog-empty.jpg` | the start dialog with the empty drop zone |
  | `admin-1280-ar-light-dialog-too-large.jpg` | the chosen photo's row and the over-limit error |
  | `admin-390-ar-light-list.jpg` | the grouped list on a phone, Arabic |
  | `admin-390-en-dark-list.jpg` | the grouped list on a phone, English dark |
  | `admin-1280-ar-light-internal-reply-row.jpg` | the reply row on the internal tab (identical on both sides) |
  | `online-manager-1280-ar-light-locked.jpg` | the online manager's locked banner and a colleague's preview |

- **Not captured:** the drop zone while a file is dragged over it, the
  «جارٍ البدء...» sending state, Arabic dark, and English light.

## Not covered or deviating

- **Dropping a photo on the dialog's drop zone is untested.** The tests choose
  the file through its input; the drop handler shares the same check, but no
  run dropped a file.
- **The customer's "start a support conversation" route has no window.** The
  customer app starts conversations through «تواصل معنا» (tested at 5 MB) and
  never calls `POST /api/customers/support-conversations`; only the 5121 KB
  refusal covers it.
- The scene service is still a stand-in in these suites. It now lists the
  real themes, but the image it returns is its own; real generations are
  `npm run live:ai`'s job (ADR 0030).
- Not read in a browser: how the gallery's new error messages look in the
  window. The E2E steps check their text only.
- **No E2E test presses the admin's «تولّي الاستلام» (take over) button.** The
  online manager's test takes the conversation over through the API, then
  checks what the online manager sees; the button shows in the comparison
  (`admin-1280-ar-light-colleague.jpg`).
- **Seen in the comparison, outside this issue:**
  - Also in the prototype, so it belongs to the app shell: at 1024 × 768 the
    sidebar footer covers the active «الرسائل» item, and the English sidebar
    clips "Damascene Art".
  - App only: the new English subtitle leaves "clash." alone on its last line
    at 1280 and 390 px. This is copy for the planned polish pass.
- The design comparison is at concept level, by a review agent; the owner has
  not compared the screenshots.
- During the port, store manager's revocation test ("revoked and logged-out
  authenticated WebSockets receive zero future private deliveries") twice
  timed out waiting 15 s for a page's load event. It passed on the shared code
  from before the port, on a rerun, and in round 3 (7.5 s). It looks like load
  on the machine; it was not investigated further.
- No live agent step ran: every run used `--exclude-tag live-model` or had no
  agent step, and the one cached agent step left in round 3's customer suite
  replayed from its recording, so this branch made 0 model calls. The two `live-model` tests in
  files it changed, Admin's "photos uploaded at the size limit show in the edit
  window" and the customer's "a custom order rejection tells the customer what
  to fix", keep their own steps unchanged, but they did not run here.
- Some older copies of the CSRF-token reader remain. They predate this branch
  and the review did not flag them:
  - Admin: 5 lines in `staff-session`, `product-gallery`'s card-edit review and
    `warehouse-allowances`.
  - Store manager: `internal-messages`, `support-and-fulfillment` (whose new
    take-over step follows the file's own pattern) and
    `pos-draft-recovery`. There the page code signs in or reads the customer
    cookie first, and part of it runs in the isolated revocation test.
  - Customer: 5 lines in 3 files, which read the customer cookie.
