# Coding standards

Code review applies these on top of [AGENTS.md](AGENTS.md). Each is a judgement call: what a tool can check runs in CI and in the pre-commit hook (`tools/git-hooks`) instead.

## Commits

- **One concern per commit.** Review the commit list as well as the diff. A subject that joins unrelated changes, or a body that explains two separate fixes, marks a commit to split. The message gives the reason for the change, so nobody has to recover it from elsewhere.

## Tests

- **Seen red.** Each new or changed assertion fails against a deliberate break of the code it guards, or failed before the fix. Flag an assertion that passes whatever the code does: a premise built to hold, an expected value computed the way the code computes it, a lookup that finds nothing to compare.
- **Filters meet a match.** Each new or changed query filter (a column condition, a date window, a status or type scope) runs in a test against a row it must return and a row it must drop. Flag a filter whose tests seed no row of the filtered kind: there, a filter that never matches passes as an empty result.
- **Production-reachable.** Tests run configurations production can run: a test secret, not a disabled key check.
- **Fixtures that exist.** Seed and fixture rows reference files, records and URLs that exist after seeding.
- **Limits from the rule.** A test or manual run at a limit takes the limit from the code that enforces it (`ProductImageGalleryService::MAX_IMAGES`, the request validation rules, `backend/php/uploads.ini`), not from the request that asked for the run.

## Security

- **Fail closed.** A missing or empty key stops startup or rejects the request. Compare secrets in constant time (`hash_equals`, `secrets.compare_digest`).
- **Names, not values.** Output that shows settings, or relays another process's output, prints secret names and redacts their values.

## Sources of truth

- **One home per value.** A setting or limit lives in its configuration file; CI, docs, tests and scripts load it or point to it. A copied value is a finding.
- **Checked claims.** A comment, test, doc or decision record that states how a third-party tool behaves names where that was confirmed: the tool's source file or its official documentation.
