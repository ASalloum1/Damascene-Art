# Issue #146: live AI round evidence

Branch `feat/146-live-ai-round`, base `sandbox` at `929978cd`. All runs were on the owner's Linux laptop on 2026-12-09, against the real chatbot (`gemini-3.5-flash`), visual search (`facebook/dinov2-large`) and scene generation (`gemini-3.1-flash-lite-image`, `minimal` thinking per ADR 0026) through Laravel. The test agent was `chatgpt.responses/gpt-6-luna`.

How the round works, and why: [ADR 0030](../../../decisions/0030-live-ai-round-isolated-dataset.md). Run it with `npm run live:ai` ([README](../../../README.md#the-whole-application-with-one-command)). Each round's report, e2e output and service logs stay in its folder under `~/.local/share/damascene-art/live-146/rounds/`, outside the repository.

## Rounds

| Round | Commit | What ran | Result |
| --- | --- | --- | --- |
| `2026-12-09T14-54-53-049Z` | `312d9850` | Visual search, chat and permissions, no generation | 9 of 9 passed (8 tests and the session setup) |
| `2026-12-09T14-57-49-131Z` | `312d9850` | The chat limit test, stopped with SIGINT mid-run | Runner exited 130; no e2e, browser or stack process left, lock free |
| `2026-12-09T15-08-27-761Z` | `312d9850` | The same, stopped with SIGTERM | The 5 processes of e2e's group gone, stack stopped, lock free |
| `2026-12-09T15-09-24-346Z` | `312d9850` | **The full round** | 12 of 13 passed. The leave test failed on a misplaced check (Findings, 2), so its report marks five cases failed: leaving mid-generation and the four combinations that test also carries |
| `2026-12-09T15-16-04-833Z` | `76354440` | The leave test after moving that check | Passed |
| A temporary live folder and storage path | `774335c2` | A dataset base built from nothing, stopped with SIGINT while visual search indexed it | Runner exited 130; nothing on port 18002, no visual-search process; the development database, the real base and `backend/storage/app/public` (247 files) unchanged. The half-built `base.building` folder stays until the next build removes it |
| `2026-12-09T16-00-50-530Z` | `774335c2`, then `a2b15e37` | `--serve` with `SCENE_CUSTOMER_EDIT_PER_MINUTE=1`, for the scene breaks (Seen red) | Three breaks, three failing runs; SIGINT stopped the stack with nothing left running. `--serve` writes no report: the runs' redacted e2e output, path A's trace (e2e cleared B's and C's at each new run) and the scene calls each side logged are saved in the round's `scene-breaks/` folder |
| `2026-12-09T16-21-08-144Z` | `0b946884` | `--serve`, for the leave-test break the owner approved as a 13th generation | One failing run; nothing left running. Its e2e output, trace and scene calls are in the round's `scene-breaks/` folder |
| `2026-12-09T17-06-50-908Z` | `89537a58` | Visual search only, with a secrets file of two fake values that the logs print, and the e2e limit cut to 60 s | Passed in 51 s, so the limit did not fire; both values read `[redacted]` in `launcher.log`, `e2e.log`, the service-log copies, `report.md` and the `report.json` copy, and in the dev tools' own logs, with no leak in any file |
| `2026-12-09T17-08-27-876Z` | `89537a58` | Visual search only, with the e2e limit cut to 25 s | The limit fired inside the unavailable-service test, while visual search was paused. Nothing was left running or paused, and the lock was free. The report said the tests did not run (Findings, 5) |
| `2026-12-09T17-10-45-646Z` | `89537a58` and the fix | The same | The same stop; the report now lists the two passed cases, marks the interrupted one unverified and copies e2e's output |

The rounds ran before the branch history was split into single-topic commits; each commit named here has the same tree as the one the round ran at.

The full round's own report reads **Not ready**, because the leave test failed there. That test passed alone after the fix. Every case therefore has passing evidence, but no single round has every case passing (see Not covered or unverified).

## Claims and evidence

From the full round unless noted. Each check is a locator or server-state assertion; a vision judgment adds a model's reading of the screen where a locator cannot say it.

| Claim | Evidence |
| --- | --- |
| A customer's other photo of a real product finds it, and its card leads to the product page | Result-card test: the product in the top 5, card name, price and match percentage, the product page URL after the tap, a vision judgment that the card photo matches (1 live call) |
| A newer photo cancels the search in flight | Fetch observer `{started: 2, aborted: 1, settled: 1}`; the cards equal the newer response's products, in its order |
| An unresponsive service shows the unavailable state, and retry recovers | Visual search paused (SIGSTOP), Laravel's 503 after 30 s, the Arabic unavailable state, retry 200 once resumed |
| The chat reply is formatted | The list items and bold spans the drawer rendered equal those in the raw reply, with no raw `**` or `#` left; a vision judgment (1 live call) |
| Chat history survives close, reopen and reload | Drawer text identical after each |
| The real chat limit shows its message, and retry answers | Real 429 `rate_limited`, the limit message, then 200 on retry once the minute passed |
| Path C: one generation per double submit, ready to download and order | Two clicks in one task: 1 request, +1 `customer_scene_edits` row, +1 service call; JPEG download of 728,727 bytes (under `CUSTOMER_EDIT_MAX_BYTES`); the custom order saved with the scene as its photo; a vision judgment (1 live call) |
| Leaving mid-generation keeps the new page | Request aborted in the browser, the page stays on `/` with no scene and no alert. Recorded twice: the service still answered 200 and the scene row was kept (Findings, 1) |
| Path B: an Admin marketing scene saved to a real product's gallery | Product 59: gallery +1, not primary, shown on the customer product page; a vision judgment (1 live call) |
| Path A: a branch request scene approved once | Request `PR-000001`: Admin approval added it once, not primary; a vision judgment (1 live call) |
| English, dark, phone width, 0-9 digits | Tagged tests: `dir`, the dark drawer surface, no horizontal scroll at 390 px, no Arabic-Indic digit on the AI pages |
| Permissions | Guest and branch manager refused (401, 403) and the editor shows sign-in; a customer gets themes (200) but no staff generation (401) |
| Live test-agent calls are counted apart from replays | 6 live calls in 6 steps and 0 replays (full round); 3 in the shakedown |
| No stand-in in covered paths | No `browser.route`, `route.fulfill` or `unroute` in `tests-live/`; Laravel's service URLs point at ports 18001 to 18003, and each real service's own access log shows the requests (chatbot 3, visual search 4, scene 10) |
| Browser errors | 59 in the full round, 0 unexplained |

## Seen red

Each break was made on purpose in the running stack, run, and reverted:

| Break | Test that failed, and how |
| --- | --- |
| `useVisualSearch` no longer aborts the search a newer photo replaces | Superseded search: `expected {"started":2,"aborted":0,"settled":0} to equal {"started":2,"aborted":1,"settled":0}` |
| `ResultsGrid` shows the cards in reverse | Superseded search: `expected ["مرايا 3","مراية صدف 1","مرايا 4"] to equal ["مرايا 4","مراية صدف 1","مرايا 3"]` |
| `useVisualSearch` maps a 599 instead of a 503 to the unavailable state | Unavailable service: the unavailable heading never showed |
| `ResultCard` prints `100$` instead of `100 $` | Result card: `expected text containing "100 $"` |
| The chat bubble renders list items as `span` | Formatted reply: `expected {"items":0,"bold":4} to equal {"items":4,"bold":4}` |
| Laravel no longer refuses a branch manager's catalog-product scene (`abort_if` commented out) | Permissions: `expected 422 to be 403` (the request then failed validation, before any generation) |
| The chat drawer no longer reads its saved transcript | Chat history: the drawer was empty after the reload |
| `useChatbot` maps a 499 instead of a 429 to the limit message | Chat limit: the limit message never showed |
| `judgeScreen` given a false claim ("the reply is written entirely in English") | `ASSERTION_FAILED`: "The assistant's visible reply is in Arabic … so it is not written entirely in English." |
| The scene tests' backend limit pattern no longer matches | `e2e list` fails to collect `scenes.e2e.ts`, before any generation |
| `SceneEditorPage` drops its in-flight guard, so two clicks in one task send two requests. The stack ran with a customer limit of 1 a minute, so Laravel refused the second before the service (1 generation) | Path C: the scene never showed (`expect.toBeVisible failed`); Laravel logged two requests, the service one provider call |
| `ProductImageGalleryService::addMarketingScene` makes a saved scene the product's primary image | Path B: `expected 1 to be 0` (the saved scene's `is_primary`) |
| `ProductRequestGalleryService::preparePublication` publishes the request's scene as the primary image | Path A: `expected true to be false` (the approved scene entry's `is_primary`) |
| The scene editor no longer aborts its request when the customer leaves | Leave test: `expected {"started":1,"aborted":0,"settled":0} to equal {"started":1,"aborted":1,"settled":0}` |

