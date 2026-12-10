# Issue #230: the upload gaps #203 left

Branch `feat/implement-issue-230`, base `sandbox` at `b6c3840d`. All runs
were on the owner's Linux laptop on 2026-12-10, each E2E run on a fresh
`E2E_DATABASE_PATH`.

## Claims and evidence

| Claim | Evidence |
| --- | --- |
| Each upload path in the brief's table that has a window accepts a photo at its rule's maximum, through the window and the real backend | `tests/real-size-uploads.e2e.ts` in each app. Admin: a support reply and an internal message (5120 KB), the marketing scene's source (10240 KB), and a photo added while reviewing a branch's gallery proposal (5120 KB). Customer: a support request through «تواصل معنا» and its reply (5120 KB). Store manager: a branch's gallery proposal photo and one the online manager adds before approving it (5120 KB). Each step was red with its rule set 1 KB below the file: Admin failed at the reply, the message, the scene and the review (`expected 422 to be 201`/`200`); customer at the request, then, with only the reply's rule lowered, at the reply; store manager at the proposal, then, with only the review's rule lowered, at the review. |
| The server stores each message photo at the size sent | The message steps compare the response's `attachments[].size_bytes` with the file. Red when the client sent the photo 1 KB short (the server still answered 201), each at its own check (`expected [5241856] to equal [5242880]`): the Admin reply and internal message in one run, then the customer request and, in a second run, the customer reply. |
| Every message photo rule refuses 5121 KB | `MessagePhotoSizeLimitsTest`: staff support start and reply, internal message, contact-us, customer support start and reply. Each assertion was red at its own line with only its rule raised to `max:5122`. |
| Staff see every failed gallery save in their language | `frontend/shared/productGallery.test.mjs`: the last photo, a refused file, the five-photo limit, a gallery changed elsewhere, the primary's replacement, and one fallback for any other failure, in Arabic and English. Admin E2E: after another window deleted the other photo, deleting the last one shows «لا يمكن حذف الصورة الوحيدة المتبقية…» and the window reloads to the one photo the server kept. Red with the editor from `b6c3840d`, which showed the server's "A product must keep at least one image." |
| The test stand-ins serve the scene service's themes under their real names | `tools/dev/tests/scene-themes.test.mjs` compares `sceneThemes()` with `list_themes()` from `ai-services/scene-generation/app/themes.py` (7 themes). Red with the reader missing and with a reader broken on purpose. The reader stops on an entry it cannot read: fields in another order, or a key outside the id pattern (red before its entry count was loosened). The Admin and store-manager scene tests choose «جدار دمشقي عتيق» from the stand-in's list, with no browser stub of that list. |
| `docs/api.md` describes the custom-order photo as `StoreSpecialOrderRequest` checks it | An optional uploaded JPG, PNG or WEBP of at most 10 MB, sent as multipart; the response returns the stored path. `StoreSpecialOrderTest` sends a URL string and gets 422 with no order created; red (201) with the rule loosened to `nullable\|string`. |
| No large file is committed, and no new step is a live-model step | The photos are written at run time by `frontend/tests/support/realSizePhoto.mjs` into a temporary directory. No new test has the `live-model` tag or an agent step. |
| Full suites pass as CI runs them | On `5de4adc5`: customer 62/62 with `--exclude-tag live-model`; store-manager 67/67 through `npm run test:e2e:ci` and its standalone run 3/3 with `--strict-cache`; backend 635 passed and `composer lint` clean; dev-tools 87 passed. Admin failed 2 of 59 there: `signInStaff` passed a credential's password, an e2e Secret, into `browser.evaluate` (`POLICY_DENIED`). After the fix in `c5487708`, which changes only that Admin test helper, Admin passed 59/59. |

## Not covered or deviating

- **The single `image` field on the product-request routes has no window.**
  Every window sends `images[]` (`reviewRequestBody` in
  `frontend/shared/productGallery.mjs`), so no at-limit step can go through a
  window. Only `ProductUploadSizeLimitsTest` covers the field (5121 KB gets
  422). Whether to keep it as an API-only field, remove it, or accept that
  check is the owner's decision.
- **The photo on the "start a support conversation" routes has no window.**
  Staff start a conversation without a photo (`SupportInboxPanel`), and
  customers start one through «تواصل معنا». Only
  `MessagePhotoSizeLimitsTest`'s 5121 KB refusal covers
  `POST /api/staff/support-conversations` and
  `POST /api/customers/support-conversations`.
- The scene service is still a stand-in in these suites. It now lists the
  real themes, but the image it returns is its own; real generations are
  `npm run live:ai`'s job (ADR 0030).
- After a failed save, the edit window now reloads the gallery from the
  server. The brief asked only for the messages, but without the reload the
  window kept showing two photos while it said the last one must stay.
- Not read in a browser: how the new messages look in the window. The E2E
  steps check their text only.
- No live agent step ran: every run used `--exclude-tag live-model`, so this
  branch made 0 model calls. The two `live-model` tests in files it changed,
  Admin's "photos uploaded at the size limit show in the edit window" and the
  customer's "a custom order rejection tells the customer what to fix", keep
  their own steps unchanged, but they did not run here.
- The suites did not all run on one commit: customer and store-manager on
  `5de4adc5`, and Admin on `c5487708`, which changes only an Admin test helper.
  The commits after these are documentation.
