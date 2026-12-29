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

- The service reads one `GEMINI_MODEL` for both paths (a product in the
  customer's place has a model of its own since 2026-12-28, see the last
  update under Consequences), default
  `gemini-3.1-flash-lite-image`, and two thinking levels:
  `GEMINI_THINKING_LEVEL` for customer edits and
  `GEMINI_MARKETING_THINKING_LEVEL` for marketing scenes, both default
  `minimal` since 2026-12-09 (`high` before; see the update under
  Consequences). `off` sends no thinking config. Settings reject unknown levels,
  because the SDK only warns about them, and a level the configured model
  rejects (Flash Lite and 3.1 Flash Image: `minimal`, `high`; Nano Banana
  2.1: `minimal`, `medium`, `high`), because Google answers every such call
  with `400 INVALID_ARGUMENT`. Unknown model names pass.
- The owner chose Flash Lite at `high` for both paths after the live
  comparison on 2026-12-07, replacing the earlier Nano Banana 2.1 default.
  On the owner's two photos, Flash Lite `high` kept the box's lilac
  mother-of-pearl and petal layout, while Nano Banana 2.1 kept the shape but
  whitened the shell and redrew the petals. Flash Lite `high` took 13.9 to
  18.0 s per image against 18.0 to 22.0 s for Nano Banana 2.1 at `medium`
  (27.1 s end to end through the admin UI), at about 0.017 USD per 1K image
  against 0.034 USD.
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
  #93 asked for a `403` there; the owner accepted the `401` on 2026-12-07,
  because the scoped sessions keep the staff cookie away from customer
  routes, and the `403 wrong_portal` stays at the customer login.

## Alternatives considered

- **Nano Banana 2.1 (`gemini-nano-banana-2.1`).** The #93 default, kept as a
  documented alternative: it accepts `minimal`, `medium` and `high`, but in
  the live round it changed the product's colours and pattern, was slower
  and cost twice as much per image.
- **Flash Lite at `high`.** The level the owner compared and approved on
  2026-12-07 (13.9 to 18.0 s per image), and the default until 2026-12-09.
  Setting either level back to `high` restores it per path.
- **A separate marketing model.** Not needed once both paths use the same
  model; each path keeps its own thinking level.

- **Resize in Laravel.** Rejected: it needs GD or Imagick on every
  deployment, and the service already has Pillow and the image bytes.
- **Separate limits for direct and branch scenes.** Rejected: one user could
  double the paid budget by switching pages.
- **A `403` for managers on customer scene routes.** Rejected: a staff cookie
  is not a customer session, so `401` there matches ADR 0014's separate
  sessions; the visible `403` happens at the customer login. The owner
  accepted this deviation from #93 on 2026-12-07.

## Consequences

- The live round ran with `ai-services/scene-generation/scripts/live_compare.py`
  (capped at 4 generations by default); its report stays outside git. CI
  uses a fake Gemini client.
- An `.env` copied from the earlier example keeps Nano Banana 2.1 with
  `minimal`/`medium` until its `GEMINI_*` lines are updated.
- The e2e stacks raise the staff limiter, and the customer stack runs a scene
  stand-in, so the suites never call the real service.
- **Update 2026-12-08 (#203):** the custom-order form now accepts 10 MB
  photos. The owner kept the 2 MB output cap for customer edits, so the cap
  no longer follows the form's limit; raising it is a separate decision.
- **Update 2026-12-09:** the owner moved both paths to `minimal`, putting a
  complete delivery ahead of the best image in every part. At `high`, live
  generations took 36 to 60 s on 2026-12-08 and one ran past 120 s, and each
  holds its request open for the whole call. On the one-worker dev server,
  which the defense also uses, every other request waits that long, so other
  tabs show the session check until the image returns. `minimal` took about
  5 to 6 s in the 2026-12-07 live round. On 2026-12-09 the owner reviewed
  three live images at `minimal` and approved it: two marketing scenes on
  `old_damascus_wall`, set beside the approved `high` images of the same
  photos, and one customer edit. Both products kept their mother-of-pearl
  colour and pattern. These calls took 11.4 to 17.0 s, not 5 to 6 s, so the
  gain from `minimal` varies with Gemini's load. The fix that removes the
  wait, a queued job that answers `202`, is #227.
- **Update 2026-12-28 (#402):** on the new customer site a customer chooses a
  product of the shop and uploads a photo of the place; the text is optional.
  `POST /customer-edit` of the service takes that photo as a second image,
  `place`, with a prompt of its own, under the same limits and 2 MB output cap
  (and at first on the same model, see the next update). Until now nothing set the format of a picture: with one
  image the model keeps the format of that image. Google does not say which of
  two images it follows, so with `place` the service asks for the format
  itself (`image_config.aspect_ratio`): the nearest to the photo of the place
  among the ten that every image model of Gemini lists. A photo in another
  format, such as a 20:9 phone screen, comes back slightly wider or narrower.
  The service first turns the photo upright, because a phone stores it on its
  side, makes it at most 2048 px long and drops its metadata, such as the
  position where it was taken. Laravel reads the product's own photo by its
  number and sends its name too, since a catalogue photo can show other
  things. The photo of the place is neither stored nor logged; the request is
  synchronous, so it waits nowhere. The two images together stay below
  Google's 100 MB for one request with inline data.
  A trial of 7 pictures on the same day (6 to 13 s each) kept the shape, the
  pattern and the writing of the product every time. Its size, its spot and
  the room were wrong in six of them: a product far too large, a longer
  table, a closer camera, a box in the air. The prompt now gives usual sizes
  and forbids those faults. Google's price page gives 0.0336 USD per 1K image
  of this model today, twice the figure above.
- **Update 2026-12-28, a model of its own for the room (#402):** a second
  trial the same day sent the last wording to `gemini-nano-banana-3`. At
  `medium` the size, the spot and the room were right in 5 pictures of 5, in
  21 to 34 s and for 0.056 to 0.068 USD each; at `minimal` in 2 of 2, but the
  product looked pasted on
  ([both trials](../docs/academic/room-picture/README.md)). The owner chose
  `medium` for the room picture alone: `GEMINI_PLACE_MODEL` and
  `GEMINI_PLACE_THINKING_LEVEL`, checked at startup like the others. Photo
  edits and marketing scenes stay on `GEMINI_MODEL`. `/health` names both
  models and every answer names the one that drew it. With `place` the service
  also asks for the size it was tried with (`image_size="1K"`), since 4K costs
  0.113 USD.
  - **Time.** This gives up what `minimal` won on 2026-12-09, for this picture
    only. The limits on the way stay as they are, because they already carry
    more than five times 34 s: 170 s in the service, 180 s in Laravel, none in
    the browser and in Vite's proxy, 300 s in the gateway of `ai-services`; PHP
    does not count waiting on Linux. A server with nginx waits 60 s by default
    and needs a longer limit until #227. The page says "about half a minute",
    runs a clock, and says so when it takes longer than a minute.
  - **Paid once.** The same wish of the same person is refused while it is
    drawn (`409 scene.in_progress`). A page that was left, or lost its
    connection because a phone was locked, waits for the picture that the
    server finishes, instead of saying that none was made.
  - **Five a day.** `SCENE_CUSTOMER_EDIT_PER_DAY` falls from 30 to 5 by
    default (the owner, 2026-12-28). The page says when the next picture is possible.
    **Owner update, 2026-12-29 (#402, superseding #404).** A customer spends
    one picture only when it is available immediately or in their recent pictures
    after an interruption. The shop bears any charge for an undelivered result
    and logs it as “possibly billed”, so the daily count no longer caps spending.
