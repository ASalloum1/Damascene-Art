# Spec #245, ticket #258: design review of the custom-order slice

A review agent that did not implement #258 compared the app with the approved
prototype on 2026-12-11, on the owner's Linux laptop. The standard is the
owner's: the concept must match, small visual differences do not block.

The board parts of this review are superseded by the owner's prototype round 3 (#244, 12 December 2026); the form parts still stand.

## What was compared

- **Application:** branch `feat/258-custom-order-slice` at `936990e0`.
- **Approved reference:** local branch `prototype/special-wholesale-orders`,
  running as checked out at `9c5858a7`:
  - Customer form C at `59788eac`, approved by the owner on #244.
    `git diff 59788eac 9c5858a7` leaves every form C file unchanged, so the
    running tree serves the approved form.
  - Admin board C at `59788eac`.
  - «مغلق» kept apart from «مرفوض» at `bc84f058`: the «كيف انتهى الطلب؟»
    dialog, three buttons on the request page, and grey for closed. The
    prototype session proposed it, and the owner has not looked at it yet.
  - `9c5858a7`: the narrow board as one row that scrolls sideways. This is not
    approved, and #258 does not port it.
- **Routes:**
  - Customer: `/custom-order?variant=C` against the app's `/custom-order`.
  - Admin: `/special-requests?variant=C` against `/special-requests`. The E2E
    stack serves the Admin app at `/`, not `/admin/`.
- **Stacks:** each app's `scripts/e2e-stack.js` on free ports, each on a fresh
  `E2E_DATABASE_PATH`. Captures used `playwright-cli` sessions signed in as
  `customer1@example.com` or `admin@example.com`.
