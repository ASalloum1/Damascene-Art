# ADR 0003 regression evidence

Implementation compared with commit `4dd0f88b42c704e5d64956d700ea1f74168dc23e`.

Reverified on 2026-11-09 (Asia/Damascus). The implementation commit survived the interruption, but the working controllers matched the pre-refactor source and some regression assertions were missing. The baseline compatibility matrix was rerun before reapplying the migration and restoring the strict assertions from Git. The strict login diagnostic test failed before migration and passed afterward. All results below are fresh runs against the recovered implementation.

The base controller now owns the opt-in failure policy. All 38 existing catch sites delegate to it. Eight retain HTTP-exception translation; the other 30 retain generic failure behavior. Successful response construction, validation timing, store resolution and authorization stay with their callers.

## Compatibility and diagnostics

- Before migration, the real-route matrix passed 76 cases: an unexpected exception and an HTTP exception at each of the 38 sites.
- After migration, the same matrix passes with exact fallback responses and exact safe logging contexts. It uses real routing, actor fixtures, validation and in-memory SQLite, injecting exceptions through the agreed service seam. Inspector routes boot in `local`; insert validation receives the two preparation responses before the injected action failure.
- The shared-helper contract covers unchanged response identity/body/status/headers, both validation exception types, both HTTP policies, PHP errors, and SQL exceptions containing synthetic sensitive bindings. Unexpected failures log once with the existing operation label and only exception class, file and line. Route payload markers cannot enter these exact log contexts or generic responses.
- Focused additions cover store resolution before validation, profile access without an assigned store, missing portal records and cross-store product ownership.
- Source comparison confirmed all 38 protected bodies were byte-for-byte identical to their pre-refactor bodies. All 95 action-level fallback/log-label/policy mappings matched. `backend/tests/Fixtures/request-failure-mappings.json` preserves this review baseline as `[action, fallback, log label, translates HTTP]`; `request-failure-sites.json` drives the route matrix. Runtime failure injection covers the 38 sites, not every one of the 95 action mappings.

## Executed checks

| Check | Result |
| --- | --- |
| Helper and route matrix, including portal timing/ownership checks | Passed, 95 tests, 464 assertions |
| Authentication, access matrix, validation, scene and chatbot regressions | Passed, 42 tests, 248 assertions |
| Final route compatibility file | Passed, 78 tests |
| Full backend, `php artisan test --compact` | Passed, 244 tests, 1495 assertions |
| PHP syntax on all 18 changed/new PHP files | Passed |
| Pint on the new helper and two new test files | Passed |
| Customer E2E | Passed, 9 tests, one recorded action replayed |
| Admin E2E | Passed, 5 tests |
| Store-manager E2E | Passed, 1 test |
| `git diff --check` | Passed |

All E2E suites used `npm run test:e2e -- --strict-cache --retries 0 --reporter list,junit --output .e2e/adr0003-reverified` from their respective app directories. Local test servers and Chromium used approved execution outside the shell sandbox. Reports and JUnit files are in each app's `.e2e/adr0003-reverified/`. Caches were preserved; all three reports show zero model calls and zero model tokens. No recordings were added or changed.

Fresh E2E run IDs, preserved here even if generated artifacts are lost:

| App | Run ID |
| --- | --- |
| Customer | `01a1bd34-33e6-7d44-8c7c-f7dcf522ac6f` |
| Admin | `01a1bd34-3353-75d9-88c4-af231e442918` |
| Store-manager | `01a1bd34-2a1d-7a1e-b270-83fe1dfad8dd` |

## Repeatable migration audit

Run `python3 scripts/verify-request-failure-migration.py` from the repository root. It reads the original source directly from the immutable Git baseline, compares all 38 protected bodies and eight-versus-thirty HTTP policies, and compares all 95 action mappings with both the current source and the committed fixture. It passed during this verification and independently during both reviews. It uses Python's standard library and Git, with no `/tmp` dependencies. The baseline commit must exist in local Git history (a shallow checkout may need that history fetched).

The audit deliberately checks the migration's original source shape; it is not a general PHP parser or a substitute for behavioral tests. PHP syntax checks passed on all 18 implementation/test files, and the audit's Python syntax check passed. Existing constructor/negation formatting in the migrated controllers remains unchanged; the helper and test files pass Pint.

No backend static typechecker is configured. No framework, dependency, database schema, frontend or global exception-rendering changes were needed.

## Final review

Standards review: no actionable findings or new documented-standard violations.

Spec review: no findings; independently confirmed the 38 protected bodies and 95 fallback/log-label/policy mappings against the pre-refactor source.
