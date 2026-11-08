# ADR 0003 regression evidence

Implementation compared with commit `4dd0f88b42c704e5d64956d700ea1f74168dc23e`.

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
| Focused backend regressions (helper, route matrix, authentication, access matrix, validation, scene and chatbot) | Passed, 135 tests before the final two portal compatibility additions |
| Final route compatibility file | Passed, 78 tests |
| Full backend, `php artisan test --compact` | Passed, 244 tests, 1495 assertions |
| PHP syntax on all 18 changed/new PHP files | Passed |
| Pint on the new helper and two new test files | Passed |
| Pint on all changed PHP files | Existing constructor/negation formatting failures in 15 controllers; identical failures reproduced on the pre-refactor source |
| Customer E2E | Passed, 9 tests, one recorded action replayed |
| Admin E2E | Passed, 5 tests |
| Store-manager E2E | Passed, 1 test |
| `git diff --check` | Passed |

All E2E suites used `npm run test:e2e -- --strict-cache --retries 0 --reporter list,junit --output .e2e/adr0003` from their respective app directories. Local port binding required approved execution outside the shell sandbox. Reports and JUnit files are in each app's `.e2e/adr0003/`. Caches were preserved; all three reports show zero model calls and zero model tokens. No recordings were added or changed.

No backend static typechecker is configured. No framework, dependency, database schema, frontend or global exception-rendering changes were needed.

## Final review

Standards review: no actionable findings or new documented-standard violations.

Spec review: no findings; independently confirmed the 38 protected bodies and 95 fallback/log-label/policy mappings against the pre-refactor source.