**Not seen red**: path C's download and order handoff (the break stopped the test before them), the customer-session permissions test, the English chat test, and the chat drawer's close-and-reopen check (the transcript break above failed only at the reload).

## The #136 inventory

#136 proved these with stand-ins or locally and deferred the real-AI part to this issue ([final reconciliation](../../audits/react-136/final-reconciliation.md), [storefront ledger](../../audits/react-136/customer-storefront.md)):

| #136 item | What #136 proved | Real-AI check owed | Owner | This round |
| --- | --- | --- | --- | --- |
| `F-140-13` scene editor request ownership | Client prep lock, no POST after leaving, client abort mid-generation | Whether the provider job stops and is billed | #119 | It does not stop: the service answered 200 and the row was kept, twice (Findings, 1) |
| `F-140-12` `ResultCard` renders name, category and price | Deterministic red/green | The card's fields with real results | #117 | Result card case passed |
| `F-140-14` chat bubble rendering | Profiler with a stress fixture | A real formatted reply | #118 | Formatted reply case passed |
| Manager-foundation scene ownership (branch request and Admin direct) | Stale responses against the mocked scene service, real local persistence and approval | Generation, persistence and approval with the real service | #119 | Paths A and B passed (stale responses stay a deterministic check) |
| `F-140-08` catalog source read abort | Client abort | None: no AI call is involved | #119 | Not run live |
| All #136 E2E reports | Zero model calls | Live test-agent calls | #146 | 6 live calls in the full round |

