# 0011. Publish marketing scenes after approval

- **Status:** Accepted
- **Date:** 2026-11-16
- **Scope:** Ticket [#75](https://github.com/ASalloum1/Damascene-Art/issues/75)

## Context

Marketing scene generation returns an image, but generation does not grant
permission to show it to customers. A branch manager attaches a preview to a
product request; an authorized central reviewer may approve that scene with
the product decision. An Online Manager or admin may also approve a scene they
generated directly. Database transactions do not roll back file writes, so
copying an image to public storage before its approval decision commits can
leave an unapproved public file after a rollback or process failure.

## Decision

- Laravel owns draft state, request association, approval, publication, and
  customer gallery visibility. The configured scene-generation service only
  returns generated image bytes.
- Keep generated scene bytes on private local storage. Persist a pending
  request or direct scene draft before displaying its signed preview.
- Commit approval and the associated product/request changes before copying
  the private image to public storage.
- Derive the public object key from the UUID-named private draft path. After
  the copy succeeds, create one `ProductImage` gallery row with a unique link
  to its request or direct draft. The customer product API reads marketing
  images only from those gallery rows.
- Record `published_at` after the gallery row exists. If publication fails,
  keep the approved state and private original so the same approval action can
  retry without repeating stock or product changes. A retry reuses the same
  public key and gallery uniqueness constraint.
- Serialize request decisions by conditionally claiming only pending requests.
  Once approved, a later reject action cannot replace that decision.

## Rationale

Approval-first ordering keeps a copied file authorized even if the process
stops before the gallery row is written. The private original and deterministic
key let a retry finish publication after either a storage failure or a crash
between the file copy and database insert. A gallery row remains the customer
visibility boundary, and its unique source key prevents duplicate images.

## Alternatives considered

- **Copy the file inside the approval transaction:** rejected because a
  database rollback cannot remove a public file created by that transaction.
- **Commit approval and rely on a background job:** rejected because it adds
  queue and delivery machinery for a synchronous workflow that can safely
  retry through the existing action.
- **Delete the private original immediately after copying:** rejected because
  a later database failure would make the approved scene impossible to retry.

## Consequences

An approved scene can temporarily have `published_at = null` while storage is
unavailable or a publication is being retried. The UI must show this state
clearly and expose a retry action. The public file may exist before the gallery
row after an interrupted publication, but it can only exist after committed
approval; customer APIs do not reveal it until the row is created.