- **Equivalent data:**
  - The prototype's eleven board requests were recreated in the app's scratch
    database: the same customers, phones, lines, budgets, statuses, unread
    flags, replies and decisions.
  - Request #4 (رنا الحلبي) was sent through the real customer API with a
    photo, so its «طلب مخصص جديد» notification is real.
  - The others were written directly, because #258 has no stage transitions
    (#260). The prototype's wholesale requests became custom orders, because
    wholesale is #259.
  - The seed's three legacy orders were removed from that scratch database.
  - The data is close but not identical. The prototype's board holds 12
    requests, because its log history adds generated rows to «قيد التنفيذ».
    The app's board holds 9. The cards and columns still compare one to one.
- **Viewports:**
  - Customer form: 1440 × 900 and 390 × 844, in Arabic and English, light and
    dark. The full matrix of 16 runs was captured on each side.
  - Admin board: 1920 × 1000 in all four language and theme states. Also
    1440 × 900 (Arabic light, English dark), 1280 × 900 (Arabic light) and
    390 × 844 (Arabic light, English dark).
- **Read at full size:**
  - Every form step at 1440 in Arabic light.
  - Steps 1, 4 and 6 at 1440 in English dark.
  - Steps 1, 3, 5, 6 and 7 at 390 in English dark, and step 4 at 390 in
    Arabic light.
  - The 1920 Arabic-light and English-dark board pairs.
  - The request, closed and phone pairs, and the 1280 pair.
- **Read on contact sheets at reduced size:** every other captured pair. That
  covers the remaining form steps in all four language and theme states at
  both widths, and the board at 1440 and at 1920 in Arabic dark and English
  light. At that size, layout, sections and controls can be compared, but
  small text cannot.

### Why the board's desktop pair is at 1920

The board's six-in-a-row rule is a **container** query (`@container
(min-width: 1460px)` on the board wrapper), not a viewport width. With the
Admin sidebar, the wrapper measured:

| Viewport | Wrapper | App columns | Prototype `9c5858a7` |
| --- | --- | --- | --- |
| 1920 | 1620 px | six × 260 px, one row | six × 260 px, one row |
| 1720 | 1420 px | six × 227 px | scroller, six × 300 px |
| 1440 | 1140 px | six × 180 px | scroller, six × 300 px |
| 1280 | 980 px | six × 153 px | scroller, six × 300 px |

So 1920 is the only measured width where the approved layout shows on both
sides. At 1440 and below, `59788eac` itself shows two rows of three, which the
owner rejected. `9c5858a7` shows the scroller, which the owner has not
approved. Those widths are recorded below as owner-pending, not as gaps.

## Verdict per screen

| Screen | States compared | Verdict |
| --- | --- | --- |
| Form, step 1 «نوع الطلب» | all 8 | **Match.** Pressing «منتج بمواصفاتك» moves straight to the product step, and step 1 has no «التالي» (modification 1). The wholesale card is the #259 seam: disabled, with «قريباً». |
| Form, step 2 «المنتج», empty | all 8 | **Match.** Product lines with quantity, «أضف سطراً» and «مجموع الكميات», shared with the wholesale path (modification 2). |
| Form, product list | all 8 | **Match.** A button opens «اختر منتجاً», with search, the catalog, then «أخرى» pinned at the bottom (modification 3). On a phone it is a bottom sheet on both sides. |
| Form, lines and the description rule | all 8 | **Match.** The label is «صِف ما تحتاجه» (modification 4). A catalog line with an empty description passed «التالي»: the capture moved on with line 1 empty. An «أخرى» line with an empty description showed «صِف المنتج الذي تريده» and «يرجى تعبئة الحقول المطلوبة». |
| Form, step 3 «الميزانية والصورة» | all 8 | **Match** (modification 5). |
| Form, step 4 «مراجعة وإرسال» | all 8 | **Match.** It has an «تعديل» for each section (modification 6). |
| Form, sent screen | all 8 | **Match.** It shows the request number «طلب مخصص #n», «بانتظار الموافقة», «عرض طلباتي», «إرسال طلب آخر» and «متابعة التسوق». |
| Form, scene editor hand-off | app only, 1440 Arabic light | **Works; no reference.** Form C in the prototype has no scene flow. After «استخدم للطلب المخصص», the prompt fills line 1's «صِف ما تحتاجه», and «الميزانية والصورة» shows «تم استخدام الصورة من محرر المشاهد» with the scene image attached. |
| Board, columns and cards | 1920 × 4 | **Match.** It has the six columns, including «قيد التنفيذ» with its note. Each card has a type tag, number, unread dot, age, name, products, quantity and budget, the next-stage button, and «الرسائل», «قبول» and «رفض». The #260 and #262 actions are rendered disabled. |
| Board, request page | 1920 Arabic light and English dark, 390 Arabic light | **Match.** It has «العودة إلى اللوحة», «تحديد كغير مقروء», «المنتجات المطلوبة», «تفاصيل الطلب» with «هاتف الحساب», «المرحلة» and «القرار». «القرار» holds «قبول الطلب», «رفض الطلب» and «إغلاق الطلب» (disabled). The page also has «الصورة المرجعية» with zoom and «التواصل مع الزبون» with email and phone. |
| Board, closed request | 1920 Arabic light and English dark, 390 English dark | **Match.** The «مغلق» pill and the decision panel are grey, with «أُغلق في …», the note, and «يراه الزبون في «طلباتي»: مغلق». Closed and rejected requests leave the board on both sides. |
| Board, «كيف انتهى الطلب؟» dialog | prototype only | **Structure present; not rendered in the app.** The app's `frontend/shared/specialRequests/RequestDialogs.jsx` matches `bc84f058` except for comments and `?.` guards on the missing #260 handlers. Every trigger is a disabled #260 seam. |
| Board, notification deep link | app only, 1440 Arabic light | **Works.** Choosing the bell's «طلب مخصص جديد: طلب مخصص جديد #4 من رنا الحلبي.» opened `/special-requests?request=4` on the request page. |
| Board, phone 390 | Arabic light, English dark | **Matches the approved source; not rendered against it.** The app shows a 2 × 3 grid of stage buttons and one column at a time. Its 980 px and 760 px rules are byte-identical to `bc84f058` (`RequestsVariantC.module.css`). The running prototype (`9c5858a7`) shows the unapproved scroller instead, so this pair documents the owner-pending difference. |
| Board, 1440 and 1280 | Arabic light, plus English dark at 1440 | **Owner-pending.** See below. |

## Blocking gaps

1. **Customer copy says «قطعة» on the custom-order sign-in prompt.**
   - **Where:** `frontend/customer-guest/src/pages/LoginPage.jsx:21`
     (`custom: 'لطلب قطعة مخصّصة'`). A signed-out customer opening
     `/custom-order` is sent to sign in under «يُرجى تسجيل الدخول لطلب قطعة
     مخصّصة».
   - **The rule:** customer copy says «المنتجات/منتجك», never «القطع/قطعتك»
     (and the requests copy says «طلب مخصص»).
   - **Origin:** the line predates #258, and the prototype's tree has the same
     line. #258 renamed the other special-order copy («طلب خاص» → «طلب مخصص»)
     but left this one. It is one line, for example «لإرسال طلب مخصص».
2. **Customer copy says «قطعتك» on the scene editor, the hand-off's entry.**
   - **Where:** `frontend/customer-guest/src/pages/SceneEditor/sceneEditorCopy.js:7`
     (`subtitle: '… ودع الذكاء الاصطناعي يحوّل قطعتك إلى مشهد فني'`).
   - **The rule:** the same rule, which names «قطعتك» explicitly.
   - **Origin:** the line predates #258, and the page is outside #258's ported
     screens. #258 edited another line of the same file
     (`useForOrder: 'استخدم للطلب المخصص'`). This is listed as blocking only
     because the brief names the word; the orchestrator may move it to the
     polish pass instead.

No other blocking gap was found:

- No section, step, action or field of form C or board C is missing.
- **States not rendered** were compared in source instead. Each one exists in
  the app, using the prototype's own components:
  - Form: send failure with retry (`SendFailed`), a refused photo
    (`photoError`), the product list loading, failing and finding nothing
    (`pickerLoading`, `pickerError`, `pickerEmpty`), and an invalid budget or
    quantity (`budgetInvalid`, `quantityInvalid`).
  - Board: loading, error and empty through `ListState` in the board's
    `statePanel`, «no matches» through `NoMatches`, and a photo that fails to
    load through `RequestPhoto`'s `onError`.
  - Three prototype copy keys are missing from the app: `typeCardHint`,
    `lineProductChanged` and `reviewLinesEmpty`. No component in the
    prototype renders them, so nothing visible was lost.
- All six owner modifications hold.
- The description rule holds in the form.
- No prototype leftovers remain:
  - `?variant=C` on the app's `/custom-order` changes nothing, and no
    «نموذج أولي» text appears.
  - `PROTOTYPE`, `variant=` or stand-in data appear nowhere in the ported files.

## Non-blocking nits

- **Scene hand-off file name.** The photo step names the scene image by its
  stored file name («تم اختيار: e5ff6031-….jpg») rather than showing a
  thumbnail. The page before #258 derived the name the same way; this is for
  the polish pass.
- **The API's success message.** `POST /api/customers/special-orders` still
  answers "Special order created successfully."
  (`backend/app/Http/Controllers/customers/SpecialOrderController.php:26`).
  The form shows its own sent screen, not this message. No other «طلب خاص» or
  "Special order" text remains in the customer, Admin, store-manager or
  shared code.
- **Card ages in English.** The app shows "yesterday" and "2 days ago", where
  the prototype shows "1 hr. ago" for its own stand-in times. This is data,
  not design.
- **Sidebar badge.** The badge counts requests that are unread or in «جديد»
  (`attentionCount`), so it stayed at 3 after #4 was opened and marked read.
  This was observed; it was not compared with a prototype rule.

## Owner-pending differences

- **Board below the six-in-a-row width.**
  - With the Admin sidebar, this covers every viewport narrower than about
    1760 px.
  - The app keeps six columns in one row: 180 px wide at 1440 and 153 px at
    1280. At 1280, names wrap onto two or three lines, the product line
    truncates, the age is clipped («قبل» cut off), and «الرسائل» is clipped on
    the cards (`board-1280-ar-light.png`).
  - The prototype at `9c5858a7` scrolls six 300 px columns sideways, which the
    owner has not approved. `59788eac` showed two rows of three, which the
    owner rejected.
  - This stays pending until the owner chooses the narrow arrangement (#258
    comment, decision 4).
- **«مغلق» apart from «مرفوض»** (`bc84f058`): ported as structure. The dialog
  and the three buttons await the owner's look and #260's handlers.
- **Product names** show in English from the catalog seed. The prototype used
  its own Arabic names. The naming style is deferred (#264).
- **The «الطلبات الواردة / السجل» tabs** in the prototype belong to the log
  page (#257, #263). #258 does not include them.

## Could not compare

- **The end dialog, rendered in the app:** its triggers are disabled until
  #260. Only its source was compared.
- **The phone board against a rendered `bc84f058`:** the prototype worktree
  must stay at `9c5858a7`, so only the CSS was compared.
- **The scene hand-off against a reference:** form C in the prototype has no
  scene flow.
- **Wholesale data on the board:** no wholesale rows can be created before
  #259. The type filter shows «الجملة 0».
- **Legacy orders (sent before #258) on the board:** they were removed from the
  scratch database for equivalence, so they were not rendered.
- **Times on the seeded board rows** read 3 hours late in the app, for example
  «02:05 م» for a request sent at 11:05. The review's seed script stored local
  times as UTC. That includes request #4, whose sending time the script
  overwrote. This is not an app defect.
- **The error, empty and loading states, rendered:** they were checked in
  source only (see above). The prototype's `requests-state=` switch and
  sending toggle were not driven.
- **A photo that fails to load, rendered:** the one seeded broken photo
  belongs to a rejected request, which leaves the board.

## Committed pairs

These are in [`comparison/`](comparison/). Each pair has the prototype on the
left and the app on the right, except where a name says `app-only` or
`proto-only`.

| File | Shows |
| --- | --- |
| `form-1440-ar-light-1-type.png` | step 1 without «التالي», with the wholesale seam card |
| `form-1440-en-dark-1-type.png` | step 1 in English dark |
| `form-1440-ar-light-3-picker.png` | the product list, with «أخرى» at the bottom |
| `form-1440-ar-light-4-lines-error.png` | a catalog line and an «أخرى» line, with only the «أخرى» description required |
| `form-1440-en-dark-4-lines-error.png` | the same, in English dark |
| `form-1440-ar-light-5-budget.png` | budget and photo |
| `form-1440-ar-light-6-review.png` | review, with «تعديل» on each section |
| `form-1440-ar-light-7-sent.png` | the sent screen |
| `form-390-ar-light-4-lines-error.png` | lines on a phone |
| `form-390-en-dark-3-picker.png` | the product list as a bottom sheet |
| `form-390-en-dark-7-sent.png` | the sent screen on a phone |
| `form-app-only-1440-ar-light-scene-handoff.png` | the scene editor hand-off: prompt on line 1, then the scene photo |
| `board-1920-ar-light.png` | the board in six columns, one row |
| `board-1920-en-dark.png` | the same, in English dark |
| `board-1920-ar-light-column-new.png` | the «جديد» column's cards, close up |
| `board-1920-ar-light-request.png` | the request page with the photo, phone and the three decision buttons |
| `board-1920-en-dark-request.png` | the request page in English dark |
| `board-1920-ar-light-closed.png` | a closed request, grey, with its note |
| `board-proto-only-1920-ar-light-end-dialog.png` | the «كيف انتهى الطلب؟» dialog (prototype only) |
| `board-app-only-1440-ar-light-notification-link.png` | the bell's «طلب مخصص جديد», and the request page it opens |
| `board-1440-ar-light.png` | owner-pending: the app's six 180 px columns beside the unapproved scroller |
| `board-1280-ar-light.png` | owner-pending: six 153 px columns, cramped cards |
| `board-390-ar-light.png` | phone: the app's stage tabs beside the unapproved scroller |
| `board-390-en-dark.png` | the same, in English dark |
