# Recovery and verification evidence

The project-local `implement` skill adds recovery and report generation to this repository's workflow. The shared skill remains unchanged. The tools use Python's standard library and Git, with no model access or dependency installation.

## Recovery

Before editing interrupted work, identify its original baseline from the spec, checkpoint or Git history. Run from the relevant worktree:

```sh
python3 scripts/verification.py snapshot --baseline <original-commit>
```

The read-only snapshot resolves both commits and separates committed, staged, unstaged and untracked paths without printing source contents. Inspect task-scoped `git diff <baseline> HEAD`, `git diff --cached` and `git diff`, then verify source and tests. A dirty tree may contain intentional rollback, unfinished work or unrelated edits; its cause is unknown until evidence establishes it. Missing temporary files do not prove that committed work was lost.

If the baseline or ownership of conflicting edits remains ambiguous, preserve them and clarify that ambiguity before replacement. Keep checkpoints and final evidence in version control when authorized. Temporary artifacts must not be the only verification record.

## Generated summaries

`scripts/verification.py run` wraps one command, captures Git state before and after, and writes JSON plus a Markdown companion. Supply a new summary path and report paths that the command will produce. Paths resolve from the command's working directory. The wrapper does not start a shell or copy test payloads, traces or exception messages. Keep credentials out of arguments and report paths.

For PHPUnit, run from `backend/`:

```sh
python3 ../scripts/verification.py run \
  --output storage/logs/verification-backend.json \
  --junit storage/logs/verification-backend.xml \
  -- php artisan test --log-junit storage/logs/verification-backend.xml
```

For E2E, run from the relevant frontend app:

```sh
python3 ../../scripts/verification.py run \
  --output .e2e/verification-summary.json \
  --e2e .e2e/verification/report.json \
  -- npm run test:e2e -- --strict-cache --retries 0 --output .e2e/verification
```

Repeat `--junit` or `--e2e` when one command produces several reports. Reports are listed separately; avoid supplying both formats for the same tests. No aggregate across overlapping suites is invented.

- JUnit counts come from test cases, avoiding nested-suite double counting. Assertions are unknown when omitted by the producer.
- E2E counts and native run/Git identity come from `report.json`. Model calls and cache replays include all attempts for selected results; missing model metrics remain unknown.
- Failed commands retain their positive exit code. Failed, skipped, flaky, interrupted or empty suites are incomplete. Missing, malformed, contradictory and unchanged reports cannot pass. Declared JUnit totals must match test cases, and E2E selected/passed totals must match selected result records. E2E reports identifying another commit are rejected.
- Existing summaries are preserved; choose a new output name on reruns. Reports and caches are never deleted by the wrapper.
- Git metadata captured around a command does not prove the exact tested tree when dirty. Freshness detects unchanged files, not deliberately copied or touched old reports. Reports must actually be produced by the wrapped command. Native E2E Git identity remains separate, and a later commit does not change the recorded tested commit.

Generated artifacts belong in ignored output/log directories. Copy the final Markdown summary into a tracked evidence document when authorized, preserving its commit and dirty state. Regenerate evidence after source changes; the tool cannot infer checks never run.

CLI regressions use isolated Git repositories and generated reports. Their check command is maintained in `.github/workflows/ci.yml`. Application flows remain covered by their existing E2E suites.
