# 0027: Live model judgment and a live E2E run before each release

- **Status:** Accepted when its pull request merges
- **Date:** 2026-12-07
- **Scope:** Issue #203, section 2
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
- **Reported evidence.** Every E2E report states the model calls and which
  agent steps ran live rather than from the cache (the `--debug` per-step
  table lists model calls and cache share for each step).
  Zero model calls across all runs of a change is reported as a verification
  gap, not as a pass.
- **Replay check.** `--strict-cache` with a replay hit and zero model calls
  remains the check that a new or updated recording replays. It shows that
  the recording is valid, not that the feature works.

## Alternatives considered

- **Keep locator-only tests.** Free and deterministic, but it is how the
  upload failure stayed hidden: no run ever judged the real screen or
  explored a flow with real inputs.
- **Give CI a model API key.** Live steps on every pull request, but it adds
  a paid key and a secret to CI. The subscription login on the laptop
  already covers the model, and replay keeps CI deterministic.

## Consequences

- CI keeps replaying recordings read-only and has no model, so a pull
  request's CI result does not cover `agent.assert`, `agent.waitFor`,
  `agent.extract` or unrecorded `agent.act` steps.
- Live steps and `e2e explore` run on the laptop. Cloud sessions report them
  as unverified.
- Judgment steps call the model on every run (two calls per `agent.assert`,
  per the e2e skill's
  [budget table](../.agents/skills/e2e/references/agent.md#budgets-and-cost)),
  so the release live run costs time and subscription quota.
- `e2e explore` findings are reviewed and confirmed bugs become regression
  tests.