Live AI quality against the #93 and #133 criteria is #117–#119's server-level evidence, referenced from each round report rather than repeated.

## Findings

1. **Leaving mid-generation spends a paid generation the customer never sees.** The browser aborts its request, but Laravel keeps waiting, the provider call finishes with 200, and the `customer_scene_edits` row is saved. Nothing shows it to the customer again. Recorded in all three paid runs of the leave test (development, the full round and the rerun), and posted as evidence on #227. The owner chose the fix: a «توليداتي السابقة» section in the scene editor that keeps the customer's last 3 generations on the server, tracked in #231. This branch does not fix it.
2. **The home page has no English copy or dark styling, and shows Arabic-Indic digits.** After "Back", the English, dark customer lands on the home page in Arabic and light colours, with category counts reading `٢ منتج` (`formatCount` uses `ar-SY` on purpose). The preference itself survived: on the same screen the page's `main` label, the assistant button and the title are in English. The home page is not an AI path, so #133's 0-9 rule does not reach it, and the leave test's digit check was moved to the scene editor (`76354440`). Added to #201 (both languages and both themes on every page), which covers the storefront's pages but named neither the home page nor the digit style.
3. **The E2E stand-in scene themes differ from the real catalog.** The Admin and store-manager stacks (`scripts/e2e-stack.js`) serve one theme, `old_damascus_wall`, named 'دمشق القديمة'. The real service names it 'جدار دمشقي عتيق' and serves seven themes. Only test fidelity is affected; the live tests use the real names. Added to #230.
4. **A live test's read of the round database could fail on the queue worker's lock.** The first path C break run failed at its first query with `database is locked`, before any click: the queue worker writes between jobs, and `node:sqlite`'s busy timeout defaults to 0. Fixed in this branch (`a2b15e37`): reads now wait up to 10 s. Every later run read through it.
5. **A round stopped at the e2e time limit lost e2e's report.** `runE2e` waited only for `flock`, so the round was collected before e2e's process group had finished writing `report.json`. The report then said the tests did not run, dropped the passed cases and skipped the e2e copy. Fixed in `b9ade8bc`: the round waits for e2e's whole process group (red at `17-08-27`, green at `17-10-45`).

No P0 or P1 defect was found.

## Generation budget

The owner approved up to 12 scene generations for this session, then a 13th for the leave-test break. Developing the four scene tests spent 4, the full round 4, the leave rerun 1 and the four scene breaks 4: **13**, about 0.221 USD at ADR 0026's price. Each count comes from the scene service's provider log, which the report checks against the generations the service answered.

## Not covered or unverified

- **No single round has every case passing.** The owner accepted the full round and the leave rerun as this issue's evidence, so no other full round ran.
- Path C's download and handoff steps were not seen red (Seen red); it takes 2 generations and the owner's approval, tracked in #233 with the review notes left from this work.
- **Update 2026-12-15 (#233):** both steps were seen red with 2 approved generations. With the download's `link.click()` removed, the test stopped at `waitForDownload`. With the photo left out of the order's request body, it stopped at the count of orders saved with a photo; the form's scene notice and the `used_in_order` check passed under that break. Each was then seen red under a break of its own, with 2 more approved generations: without `setFromScene(true)` in the order form the test stopped at the notice, and without the editor's used-in-order call it stopped at `used_in_order`. A full round on the same day, at commit `ce4597b5`, then passed every case in one run, the unmodified path C test included. Green after the revert: the download in the same real test, the order handoff in an uncommitted replay of the test's own lines on the first generation.
- The chat formatting check relies on a question that asks for a list with bold labels, as the model formats only some replies.
- Feature-scoped `e2e explore` with real inputs was not run; ADR 0027 requires it before a release PR, not for this branch.
- NFR-P06 stays unverified until measured from the deployment host (out of scope).
- The e2e limit was checked at 25 s, not at its real 45 minutes: the same code path, a different constant.
