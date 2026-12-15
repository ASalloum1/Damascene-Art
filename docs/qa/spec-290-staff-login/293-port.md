# #293 · Staff login port (spec #290)

## Reference

- Approval: [#276 comment](https://github.com/ASalloum1/Damascene-Art/issues/276#issuecomment-7708997647). Variant A (split card) with A1 (preferences at the top), without the role list.
- Prototype: `prototype/276-staff-login` at `eddcf9c3`, route `/staff/login?variant=a`.
- Application: `6f0fdcfe`, route `/staff/login` on the customer gateway. The same page also serves the standalone Admin and store dashboards.
- Owner verdict on the rendered page, 2026-12-15: «مطابقة» ("it matches"), given after three owner edit rounds.

## Paired captures

| State | Reference | Application |
| --- | --- | --- |
| Arabic, light, 1440 × 900 | [ref](293/ref-ar-light-1440.png) | [app](293/app-ar-light-1440.png) |
| English, dark, 390 × 844 | [ref](293/ref-en-dark-390.png) | [app](293/app-en-dark-390.png) |
| Error toast, light, 1440 × 900 | Inline notice in the prototype; the owner replaced it (round 2) | [app](293/app-toast-light-1440.png) |
| Validation toast, dark, 1440 × 900 | Inline notice in the prototype; the owner replaced it (rounds 1 and 3) | [app](293/app-toast-dark-1440.png) |

Application captures are from `6f0fdcfe`.

Not captured at this commit: English light desktop, Arabic dark, the language picker open, the throttle, unavailable and session states, and the standalone dashboard entries.

## Differences from the reference

| Difference | Decision |
| --- | --- |
| One page for every entry. `StaffLoginForm.jsx` re-exports `staffLogin/StaffLoginPage.jsx`. The old form, its stylesheet and the variant switch are gone. | #290 |
| The customer header, footer, assistant and feedback prompt are hidden on staff login. | #290, the pinned page |
| Larger headings, fields, labels, checkbox, sign-in button and notice text than the prototype's small sizes. | Owner no-shrink rule, 2026-12-15 |
| The selects are 44 px tall and sized to their content, in the A1 row beside the back-to-store link. | Owner round 1 (`fae0a22d`) |
| The gold gem sits before «الفن الدمشقي» on the same line, with a 12 px gap. | Owner round 1 (`9525eeee`) |
| Validation, wrong credentials, disabled account and connection errors appear as error toasts with one close X. They come from each app's `showToast`, per ADR 0034. | Owner rounds 1 and 2 (`efaffb71`, `710b77e8`) |
| On the gateway, the storefront toast follows the login surface's light or dark theme. | Owner round 3 (`6f0fdcfe`) |
| The wrong portal (customer account), throttle, unavailable and session states stay inline. The wrong portal notice carries a link, and toasts carry no actions. | Approved design; toast rule |
| Email, password and the throttle wait are LTR-isolated. Signed-in identities use `<bdi>`. | ADR 0037, ADR 0039 |
| The `next` destination is accepted only for same-origin local paths, scoped to the role and mapped through `notificationLocation`. | #290 story 12 |
| The back-to-store link uses the configured storefront port and is omitted when no storefront is configured. Previously a `5173` default was assumed. | Code review |

## Measurements at `6f0fdcfe`

The measurements are from the browser on the e2e stack.

- **Toast contrast.** The message text and the close X were measured over the toast surface.

  | Entry | Light: message / X | Dark: message / X |
  | --- | ---: | ---: |
  | Gateway | 16.14 / 5.63 | 13.09 / 9.09 |
  | Standalone Admin | 13.97 / 5.98 | 15.32 / 10.64 |
  | Standalone store | 11.62 / 5.98 | 13.09 / 9.35 |

  Every toast has exactly one button: the close X.
- **Mobile, 390 px.** Both selects are 44 px tall (99 and 97 px wide) and sit on the back-link row. There is no horizontal overflow.

## Tests

The tests that cover the flow are:

- `customer-guest/tests/customer-session.e2e.ts`
- `Admin-panel/tests/staff-session.e2e.ts`
- `store-manager-dashboard/tests/staff-session.e2e.ts`
- `store-manager-dashboard/tests/staff-login-throttle.e2e.ts`
- `store-manager-dashboard/standalone-tests/staff-login.e2e.ts`

The PR records their results.
