# #254 · Contact and home reviews

The [owner's December 13 selection](https://github.com/ASalloum1/Damascene-Art/issues/251#issuecomment-7666983069) supersedes the [December 11 variants](https://github.com/ASalloum1/Damascene-Art/issues/251#issuecomment-7627372880) where they differ. The reference is local branch `prototype/251-contact-reviews` at `83a7bb40d31ded8b66da6fe5da926c494153d004`. The round 1 implementation was `fdc1b935b73bfe3f1ea2f073c3ea36deb07baa78` on top of sandbox `a5e14f87`.

## Round 3 · Owner review on December 15

The owner approved «آراء زبائننا» («هي تمام»). Its implementation is unchanged since round 1. The owner rejected the first Contact port and explicitly removed both in-page preference controls («هي شيلوها»). This supersedes the earlier December 15 instruction to keep them until #253. The store header owns language and appearance. The current header still lacks them, so Contact reads saved preferences and follows the selected theme without offering a page switcher.

### Source comparison

I extracted the files below with `git show 83a7bb40:<path>` and used `diff -u` against the port. Paths start at `frontend/customer-guest/src/pages/`. I compared A's form separately from B's desk and compared B's parts with the separate composer included. The rows below cover the remaining differences.

| Pinned source → application | Difference and decision |
| --- | --- |
| `prototype-251/contact/ContactB.jsx` → `ContactPage.jsx` | #251 decision 29 and the December 15 annotation remove the preference import and controls. The connection indicator stays. The guest component is unchanged. The application entry, relative imports, customer identity key, current preference hook, Echo callback and thread key connect the desk to actual customer and thread lifetimes under #60 and ADRs 0014/0015. |
| B's new-message slot → A's `ContactPage.jsx` lines 648–761 | Decision 29 selects A's form instead of the topic picker, B's form heading, drop zone and footer. A's own `formCard` occupies B's second column without a second card around it. The mobile Back control and show/hide rules come from B. A's tabs, inbox, separate contact details and map are outside the selected form. |
| A's form and `ContactPage.module.css` → `NewMessageA` and the matching classes | Decision 29 keeps A's subject, grouped selector, optional description, message, attachment row, preview and full-width button. The form reads the real draft hook. A ref attaches and revokes the file URL as in B's photo picker. A's form variables are scoped to the card and use B's theme tokens, including the dark border. The current shared input follows ADR 0039 and the December 13 no-resize decision. |
| `prototype-251/contact/ContactB.module.css` → `ContactPage.module.css` | Decision 29 adds a rule between adjacent rows and a navy background with contrasting text and badges behind the title, status and last activity. Matching negative margins and padding preserve the inner text position. The unselected B form rules give way to A's card rules. The sticky offset, preview dimensions and surface minimum height use equivalent logical properties per project instructions. |
| `prototype-251/surface.css` → `contact/surface.css` | The B surface, focus rings, colors and dark/system mappings are copied directly. Only the prototype comment and logical minimum height differ. |
| `prototype-251/contact/SupportParts.jsx` and CSS → `contact/SupportParts.*` and `contact/ReplyComposer.*` | Decision 29 and #166 require a reusable composer. The photo controls, composer and corresponding CSS including the mobile hint rule are exported separately. The message width rule stays with the messages. The composer accepts the same support values and callbacks without a customer transport import. |
| B's error UI and A's form validation | #243 and ADR 0034 replace the inline list failure and generic thread error with localized retry cards for the list, thread and linkables. Existing data stays visible on refresh. Field errors sit under the fields. Named fields and app validation route focus to the invalid field. #60 and #251 require JPEG, PNG or WebP up to 5 MB before sending. Invalid images block sending and can be cleared with the removal button. Operation failures use the app's informational toast. |
| B's `contactCopy.js`, `format.js`, form options, thread and rows | #251 decisions 32–33 and #245/#262 distinguish «طلب مخصص» and «طلب جملة» in the owned-record selector and tags. A retains «إرجاع» in its selector. ADRs 0037/0039 account for digit formatting, the shared Arabic locale, isolated references, subjects, contact values, previews and filenames, and automatic message direction. Unselected topic-picker and C-only copy is omitted. |
| B's `useCustomerSupport.js` and `SupportRealtime.jsx` → `contact/` | #60 and ADRs 0014/0015 retain the production API, A's form state, customer-only subscriptions, read handling, deduplication, stale-request guards, reopening and catch-up. Subscribers formerly imported from A live beside the hook. The photo validator lives in `photo.js`. #254 excludes the prototype chooser, forced states, seed data, prototype-only comments and wrappers. |

### Round 3 evidence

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
