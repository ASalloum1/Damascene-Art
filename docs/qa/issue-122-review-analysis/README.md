# Issue #122: review emotion analysis on the staff review screens

Branch `feat/134-122-review-analysis`, from `origin/feat/implement-134`. All runs
were on the owner's Linux laptop on 2026-12-11. Each E2E run had its own fresh
`E2E_DATABASE_PATH` and ran behind the shared E2E lock. No model was wired
(#235 does that), and no run made a network call to an AI service.

## Design reference

- **Approved design:** prototype design **A** from #238, branch
  `prototype/review-analysis` at `d6b7cbe9`, pages `/admin/reviews?variant=a`
  (Admin) and `/store/reviews?variant=a` (online manager).
- **Ported, not redrawn:** the prototype commits `2dbe4764`, `fa6977ac`,
  `642e01b9` and `d6b7cbe9` were cherry-picked. Variants B and C, the switcher
  bar, the stand-in data and the `?variant=`/`?state=` switches were then
  removed. Design A's strip (kind switch, «تحتاج متابعة» toggle, emotion picker),
  row badges and the panel's analysis card stay as designed.

## Owner rules and where each is recorded

| Rule | Where |
| --- | --- |
| 1. «تحتاج متابعة» gathers anger, disgust and sadness, set in server config | ADR 0033; `backend/config/review_analysis.php`; glossary "Review that needs follow-up" |
| 2. The review-status filter and the emotion filter are independent | ADR 0033; `frontend/shared/reviewAnalysis/InlineAnalysis.jsx`; Admin `tests/review-analysis.e2e.ts` |
| 3. Service down: one notice; stored results stay; the rest read «بانتظار التحليل»; moderation is untouched | ADR 0033; glossary "Pending analysis"; both apps' E2E |
| 4. A rating without text is never sent to the model, and no emotion comes from stars | ADR 0033; glossary "Rating without text"; `ReviewEmotionAnalysisTest` |
| 5. The emotion list comes from the server (six + neutral today, up to 17 after #247), with a label fallback | ADR 0033; glossary "Emotion analysis"; `frontend/shared/reviewAnalysis/emotionMap.js` |
| 6. Admin `.page-enter` must not trap the phone review sheet | `frontend/Admin-panel/src/styles/global.css` comment; Admin `tests/review-analysis.e2e.ts`; this record |
| #94 §3 storage and roles | ADR 0033 |
| Digits 0–9 on the review screens and the switch board, Arabic plural wording kept | `frontend/shared/reviewModeration/reviewModerationModel.js`; this record (deviation from #96's look) |

## Claims and evidence

This table records #122's run of 2026-12-11, before a model was wired. #235 then bound Jev ([ADR 0052](../../../decisions/0052-laravel-calls-jev-for-review-emotions.md)), and the `live-model` checks of the emotion colours came with the spec's final QA (2026-12-22).

| Claim | Evidence |
| --- | --- |
| One analyser interface; production binds an unavailable analyser; tests inject a fake | `ReviewEmotionAnalyser`, bound to `UnavailableReviewEmotionAnalyser` in `AppServiceProvider`; `tests/Fakes/FakeReviewEmotionAnalyser.php`. No fixed results in production code or the dev seed: a fresh dev seed queues no jobs and stores no result. |
| Analysis never blocks or fails a save; while no model answers, nothing fails and nothing is logged | `ReviewEmotionAnalysisTest`: a review saved through the database queue and `queue:work` stays pending, with no `failed_jobs` row and no warning or error logged. A model that throws leaves the review pending with one warning. Each test was seen red with the code it guards broken on purpose. |
| A text edit re-queues; a stars-only edit keeps the result; a stale result is dropped | `ReviewEmotionAnalysisTest` (3 tests), each seen red. |
| `reviews:analyse-pending` queues pending text reviews and warns when no model answers | `ReviewEmotionAnalysisTest` (2 tests); the command is documented in ADR 0033. |
| The migration marks existing rows without text as «تقييم بلا نص» and the rest as pending | `ReviewAnalysisMigrationTest`. |
| Only the Admin and the online manager see analysis; branch managers get 403; customer routes carry none | `ReviewAnalysisAccessTest`: Admin and online-manager lists carry analysis; branch-manager routes answer 403/404; the product page reviews, home testimonials and the customer's own reviews carry no analysis key and no model id. Store-manager `tests/review-moderation.e2e.ts`: a branch manager's `/store/reviews` shows 403, sends no review request, and a direct fetch of the online-manager route answers 403. |
| Design A on both screens: kind switch, follow-up toggle, emotion picker, row badges, analysis card | Admin `tests/review-analysis.e2e.ts` (6 tests) and `tests/review-moderation.e2e.ts`; store-manager `tests/review-moderation.e2e.ts` (online manager, Arabic light desktop and English dark phone). |
| States: loading, empty, pending analysis, service down, no text | Admin `tests/review-analysis.e2e.ts` ("loading and no reviews yet", "no Jev key", "stars without text", "a model answering": no notice, and an unknown emotion key still shows through the fallback). |
| Digits 0–9 in Arabic and English | `hasArabicDigits` checks in both apps' review E2E. |
| Rule 6: after scrolling, a lower review's phone sheet fills the screen | Admin `tests/review-analysis.e2e.ts` checks the sheet's box equals the 390×844 viewport. Red before the fix (`top -1177`, then `top -1144` with the first fix, which only ended the keyframes on `transform: none`); green after the animation stopped filling forwards (`5de195d5`). The store-manager test runs the same check; it was red (`top -320`) with that app's page animation made valid on purpose (below). |
| Full suites pass | Round 1 (on `200d5d03`): Admin 76/77 with `--exclude-tag live-model`. The one failure was `staff-session.e2e.ts`, which looked for a store rating while the list now opens on product reviews (fixed in `2e12c772`). Store manager: 74/74 business tests through `npm run test:e2e:ci`, and its standalone run 3/3 with `--strict-cache`. Its first attempt stopped at group 25 because `/tmp` (a 16 GB RAM disk) was full; the rerun put its temporary files under `/home` with `TMPDIR`. Final round (on `3a1302b2`; merging `origin/feat/implement-134` at `116394b1` brought nothing new): backend 703 passed and `composer lint` clean, both apps' lint without errors, both builds pass, Admin 77/77 and customer-guest 96/96, both with `--exclude-tag live-model`. The full backend run first failed once in `ReviewEmotionAnalysisTest`: the in-test `queue:work` stopped at its default 128 MB memory limit (exit code 12). Fixed in `3a1302b2`. Store manager was not rerun: nothing it runs changed after round 1. |
| No model calls | No new or changed test has an agent step or the `live-model` tag; every report shows `modelTokens: 0`. |

## Design self-check against design A

This is the implementer's own concept-level check. The separate reviewer's
comparison is recorded under "Independent design comparison" below.

- **Scenario:** prototype worktree at `d6b7cbe9` with `?variant=a` and its
  stand-in reviews, against this branch's E2E fixture (seeded analysis rows). Both
  served by `frontend/store-manager-dashboard/scripts/e2e-stack.js` on free
  ports and captured with one `playwright-cli` script: Arabic light at 1280×900,
  English dark at 390×844 (queue, then the first review's panel), for the Admin
  and the online manager.

| Pair | Prototype | Built | Concept |
| --- | --- | --- | --- |
| Admin, Arabic light, desktop | ![](001-proto-admin-ar-light-1280.png) | ![](002-built-admin-ar-light-1280.png) | Same strip, summary, filters, queue and panel. |
| Admin, English dark, phone queue | ![](003-proto-admin-en-dark-390-queue.png) | ![](004-built-admin-en-dark-390-queue.png) | Same. |
| Admin, English dark, phone panel | ![](005-proto-admin-en-dark-390-panel.png) | ![](006-built-admin-en-dark-390-panel.png) | The prototype's sheet is trapped below the page (the rule-6 bug); the built sheet fills the screen. |
| Online manager, Arabic light, desktop | ![](007-proto-online-ar-light-1280.png) | ![](008-built-online-ar-light-1280.png) | Same; no star distribution, as in the prototype. |
| Online manager, English dark, phone queue | ![](009-proto-online-en-dark-390-queue.png) | ![](010-built-online-en-dark-390-queue.png) | Same. |
| Online manager, English dark, phone panel | ![](011-proto-online-en-dark-390-panel.png) | ![](012-built-online-en-dark-390-panel.png) | Same. |

### Gap audit per screen and role

- **Admin `/admin/reviews`:** every design A element is present and works. The
  first row differs only because the data differs: the fixture's first review is
  pending, while the prototype's is an analysed stand-in.
- **Online manager `/store/reviews`:** the same, without the star distribution,
  as designed.
- **Branch manager:** no review screen (403), by design.

### Deviations

- **Service down (rule 3):** the built screen shows the «التحليل غير متاح» notice
  under the strip whenever the server reports no model. The prototype's stand-in
  showed results instead. Today no model is wired, so the notice is always on.
- **Digits 0–9:** the review screens and the switch board write numbers with
  0–9 in Arabic too (#96's look used Arabic-Indic digits). The Arabic plural
  wording stays.
- **Wording:** «تقييم بلا نص» / "Rating without text" replaces the prototype's
  copy for stars-only reviews.
- **Pending card on a phone:** the hourglass sits on its own line above the
  sentence, while the desktop panel shows them on one line. This is a small
  visual difference, left for the planned polish pass.

## Found outside #122, fixed since

- **Store-manager page animation never runs:** `animation: pageFadeIn
  var(--transition-slow) ease both;` gets two timing functions, because
  `--transition-slow` is `320ms ease`. The browser drops the whole declaration.
  If it were made valid with the forwards fill kept, it would trap the phone
  review sheet like Admin's did; the store-manager E2E catches that. Fixed under
  #134 without a forwards fill (`e7d8ad9b`), so those pages now fade in.
- **Real-size test photos leak:** `frontend/tests/support/realSizePhoto.mjs`
  makes a `damascene-real-size-*` folder in the temp directory and never
  removes it. 194 such folders (4.3 GB) had piled up in `/tmp` and helped fill
  it during this run. Fixed since: callers register `afterEach(removeRealSizePhotos)`.

## Blind spots

- A real model: #235.
- The independent comparison's own gaps, listed below.

## Independent design comparison

- **Who and when:** a separate reviewer agent, not the implementer, compared
  implementation `717decf6` with prototype `d6b7cbe9` at `?variant=a` on
  2026-12-11. It covered Arabic and English, light and dark, desktop and a
  390 px phone.
- **Verdict:** no concept-level gaps.
  - `/admin/reviews` (Admin) and `/store/reviews` (online manager) match design
    A, with the intended deviations below.
  - The physical store manager gets no reviews link, the 403 page, and 403 from
    `/api/online-manager/reviews`.
- **Rule 6 is confirmed:** after scrolling, the phone review panel covers the
  full 390×844 screen for both roles, where the prototype's Admin panel opened
  off-screen.

### Intended deviations, each seen on screen

- Independent status and emotion filters.
- Stored results, the toggle and the picker stay visible during the
  service-down notice.
- «بانتظار التحليل», and «تقييم بلا نص» / "Rating without text" (the prototype
  said «بلا نص يُحلَّل»).
- No stand-in data or switcher.
- Digits 0–9 in Arabic, a reversible departure from #96.

### Small differences

- The hourglass in the phone pending card wraps onto its own line; left for the
  planned polish pass.
- The fixture's product reviews show «عميل غير محدد».

### Not verified

- The loading and empty states against the prototype.
- The 17-emotion list.
- A real model.
- The service-available screenshots: captured but not viewed.
- The phone full-page captures: cut below the first screen.

### Screenshots

Kept outside the repository, in `/tmp/claude-1000/rev122/`.
