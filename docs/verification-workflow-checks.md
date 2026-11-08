# Recovery and summary workflow checks

This maintenance work is based on `4dd0f88b42c704e5d64956d700ea1f74168dc23e` on branch `codex/recovery-verification`, separate from PR #36. The original checkout's unrelated `AGENTS.md` edits and `docs/agents/` files were preserved.

## CLI coverage

The user agreed to two observable seams: read-only recovery snapshots in isolated Git repositories, and summary generation from PHPUnit JUnit and E2E JSON reports. Twelve command-line regression tests pass, covering:

- Committed, staged, unstaged and untracked differences without exposing file contents.
- Nested JUnit counts and assertions; E2E native run identity, provenance, model calls/tokens and cache replays across attempts.
- Unknown metrics, stale/missing/malformed/empty/skipped reports, contradictory totals, wrong-commit evidence, failed command exit codes, preserved output files, and worktree changes during a run.

The new CI job runs the same standard-library unittest suite. Python syntax, workflow YAML parsing, skill validation and `git diff --check` also pass. There is no configured Python static typechecker for these scripts.

## Real report compatibility

The wrapper ran the existing full backend suite in the original checkout and generated JSON and Markdown from its fresh JUnit report:

| Field | Generated value |
| --- | --- |
| Status / exit code | passed / 0 |
| Tests / assertions | 244 / 1495 |
| Failures / errors / skipped | 0 / 0 / 0 |
| Git before and after | `75de62f21681751bce8d04a9b3280ac680f047da` |
| Branch | `codex/request-failure-handling-design` |
| Dirty before and after | true / true |

Those provenance values deliberately identify the original checkout used for this format smoke check, not the maintenance branch. Source changes were uncommitted during tool testing. Generated artifacts are `backend/storage/logs/recovery-verification-smoke.{json,md,xml}` in that checkout.

The parser also read the three existing ADR 0003 E2E JSON reports successfully: customer 9 tests, admin 5, store-manager 1; zero model calls/tokens and one customer replay step/action. This was archived-report format validation, not new E2E execution or current application verification. No replay caches were modified and no live models were called.

## Reviews

Standards review found no actionable violations. Spec review found that contradictory/truncated totals could appear passed and missing attempt data could appear as zero AI/cache usage. Red/green CLI regressions, count reconciliation and explicit unknown usage fixed those issues before completion. Malformed report structure also has a regression proving that it produces an incomplete summary.
