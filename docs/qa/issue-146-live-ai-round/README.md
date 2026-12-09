# Issue #146: live AI round evidence

Branch `feat/146-live-ai-round`, base `sandbox` at `929978cd`. All runs were on the owner's Linux laptop on 2026-12-09, against the real chatbot (`gemini-3.5-flash`), visual search (`facebook/dinov2-large`) and scene generation (`gemini-3.1-flash-lite-image`, `minimal` thinking per ADR 0026) through Laravel. The test agent was `chatgpt.responses/gpt-6-luna`.

How the round works, and why: [ADR 0030](../../../decisions/0030-live-ai-round-isolated-dataset.md). Run it with `npm run live:ai` ([README](../../../README.md#the-whole-application-with-one-command)). Each round's report, e2e output and service logs stay in its folder under `~/.local/share/damascene-art/live-146/rounds/`, outside the repository.

## Rounds

| Round | Commit | What ran | Result |
| --- | --- | --- | --- |
| `2026-12-09T14-54-53-049Z` | `15279c65` | Visual search, chat and permissions, no generation | 9 of 9 passed (8 tests and the session setup) |
| `2026-12-09T14-57-49-131Z` | `15279c65` | The chat limit test, stopped with SIGINT mid-run | Runner exited 130; no e2e, browser or stack process left, lock free |
| `2026-12-09T15-08-27-761Z` | `15279c65` | The same, stopped with SIGTERM | The 5 processes of e2e's group gone, stack stopped, lock free |
| `2026-12-09T15-09-24-346Z` | `15279c65` | **The full round** | 12 of 13 passed. The leave test failed on a misplaced check (Findings, 2), so its report marks five cases failed: leaving mid-generation and the four combinations that test also carries |
| `2026-12-09T15-16-04-833Z` | `fd4b2b98` | The leave test after moving that check | Passed |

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

**Not seen red**, because breaking them would spend paid generations or they guard nothing new: the scene tests (duplicate submit, download, handoff, leaving mid-generation, paths A and B), the customer-session permissions test, the English chat test, and the chat drawer's close-and-reopen check (the transcript break above failed only at the reload).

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

1. **Leaving mid-generation spends a paid generation the customer never sees.** The browser aborts its request, but Laravel keeps waiting, the provider call finishes with 200, and the `customer_scene_edits` row is saved. Nothing shows it to the customer again. Recorded in all three paid runs of the leave test (development, the full round and the rerun). Owned by #227, whose scope already says "a page left and reopened finds its result"; no separate issue.
2. **The home page has no English copy or dark styling, and shows Arabic-Indic digits.** After "Back", the English, dark customer lands on the home page in Arabic and light colours, with category counts reading `٢ منتج` (`formatCount` uses `ar-SY` on purpose). The preference itself survived: on the same screen the page's `main` label, the assistant button and the title are in English. The home page is not an AI path, so #133's 0-9 rule does not reach it, and the leave test's digit check was moved to the scene editor (`fd4b2b98`). Whether the storefront should be bilingual and use one digit style everywhere is the owner's call; no issue filed.
3. **The E2E stand-in scene themes differ from the real catalog.** The Admin and store-manager stacks (`scripts/e2e-stack.js`) serve one theme, `old_damascus_wall`, named 'دمشق القديمة'. The real service names it 'جدار دمشقي عتيق' and serves seven themes. Only test fidelity is affected; the live tests use the real names.

No P0 or P1 defect was found.

## Generation budget

The owner approved up to 12 scene generations for this session. Developing the four scene tests spent 4, the full round 4, and the leave rerun 1: **9 of 12**, about 0.153 USD at ADR 0026's price. Each count comes from the scene service's provider log, which the report checks against the generations the service answered.

## Not covered or unverified

- **No single round has every case passing.** Another full round would spend 4 more generations, 13 in all, which needs the owner's approval.
- The scene tests were not seen red (paid).
- The chat formatting check relies on a question that asks for a list with bold labels, as the model formats only some replies.
- Feature-scoped `e2e explore` with real inputs was not run; ADR 0027 requires it before a release PR, not for this branch.
- NFR-P06 stays unverified until measured from the deployment host (out of scope).
- Parts of the runner that never fired: a signal while the dataset base is built (it is rebuilt only with `--rebuild`, which replaces the base), the 45-minute e2e limit, and a secret value in a log (every log had 0 redactions). `--serve` was not rerun after the runner changes.
