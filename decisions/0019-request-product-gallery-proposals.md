# 0019. Publish request product galleries as approved plans

- **Status:** Accepted
- **Date:** 2026-12-03
- **Scope:** Ticket #113, specification #131

## Context

Branch managers need to propose image additions and changes with product
requests. Reviewers can adjust the same proposal before approval. Customers
must continue to see only the catalog gallery owned by `product_images`, and a
text-only modification must not replay an old gallery snapshot. Publication
also crosses a database transaction and filesystem boundary, so storage
failures and concurrent gallery writes must remain safe to retry.

## Decision

- Persist a revisioned gallery proposal in `product_requests.proposal`. Each
  entry identifies either a catalog `product_image_id` or a server-generated
  private draft UUID and records server-owned source/uploader provenance,
  order, primary selection, and a reversible removal marker. Entries keep the
  arranged order; the primary flag does not move an entry (ADR 0018). Store the
  original gallery fingerprint and baseline with the proposal. An absent
  gallery manifest means no gallery change; an explicit manifest is checked
  against its revision and baseline before approval.
- At approval, claim the pending request and persist an immutable publication
  plan with the once-only stock/product decision. Copy accepted private files
  to deterministic public paths after commit, then atomically apply the whole
  plan through `ProductImageGalleryService`. Keep private originals until the
  public gallery rows and publication state commit.
- Reserve a product while an approved plan awaits publication. Every gallery
  writer checks that reservation under the same product lock. A retry uses
  the saved plan and never repeats stock changes. The request remains visibly
  approved while publication is pending.
- Gate a newly created product with its owning request ID until its first
  approved gallery is applied. Customer catalog, search, detail, cart addition,
  and final checkout reject gated products. Clear only that request's gate in
  the same transaction that applies the complete gallery. Product status stays
  independent, so a staff hide made during a retry remains in effect.
- Treat linking separately from replacement: preserve the target gallery,
  order, and primary; discard ordinary request uploads; append a marketing
  scene only when a reviewer explicitly includes it and the locked target
  gallery has capacity. Linking never changes the target primary implicitly.
- Keep `product_images` authoritative for customer visibility. A per-item
  publication key identifies each accepted draft independently, and catalog
  rows retain uploader and approving reviewer provenance.
- Queue managed private and public file removal in one disk-scoped cleanup
  outbox. Insert public cleanup rows in the transaction that removes catalog
  rows. The worker validates each disk/path, protects paths with remaining
  catalog references, retains failures for scheduled retry, and keeps cleanup
  status separate from publication status.

## Rationale and alternatives

A gallery is limited to five active images and is approved as one request
aggregate, so revisioned JSON keeps the proposal close to the existing request
state without making a second image catalog. Existing catalog IDs and private
draft UUIDs provide stable identity; immutable publication plans and the
product reservation handle approval/publication races. A separate proposal
image table remains an option if entries later need independent querying,
foreign-key lifecycle, or per-file job state.

New cards need an additional visibility gate because the existing product
status is not enforced consistently by customer lookup and purchase paths. A
nullable request-owned product field blocks customer access without treating
approval as a product-status change or risking automatic reactivation after a
staff hide. The request foreign key prevents deleting the owner while the gate
is pending.

Uploading proposed images directly to public storage was rejected because
submission is not approval. Applying several gallery deletes and inserts
sequentially was rejected because intermediate states can violate the
one-primary and one-to-five-image rules. Reconstructing a plan from a mutable
request after approval was rejected because retries could overwrite newer
decisions or repeat stock changes. Best-effort after-commit cleanup without a
durable retry record was rejected because process failures can leave obsolete
files indefinitely.

## Consequences

Pending proposal images are available only through authorized private
previews. A gallery baseline conflict blocks approval until the request is
refreshed. Rejection removes private drafts but does not delete catalog files;
published files belong to the gallery lifecycle. A failed obsolete-file
deletion does not undo a committed gallery replacement or change its
publication status.
