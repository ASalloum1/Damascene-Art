# Backend Pint baseline checks

Task branch: `codex/backend-pint-baseline`, based on `0dda1b98ae5610d594968af1d5d5b577533f70c3` (sandbox after PR #37).

## Change and baseline

`composer lint` runs `@php vendor/bin/pint --test` across the backend. The backend CI job invokes that same command after dependency installation and before tests. Pint's default Laravel preset remains unchanged; no paths, rules or files were excluded to make the baseline pass.

The initial check failed in 65 PHP files. Applying the installed, lock-pinned Pint 1.29.0 corrected imports/type-name qualification, unused imports, constructor/brace layout and negation spacing. No dependencies or lock entries were updated.

## Executed local checks

| Check | Result |
| --- | --- |
| Initial Composer lint | Failed, 65 files |
| Final `composer lint -- --format=json` | Passed |
| Name-resolved PHP AST comparison with the starting commit | All 65 formatted files unchanged after normalizing imports and omitting comment/source-position attributes |
| `php -l` on formatted files | All 65 passed |
| Full backend suite through the verification wrapper | 244 passed, 1495 assertions; zero failures, errors or skipped tests |
| Workflow YAML and Composer command/CI-step consistency | Passed |
| Composer manifest validation with lock checking disabled | Valid; pre-existing lock freshness warning remains |
| `git diff --check` | Passed |
| Standards and Spec reviews | No findings; both independently confirmed Composer lint passes |

The backend test summary captured the starting commit above and a dirty worktree before and after the check. Local artifacts are in `backend/storage/logs/pint-*`; this document preserves the result when generated files are unavailable. No PHP static typechecker is configured.

No application flow changed. AST equivalence plus the full backend suite verify the formatting-only source changes; the existing full CI workflow additionally runs the frontend and E2E checks when dispatched on this branch. CI execution status is reported separately with its run link.

The ADR 0003 source audit is migration-specific and compares original bytes, so it is not a permanent formatting guard. Behavioral regressions remain covered by the backend tests.
