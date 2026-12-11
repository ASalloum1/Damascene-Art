# Issue #203: real-size upload evidence

Branch `claude/brave-rosalind-cb9d84`, base `sandbox` at `0146a344`. All runs
were on the owner's Linux laptop on 2026-12-08 and 2026-12-09.

## Claims and evidence

| Claim | Evidence |
| --- | --- |
| Each upload path in the brief accepts files at its rule's maximum through the real backend | `tests/real-size-uploads.e2e.ts` in each app, and `visual-search.e2e.ts` at exactly 10240 KB: Admin 3/3, store-manager 3/3, customer 9/9 |
| Those tests depend on `php/uploads.ini` | With `uploads.ini` set to PHP's defaults (2M/8M), the stack refused to start (`assertUploadLimits` named both limits). With the guard call also disabled, every at-limit test failed and only the small-file rejection tests passed: Admin 1 of 1, store-manager 2 of 2, customer custom order, scene editor and 2 visual-search tests. Both temporary edits were reverted. |
| The custom-order photo limit is 10 MB | `StoreSpecialOrderTest`: 10240 KB accepted (red before the rule change), 10241 KB refused with 422 |
| Oversized product photos get 422 on every product route | `ProductUploadSizeLimitsTest`: red when the rules were loosened to `max:5122`, green after reverting |
| A body over `post_max_size` gets 413 on product routes | `ProductUploadSizeLimitsTest`. **Not seen red**: it exercises Laravel's own post-size check. |
| Staff see a server rejection in their language | Admin edit window: red with Laravel's raw `The images.0 field must be an image. (and 2 more errors)`, green with the gallery's own copy |
| Customers see a server rejection as an alert that says the photo was refused | Custom order: red before `role="alert"` and the new copy, green after |
| Live judgment steps can fail | Customer: against the old copy, the judgment alone was `ASSERTION_INCONCLUSIVE` ("no message says the reference photo was rejected"). Admin: a deliberately false claim ("green circles") got `ASSERTION_FAILED`. |
| Full suites pass as CI runs them | customer 61/61 and Admin 54/54 with `--exclude-tag live-model`; store-manager 66/66 through `npm run test:e2e:ci`. Backend 632 passed; dev-tools 62 passed; scene-generation contract tests 30 passed. |

## First live run

Run with `--no-cache --debug`, including the `live-model` tests:

| Suite | Result | Model calls | Live steps |
| --- | --- | --- | --- |
| customer-guest | 62/62 | 3 | `agent.assert` on the custom-order rejection (1 call, 4.3 s); `agent.act` "Open the product details for {product}" in `shop.e2e.ts` (2 calls, 9.9 s) |
| Admin-panel | 55/55 | 1 | `agent.assert` with `vision: true` on photos uploaded at the limit (1 call, 11.5 s) |
| store-manager | not run live | 0 | the suite has no agent steps |

Node gave up on the model host (`fetch failed`, connect timeout) because the
connection took about 0.8 s, over Node's 250 ms per-address attempt. The live
runs used `NODE_OPTIONS=--network-family-autoselection-attempt-timeout=3000`
(see `AGENTS.md`).

## Not covered or deviating

#230 closed most of these gaps; see [its evidence](../issue-230-upload-gaps/README.md).

- The brief's criterion "replay with `--strict-cache` gives zero model calls"
  cannot hold for `agent.assert`: the e2e skill says judgment steps always
  call the model. CI excludes the `live-model` tag instead.
- Upload paths outside the brief's table have no at-limit test: support and
  internal messages, contact-us (5120 KB), and the staff marketing scene
  (10240 KB).
- At the limit through the UI, not covered: both product-request reviews, the
  branch gallery proposal, and the single `image` field, which only Laravel
  tests cover. The edit windows send one at-limit file per request; the
  five-file request goes through direct-add.
- The gallery's other 422 messages from the server are still English inside
  the Arabic UI (for example "A product must keep at least one image.").
- `docs/api.md` still says the custom-order `photo` accepts a URL string,
  while its rule requires a file.
- The store-manager full run used the helper before its last commit; only
  its changed test file was rerun afterwards (3/3).

## Follow-up

- The customer-edit output cap stays 2 MB (ADR 0026, updated 2026-12-08).
  Since the custom-order form now accepts 10 MB, raising the cap is possible
  as a separate decision.
