# 0003: Opt-in request failure handling with safe diagnostics

- **Status:** Implemented; agreed regression checks passed
- **Date:** 2026-11-08

## Context

Two recent fixes repaired validation being converted into a generic 500 across 15 controller files. Those files still contain 38 copies of the catch policy: 36 direct actions and two response helpers used by 59 more actions. There are therefore 95 action-level fallback-message mappings, not 38 endpoints.

The existing policy has two variants. All 38 sites let `HttpResponseException` and `ValidationException` reach Laravel. Eight sites also translate `HttpException` into its message and status, without forwarding its headers; the other 30 treat it as an unexpected failure inside the action. Making every HTTP exception pass through globally would change observable behavior.

Generic failure logs currently include raw exception messages. Laravel database exceptions can include SQL with bound values, so preserving these log contents would conflict with safe logging.

## Decision

Use one opt-in, protected helper on the existing base controller to concentrate request failure handling. Its caller supplies the action-specific fallback message, operation/log identity, and existing HTTP-exception policy. The action's successful response construction remains with the caller.

- Apply it across the existing customer/auth, admin, and store-manager catch sites. Keep the current scope of each protected action, including validation and store resolution timing.
- Return successful and explicitly constructed responses unchanged, including their bodies, status codes, and headers.
- Preserve validation-exception pass-through and the eight-versus-thirty HTTP-exception distinction. Keep existing action-specific public fallback messages and log labels.
- Keep authorization and store ownership checks with their current callers. Keep authentication rendering, scene/chatbot responses, and rate-limit outcomes intact.
- For unexpected failures, log once using the operation name, exception class, source file/line, and explicitly safe identifiers when needed. Exclude raw exception messages, exception objects, credentials, and request payloads.
- Keep the existing admin/store-manager response helpers responsible for their success envelopes and actor-specific preparation; replace their copied failure policy with the shared helper.

This is in-process behavior. No additional adapter, framework, dependency, or persistence abstraction is required.

## Alternatives considered

- **Application-wide exception rendering.** It lacks action-specific fallback/logging context and would broaden the behavior change unless request metadata were introduced. Explicit opt-in keeps compatibility decisions at the existing action seam.
- **Retain the copied catch policy.** It avoids migration work but keeps exception classification knowledge spread across callers, which has already required two coordinated fixes.

## Regression plan

Establish route compatibility assertions against the current implementation before migrating the corresponding catch sites. Safe-log assertions describe the intentional diagnostic change.

| Check | Observable behavior |
| --- | --- |
| Shared-helper contract | Successful responses retain body/status/headers; both validation exception types pass through; both HTTP-exception policy modes retain existing outcomes; unexpected exceptions and PHP errors produce the caller's exact generic 500 response. |
| Safe diagnostics | Unexpected failures log once with operation identity and structured diagnostics; synthetic sensitive markers from exception messages, SQL bindings, or request payloads do not enter logs or generic responses; expected failures retain their existing logging behavior. |
| Real-route failure injection | Exercise each of the 38 migrated catch sites with deterministic injected failures, verifying the exact action-specific 500 body and status. Exercise HTTP-exception translation at the eight applicable sites. Reuse existing actor fixtures and in-memory SQLite. |
| Existing contracts | Preserve validation, login, guest/wrong-actor access, explicit missing-record responses, scene/chatbot shapes, and scene rate-limit headers through existing tests, adding focused assertions where coverage is missing. |
| Mapping review | Compare all 95 action-level fallback/log-label mappings with the pre-refactor source. The 38-site route matrix does not constitute exhaustive runtime coverage of all 95 mappings. |
| Final verification | Run focused backend regressions, the full backend suite, and the existing customer, admin, and store-manager E2E suites. Preserve replay caches and report model/cache usage and any blocked checks. |

Use the commands and environments in `.github/workflows/ci.yml`, `backend/phpunit.xml`, and each frontend's existing E2E configuration. The three local-only database-inspector actions need the existing environment-boot test concern; insert validation also calls the injected database module before the action.

## Implementation

The user confirmed this focused refactor and its verification plan, then requested implementation. The 38 catch sites now delegate to the base controller helper. No response cleanup, error rewording, authorization change, or new failure behavior is included.

Implementation and regression checks were reverified on 2026-11-09 after the interrupted session. See [regression evidence](../docs/adr-0003-regression-checks.md) for results and the repeatable Git-based mapping audit, which requires no temporary files.
