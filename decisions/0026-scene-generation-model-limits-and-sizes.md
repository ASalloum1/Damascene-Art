# 0026. Scene generation: model per path, shared staff budget and output size

- **Status:** Accepted
- **Date:** 2026-12-07
- **Scope:** Ticket #119, specification #133

## Context

Scene generation has three paths: the customer editor (path C), staff direct
marketing scenes (path A) and branch product-request scenes (path B). The owner
asked for Nano Banana 2.1 with a thinking level per path, a rate limit on the
branch route, and customer edits that the custom-order form accepts (2 MB).
The branch route had no limit, while the direct route used a fixed limit. The
local PHP build has no GD, so Laravel cannot resize images without a new PHP
extension. ADR 0014 already sends managers who try the customer login to the
staff portal.

## Decision

- The service reads `GEMINI_MODEL` (default `gemini-nano-banana-2.1`), and two
  thinking levels: `GEMINI_THINKING_LEVEL` for customer edits (default
  `minimal`, for speed) and `GEMINI_MARKETING_THINKING_LEVEL` for marketing
  scenes (default `medium`, for fidelity). `off` sends no thinking config.
  Settings reject unknown levels, because the SDK only warns about them.
  Interim thought images are skipped. The responses report the real
  `image_mime`.
- Customer edits are re-encoded as JPEG in the service with Pillow
  (lower quality first, then smaller dimensions) until they fit 2 MB. Laravel
  keeps a defensive 2 MB check and answers `503 scene.unavailable` without
  storing anything if a larger image still arrives.
- Staff generation uses one named limiter, `scene-staff`
  (`SCENE_STAFF_PER_MINUTE` default 5, `SCENE_STAFF_PER_DAY` default 60, per
  user), shared by `/staff/scene/marketing` and the branch
  `/store-manager/product-requests/{id}/scene` route. One budget per person
  bills the same model, whichever page they use.
- Manager access to customer scene routes stays as ADR 0014 defines it: the
  customer login answers `403 wrong_portal` with the staff login URL and an
  Arabic message, and a staff cookie gets `401` on customer scene routes.

## Alternatives considered

- **Resize in Laravel.** Rejected: it needs GD or Imagick on every
  deployment, and the service already has Pillow and the image bytes.
- **Separate limits for direct and branch scenes.** Rejected: one user could
  double the paid budget by switching pages.
- **A `403` for managers on customer scene routes.** Rejected: a staff cookie
  is not a customer session, so `401` there matches ADR 0014's separate
  sessions; the visible `403` happens at the customer login.

## Consequences

- Live model quality and latency still need the owner's live round
  (`ai-services/scene-generation/scripts/live_compare.py`, capped at 4
  generations by default). CI uses a fake Gemini client.
- The e2e stacks raise the staff limiter, and the customer stack runs a scene
  stand-in, so the suites never call the real service.
