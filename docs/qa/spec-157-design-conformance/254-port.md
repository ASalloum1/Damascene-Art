# #254 · Contact and home reviews

The [owner's December 13 selection](https://github.com/ASalloum1/Damascene-Art/issues/251#issuecomment-7666983069) supersedes the [December 11 variants](https://github.com/ASalloum1/Damascene-Art/issues/251#issuecomment-7627372880) where they differ. The reference is local branch `prototype/251-contact-reviews` at `83a7bb40d31ded8b66da6fe5da926c494153d004`. The implementation is `fdc1b935b73bfe3f1ea2f073c3ea36deb07baa78` on top of sandbox `a5e14f87`.

These are materials for the owner's first comparison. Independent visual review, the full #157 matrix, functional E2E and post-merge verification remain open.

## Round 2 · Contact preferences

On 2026-12-15 the owner confirmed that Contact keeps its language and appearance controls until store header B offers both. We restored the shared `AuthPreferenceControls` in the page header beside the connection indicator, as in #251 B at `83a7bb40`. Guests and signed-in customers use the existing customer preference storage. #253 removes these page controls when it adds them to the store header. The round 1 Contact captures below predate this change.

## Round 1 comparisons and gap audit

Each PNG shows the reference on the left and the implementation on the right. Only the prototype chooser was hidden in the reference. The old page controls remain visible there. The review pair crops each section and pads the shorter side below the cards.

| Register | Pair | Differences to review |
| --- | --- | --- |
| B166-02 | [B · Arabic light, 1440×900](254/port/fdc1b935/thread-ar-light-1440.png) | The title, status and last activity share a navy header. Dividers separate conversations. Removing page preferences moves the desk up. |
| B166-02 | [B · English dark, 390×844](254/port/fdc1b935/thread-en-dark-390.png) | The Back control and single-field composer fit at 390 px. The reference assistant overlaps Send in this view. The built capture clears it. Other scroll positions need checking. |
| B166-01 | [A · Arabic light, 1440×1020](254/port/fdc1b935/new-message-ar-light-1440.png) | A's fields occupy B's main panel. B's sidebar replaces A's tabs and separate contact/map column. The owner selected the parts separately, so the combined placement still needs review. |
| B168-08 | [A · Arabic light, 1440 wide](254/port/fdc1b935/reviews-ar-light-1440.png) | Decision 31 reduces the six reference cards to the latest three. Names align along the bottom of the cards. Review text follows its own direction. |
| B166-01 | [B · Arabic light, guest, 1440×900](254/port/fdc1b935/guest-ar-light-1440.png) | We used B's guest entry with sign-in, registration, assistant and contact details. The selection did not specify a separate guest variant. |

The dark English view used saved preferences. The existing storefront assistant appears in the opposite desktop corner from the prototype.

## Port and wiring

Paths below are relative to `frontend/customer-guest/src/`.

- From `pages/prototype-251/contact/ContactB.jsx` and its CSS module, ported the conversation rail, open thread, responsive Back navigation and guest layout into `pages/ContactPage.jsx` and its CSS module. The new-message form comes from A's existing `pages/ContactPage.jsx`, including the optional short description and grouped record selector.
- B's `SupportParts.jsx` and CSS module supplied the rows, status, message groups, photo viewer and composer. The port lives under `pages/contact/`. The named export in `ReplyComposer.jsx` takes controlled values and callbacks, with no customer session or HTTP dependency. #166 can reuse it later. No staff screen changed.
- Adapted B's `contactCopy.js`, `useCustomerSupport.js`, `SupportRealtime.jsx` and `pages/prototype-251/format.js` under `pages/contact/`. The page uses existing review theme tokens. No switcher, variant/state routing or prototype seed logic shipped.
- `api/customerSupportApi.js` uses the customer session for contact creation, owned linkables, list, thread, read and reply operations. `photo.js` checks JPEG, PNG and WebP up to 5 MB before submission. `App.jsx` opens the existing assistant for guests.
- A's `pages/HomePage.jsx`, `components/TestimonialCard.jsx`, their CSS modules and `components/StarRating.jsx` keep the existing grid. The whole section stays hidden on an empty result or error. The highlights API applies the three-row limit after eligibility and newest-first ordering. ADR 0031 and B168-08 now reflect that choice.

## Decisions retained

The audit covered #251, #254, the #157 register, project decisions and the owner's December 11 decision log with later updates.

| Decision | Behavior kept in the port |
| --- | --- |
| #60, ADRs 0014 and 0015 | Sign-in for support, guest assistant, customer-scoped requests, team replies, open/closed state, reopening on reply, Echo events, catch-up and visible-thread read handling. |
| #251 decisions 32–33, #245 and #262 | Owned orders, returns and custom orders remain linkable. «طلب مخصص» and «طلب جملة» distinguish records sharing the same linked type. The server checks ownership. |
| #243 and ADR 0034 | Localized field errors, retry in the failed panel, retained data on refresh failure and informational toasts with a plain dismiss control. |
| ADRs 0037 and 0039 | Western digits, isolated short user values and automatic paragraph/message direction. |
| #252 and #255 | Retain the current floating assistant and open it from the guest card. |

### Q56 · Admin-only custom orders

The #262 conversation service already restricted linked custom orders. The legacy contact row could still enter the online manager's messages when a store was supplied. The regression in `AdminOnlyOrderConversationTest` first returned both the restricted and ordinary contacts. `BackofficeService::visibleContacts` now applies the conversation audience to store lists and status changes, including existing linked rows. Admin access and ordinary store messages remain available.

## Checks and limitations

- The default built seed provided no support threads and one eligible review with text. In isolated preview databases only, we created three matching threads through Laravel services for `customer2@example.com` and supplied text on two existing ratings. No prototype rows were transferred into the application. Use separate browser profiles for the two same-host sessions.
- Customer Vite 8.0.16, `npm run lint` and `npm run build` with temporary output passed. Lint reported three existing unused directives in `src/api/visualSearchApi.mock.js:148` and `src/pages/SceneEditor/useSceneEditor.js:42,228`.
- Both regression tests failed before their fixes. The highlights test returned a fourth review and the new Q56 test exposed the extra contact. Focused PHPUnit passed 21 tests with 518 assertions. Full PHPUnit passed 849 tests with 11,179 assertions.
- The two preview APIs returned three built highlights and six reference highlights. Browser inspection found no horizontal overflow in the captured phone views. The production diff scan found zero matches.
- No E2E, exploration, live agent steps or model calls this round. Replay caches were untouched. After the verdict, keep the preference checks and update the support assertions for tabs, empty state and labels. Check dependent flows, maximum uploads, live delivery, catch-up, reopening, mutations, loading, empty and error states, the viewer and remaining viewport/language/theme combinations.

### Web design guidelines review

The port includes semantic guest headings, labeled icon controls, inline errors, image removal, a native dialog, composition-safe Enter handling and reduced-motion handling. Remaining observations use paths under `src/pages/`.

- `ContactPage.jsx:26–27` uses the app's navigation buttons for sign-in and registration. They lack native link actions such as opening a new tab.
- `ContactPage.jsx:286` and `contact/SupportParts.jsx:153` render full lists. Long-history performance is unmeasured. Thread selection has no deep link or draft departure warning.
- `contact/SupportParts.jsx:175,186` caps images with CSS. Attachment dimensions are unavailable for reserving their exact space.
- `contact/ReplyComposer.jsx:111` keeps B's Send button disabled when empty. The page inherits the shell's skip-navigation and browser color-scheme limitations.
