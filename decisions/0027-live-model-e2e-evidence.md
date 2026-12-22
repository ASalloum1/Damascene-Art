# 0027: Live model judgment and a live E2E run before each release

- **Status:** Accepted when its pull request merges
- **Date:** 2026-12-07
- **Scope:** Issue #203, section 2, amended by #361 for branch pushes and on
  2026-12-20 to split the final runs between the laptop and CI
- **Supersedes:** the first sentence of the "Tests start with exact locator
  steps and assertions only" bullet in
  [ADR 0002](0002-e2e-testing.md#decision). Its second sentence (record
  `agent.act` steps on the laptop, commit `.e2e/cache/`, CI only reads it)
  stays in force.

## Context

ADR 0002 kept tests locator-only so they run without a model. The audit in
#203 found the result across the three suites: one `agent.act` step (in
`frontend/customer-guest/tests/shop.e2e.ts`, replayed from the cache) among
164 tests, and no `agent.assert`, `agent.waitFor` or `agent.extract`. Every run
reported zero model calls. `AGENTS.md` asked for zero model calls only as the
replay check for recordings, and nothing in the workflow asked for a live run.

The suites stayed green while uploading product images failed in real use:
PHP's default 2 MB upload limit rejected real photos, and the largest upload
any test sent through the server was four 74-byte files. Locator checks
confirmed what the tests asked about, and nothing in the workflow ever ran the
model against the real app with real-size inputs.

The model login (ChatGPT Plus through `npx e2e login openai`, used by
`chatgpt('gpt-6-luna')` in each app's `e2e.config.ts`) exists only on the
owner's Linux laptop. CI and cloud sessions have no model.

Final branch runs copied CI's tag exclusion and skipped the only live test.
Manager tests had no separate place for a live judgment. Recording zero model
calls as a gap let both cases reach review without live evidence.

## Decision

- **Judgment steps.** Add `agent.assert` where the check is a judgment a
  locator cannot express, such as which image is shown or what an error
  message means. Pass `vision: true` (or `'only'`) when the answer is in the
  pixels. Exact locator steps stay the default for everything a locator can
  state.
- **Live run before each release.** Before every release PR from `sandbox`
  to `main`, run each suite on the owner's Linux laptop with `--no-cache`, so
  every agent step calls the model, plus a feature-scoped `e2e explore` (one
  goal per feature, explicit `--max-steps` and `--timeout`) that uses
  real-size inputs (#203 section 1).
- **Before pushing a branch.** For each app with changes under `src/` since
  the merge base with `origin/sandbox`, demonstrate a tagged `live-model`
  test's `agent.assert` failing and then passing on the changed screen.
  Run the [final laptop checks](../README.md#before-pushing-a-frontend-change)
  on the clean commit to push. They cover the live test and the test files of
  the changed screens and flows. Manager keeps its live tests in a separate
  selection to preserve login limits and saved sessions.
- **Full suites run once, in CI.** The three E2E jobs are required checks on
  `sandbox`, so a pull request merges only after every suite passes. The
  laptop runs full suites only before a release.
- **Reported evidence.** State which agent steps ran live, model calls and
  cache use. The [pre-push check](../tools/dev/live-model-gate.mjs) requires
  successful final reports with the outgoing commit and explicit clean status.
  **Zero model events for any changed app blocks the push.** Count only
  `model` events on agent steps of selected, passing `live-model` tests.
  Report `modelTokens` for the whole run. The pinned e2e package defines
  these fields in `dist/run/steps.d.ts`, `dist/report/build.js` and
  `dist/internal/vcs.js`. Its dirty flag covers tracked changes, so commit
  new tests before the run too.
- **Review.** Include the hook's table and red-to-green evidence in the PR.
  The gate checks recorded execution. Reviewers verify coverage of the
  changed screen. Only the owner may approve an exception for one named
  branch. Include the printed reason in the PR.
- **Replay check.** `--strict-cache` with a replay hit and zero model calls
  remains the check that a new or updated recording replays. It shows that
  the recording is valid, not that the feature works.

## Alternatives considered

- **Keep locator-only tests.** Free and deterministic, but it is how the
  upload failure stayed hidden: no run ever judged the real screen or
  explored a flow with real inputs.
- **Full suites on the laptop before every push.** This was the rule from
  #361 until 2026-12-20. CI then ran the same replay tests again, and any
  later commit, even documentation, repeated the whole laptop run.
- **Give CI a model API key.** Live steps on every pull request, but it adds
  a paid key and a secret to CI. The subscription login on the laptop
  already covers the model, and replay keeps CI deterministic.

## Consequences

- CI keeps replaying recordings read-only and has no model, so a pull
  request's CI result does not cover `agent.assert`, `agent.waitFor`,
  `agent.extract` or unrecorded `agent.act` steps.
- A change that breaks a screen outside the files run on the laptop shows up
  in the pull request's CI, about 20 to 30 minutes after the push, not before
  it. It cannot reach `sandbox`, because the E2E jobs block the merge.
- The gate does not check which test files ran. The author names them in the
  pull request and reviewers check that they cover the change.
- Live steps and `e2e explore` run on the laptop. A cloud session without
  the required reports must leave the push pending for the laptop unless
  the owner approves the branch exception.
- Judgment steps call the model on every run (two calls per `agent.assert`,
  per the e2e skill's
  [budget table](../.agents/skills/e2e/references/agent.md#budgets-and-cost)),
  so the release live run costs time and subscription quota.
- `e2e explore` findings are reviewed and confirmed bugs become regression
  tests.
