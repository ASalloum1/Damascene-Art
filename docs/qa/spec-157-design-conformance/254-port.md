# #254 · Contact and home reviews

The [owner's December 13 selection](https://github.com/ASalloum1/Damascene-Art/issues/251#issuecomment-7666983069) supersedes the [December 11 variants](https://github.com/ASalloum1/Damascene-Art/issues/251#issuecomment-7627372880) where they differ. The reference is local branch `prototype/251-contact-reviews` at `83a7bb40d31ded8b66da6fe5da926c494153d004`. The round 1 implementation was `fdc1b935b73bfe3f1ea2f073c3ea36deb07baa78` on top of sandbox `a5e14f87`.

## Round 4 contact form decision, 2026-12-15

The owner selected the complete B panel «رسالة جديدة إلى فريق الدعم» at `83a7bb40` and said «غيرت رايي التصميم هاد اجمل سحبه». This supersedes decision 29's choice of A for the form. The owner confirmed the rest with «بس هاد خده من b باقي ما تبقى كله تمام». The previous approvals for the desk, guest view, composer and «آراء زبائننا» stand. The December 15 annotation «هي شيلوها» removed both preference controls from Contact. The store header owns them. This base still lacks the header controls, so Contact uses saved preferences.

[New message, Arabic light, 1440×1100](254/port/3f061e55/new-message-ar-light-1440.png) compares the pinned reference on the left with the compiled implementation at `3f061e55` on the right. Both use the same signed-in customer, owned record types and three conversation subjects in isolated databases. Only the prototype chooser was hidden. The reference shows its original page preferences, a connecting indicator and earlier timestamps. The built page shows a live connection, no page preferences and row separators. Removing the preference block shifts the desk up. The floating assistant follows the existing storefront placement (#252/#255).

### Source comparison against B

I extracted the pinned files with `git show 83a7bb40:<path>` and compared them with the application using `diff -u`, including the split composer and CSS. Paths below start at `frontend/customer-guest/src/pages/`. Source paths are under `prototype-251/contact/` unless stated otherwise.

| Source → application | Difference and decision |
| --- | --- |
| `ContactB.jsx` → `ContactPage.jsx` | The complete `NewMessageB` function and `VisitorB` match the source. The main panel now uses B for both branches and A's form is gone. #254 removes prototype banners, switcher code and forced states. Relative imports, exports, the customer identity and thread keys, actual preference/session hooks and Echo callbacks adapt B to the production route under #60 and ADRs 0014/0015. The December 15 annotation removes the preference import and in-page controls. |
| `ContactB.module.css` → `ContactPage.module.css` | The B form rules and mobile footer match the source. Decision 29 adds the navy thread heading with contrasting text and badges, padding and compensating margins, and rules between adjacent conversations. The sticky offset uses its logical equivalent. The prototype-only comment is omitted. |
| Shared `components/InputField` | The pinned input inherited direction. The current input uses automatic direction under ADR 0039, which initially shifted empty Arabic prompts left. A scoped `:placeholder-shown` rule restores B's inherited direction for prompts only. Entered text retains automatic direction. The shared textarea follows the owner's December 13 decision to remove resize handles. The shared component was left unchanged. |
| `TopicPicker.jsx` and CSS → `contact/TopicPicker.*` | Only B was selected. The chip layout and 16 px icon are fixed to B. C's tile branch and CSS and the prototype comments are omitted. The picker uses the real record prefix, including wholesale (#245/#262), and the retry card for a failed linkables request (#243, ADR 0034). |
| `contactCopy.js`, `../format.js` → `contact/` | B's form text, topic choices, hints, validation and confirmation copy are retained. Unused C prompts, detail labels and unused error fallbacks are excluded. The app reads preferences directly and uses its equivalent Arabic locale. #251 decisions 32–33 and #245/#262 distinguish «طلب مخصص» and «طلب جملة». ADRs 0037/0039 separate localized labels from isolated references, format Western digits and isolate subjects, previews, filenames and contact values. Messages keep automatic direction. |
| `SupportParts.jsx` and CSS → `contact/SupportParts.*` and `contact/ReplyComposer.*` | Decision 29 and #166 keep the composer and photo controls separately reusable. Their styles and mobile hint rule travel with them. The message width rule stays with messages. The image rules come from `photo.js`. The app uses separate reply image and text errors, prevents sending invalid reply images and places errors below the field (#60, ADR 0034). |
| `useCustomerSupport.js` and `SupportRealtime.jsx` → `contact/` | #60 and ADRs 0014/0015 use the existing customer-only API, subscriptions, identity checks, visible-thread read handling, deduplication, catch-up, reopen and stale-response guards. Subscriber code lives with the hook instead of being imported from A. The hook exposes B's draft, clears the record when changing type, validates files before upload, guards duplicate submissions and clears completed draft state. No prototype query or seed logic is present. |
| Failure states | #243 and ADR 0034 keep prior rows during refresh and use localized retry cards for list, thread and linkable failures. The old inline list failure helper and styles are omitted. B's local form errors remain in the panel. Server field errors stay under the relevant input and operation failures use the dismissible toast. Error logging omits server payloads. |
| `../surface.css` → `contact/surface.css` | The prototype-only comment is omitted and the minimum height uses its logical equivalent under the project CSS rules. Theme mappings and focus styles are unchanged. |

### API coverage and checks

No missing backend field or state was found. The customer linkables API supplies owned orders, returns and custom orders. The form sends no link for general inquiries and sends `order`, `return_request` or `special_order` with the selected ID otherwise. The existing contact endpoint accepts subject, message, optional description and the optional JPEG, PNG or WebP up to 5 MB. The server verifies ownership and Q56 still restricts custom-order contacts to admins. No backend or review files changed in this round.

- Signed in as `customer2@example.com` on the compiled preview. Verified the three conversations, B's heading, prompt, chips, field order, dashed attachment button, format and size hint, submit button and absence of in-page preferences. The order and custom order choices loaded their respective records. Switching types cleared the previous selection. General hid the selector. An empty submission showed both required errors and B's summary.
- The account had no eligible return, so B hid that chip. Return selection, valid submission, upload limits, send progress and success, backend failures, mobile, English and dark views remain unverified in this round. The existing Q56 PHPUnit evidence is from round 1. Independent visual sign-off and functional E2E remain open.
- Customer lint and build passed with the three pre-existing lint warnings listed below. The mock scan returned zero matches. No E2E, live agent steps, model calls or replay cache changes this round.
- Web design guidelines review found that B's inputs lack explicit names and autocomplete settings, the first invalid field does not receive automatic focus and navigation has no draft warning. These are retained from the approved form. The round 3 observations about the old A form no longer apply.

## Round 3 evidence before the form change

[Open conversation, Arabic light, 1440×900](254/port/af2d583f/thread-ar-light-1440.png) pairs the saved B reference at `83a7bb40` on the left with a new capture of `af2d583f` on the right. Both show the same customer, custom order, messages and three conversations. The left half comes directly from the first comparison. The new isolated preview has different timestamps. The existing storefront assistant appears at the opposite edge under #252/#255. The page heading and panels move up when the preference controls are removed. The active thread has the navy header and the list has visible separators.

The browser showed the guest entry, sign-in, A's form, all three conversations, the live connection indicator and the opened thread. The signed-in page had zero preference controls. The database had three visible review texts. No review files changed. Customer lint passed with the three existing warnings below, the build passed and the production diff scan found zero matches. No E2E, live agent steps, model calls or replay cache changes in this round.

The web design guidelines review found limitations in the selected code. The exact port retains them for owner review.

- `ContactPage.jsx:27–28,130,157–162,192,306` uses buttons for navigation, literal three-dot text, an attachment icon without explicit decorative markup and CSS-sized previews. The list renders every row.
- `contact/SupportParts.jsx:148,170,180–181` renders all messages, lacks intrinsic image dimensions and uses B's click-to-dismiss image viewer without keyboard dismissal or focus trapping.
- `contact/ReplyComposer.jsx:21,76,82` uses CSS preview dimensions and disables Send when empty. B's Enter handler does not check for active input composition.

The earlier Contact images and findings below describe the first port only. Independent review of the revised Contact page, remaining language/theme/viewport states, attachments, sending, live catch-up, reopening, error flows, functional E2E and post-merge verification remain open.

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

## Round 1 port and wiring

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

## Round 1 checks and limitations

- The default built seed provided no support threads and one eligible review with text. In isolated preview databases only, we created three matching threads through Laravel services for `customer2@example.com` and supplied text on two existing ratings. No prototype rows were transferred into the application. Use separate browser profiles for the two same-host sessions.
- Customer Vite 8.0.16, `npm run lint` and `npm run build` with temporary output passed. Lint reported three existing unused directives in `src/api/visualSearchApi.mock.js:148` and `src/pages/SceneEditor/useSceneEditor.js:42,228`.
- Both regression tests failed before their fixes. The highlights test returned a fourth review and the new Q56 test exposed the extra contact. Focused PHPUnit passed 21 tests with 518 assertions. Full PHPUnit passed 849 tests with 11,179 assertions.
- The two preview APIs returned three built highlights and six reference highlights. Browser inspection found no horizontal overflow in the captured phone views. The production diff scan found zero matches.
- No E2E, exploration, live agent steps or model calls this round. Replay caches were untouched. After the verdict, update the support assertions for removed preferences, tabs, empty state and labels. Check dependent flows, maximum uploads, live delivery, catch-up, reopening, mutations, loading, empty and error states, the viewer and remaining viewport/language/theme combinations.

### Web design guidelines review

The port includes semantic guest headings, labeled icon controls, inline errors, image removal, a native dialog, composition-safe Enter handling and reduced-motion handling. Remaining observations use paths under `src/pages/`.

- `ContactPage.jsx:26–27` uses the app's navigation buttons for sign-in and registration. They lack native link actions such as opening a new tab.
- `ContactPage.jsx:286` and `contact/SupportParts.jsx:153` render full lists. Long-history performance is unmeasured. Thread selection has no deep link or draft departure warning.
- `contact/SupportParts.jsx:175,186` caps images with CSS. Attachment dimensions are unavailable for reserving their exact space.
- `contact/ReplyComposer.jsx:111` keeps B's Send button disabled when empty. The page inherits the shell's skip-navigation and browser color-scheme limitations.

## Final QA, 2026-12-15

Run at `87aeedb1` on sandbox `a5e14f87`, after the owner approved the design by eye. The design is unchanged. One defect from the port was fixed in `170dc1dd`: a refused support reply showed its error but the reply box no longer carried `aria-invalid` or `aria-describedby`.

| Check | Result |
| --- | --- |
| Lint and build, all three apps; shared lint | pass, warnings only |
| Root Node tests (`node --test tests/*.test.mjs` in `frontend/`) | 46 of 47. `e2e-reverb-lifecycle.test.mjs` needs an app folder as its working directory; `npm run test:reverb-lifecycle` passed in all three apps |
| `composer lint`, `php artisan test` | pass, 849 tests |
| Mock scan of the production diff | 0 matches |
| E2E customer-guest, `--exclude-tag live-model --strict-cache` | 155 of 155, one replayed step, 0 model tokens |
| E2E Admin-panel, same flags | 138 of 138, 0 model tokens |
| E2E store-manager isolated runner, standalone staff login | 112 of 112 business tests, 3 of 3, 0 model tokens |

The support, custom-order conversation, my-requests, upload and review tests now drive the approved page. They set language and theme through saved preferences because Contact has no controls, refresh by returning to the tab instead of switching language, and check the thread photo as a «صورة مرفقة» button. The assertions on the removed preference labels' contrast are gone with the controls, and the form width is now the desk's 1200 px. `E2EHomeHighlightsSeeder` gives the home page four eligible ratings. No live agent steps or exploration ran.
