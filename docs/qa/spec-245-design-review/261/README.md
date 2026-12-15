# #261 design review: custom orders and wholesale requests in «طلباتي»

A reviewer who did not write the port compared the implementation with its
approved prototype on 2026-12-12, on the owner's Linux laptop. The owner
judges the concept, not the pixels.

- **Application:** branch `feat/261-my-orders-requests` at
  `de26eb72c7e9cdf54700a7d5c0ffbdd5ef4fcd2a`. Served from this review
  branch's tree, which is that commit with only this folder added.
- **Reference:** «طلباتي» C from #244, `SentRequestsPrototype.jsx` on
  `prototype/special-wholesale-orders` at `59788eac`, route
  `/orders?variant=C`, a signed-in customer.
  - It was served from the prototype worktree at `9c5858a7`. Between `59788eac`
    and `9c5858a7`, `SentRequestsPrototype.jsx`, its CSS module,
    `MyOrdersPage.jsx`, `requestCopy.js` and `requestLines.js` are unchanged
    (`git diff --stat` is empty).
  - `bc84f058` changes only staff files under `frontend/shared/specialRequestsPrototype/`.
    The prototype has no customer-side «مغلق», so the app's «مغلق» follows the
    coordinator's assumption on #261, in the neutral grey the admin board uses.
- **Decisions applied:** the #261 issue body and its 11 Dec decision comment,
  plus #245's «قرارات المعاينة» and «قرارات الاختبار».
- **Viewports:** 1440 × 900 and 390 × 844, in Arabic and English, with light
  and dark color schemes.

## How it was captured

Each side ran its own customer E2E stack (`scripts/e2e-stack.js`) with a
fresh `E2E_DATABASE_PATH` in the reviewer's scratchpad, on ports 5291 (app)
and 5292 (prototype). `playwright-cli` drove both sides.

- **App data:** the seeded `special-requests@example.com` customer
  (`E2ESpecialOrderStatesSeeder`), with requests that are pending (open
  follow-up stage), closed, rejected, and accepted at «قيد التجهيز» for 380 $
  with a photo.
  - The reviewer added four rows to the scratch database only: a pending
    **wholesale** request with two lines, plus shipped, delivered and
    cancelled requests.
  - No seeder or E2E test on this branch produces a wholesale row.
    Wholesale sending is #259.
- **Prototype data:** the block reads `sessionStorage`. The reviewer set
  it by hand to one pending wholesale request (with an organization) and one
  pending custom order, the shape `recordSentRequest` writes. The prototype
  shows only «بانتظار الموافقة».
- **Block shots** hide the site header, footer, chatbot button and the
  prototype's switcher bar, so a tall block is not covered. **Page shots**
  keep the header.
- **Reference photo:** the seeded photo is an 8 × 8 PNG fixture, so it renders
  as a 10 px dot (`details-7-*`). The `-photo-stand-in` shot routes the same
  URL to a 1600 × 1200 JPEG to show how a real photo lays out.
- **Dark:** with the dark scheme emulated, `matchMedia('(prefers-color-scheme: dark)')`
  was true, and the theme preference was set to `dark`. Both sides still render
  the page light (body `rgb(255, 248, 240)`, block white). Dark and light
  captures of the block are byte-identical on each side, so one dark pair is
  kept. «طلباتي» has no dark mode yet (#253).
- **Digits:** the block and every details view (requests 4 to 11) were
  scanned for ٠ to ٩, and none were found. Dates use `ar-SY-u-nu-latn`, and
  amounts use `en-US`.

## Verdict per screen

| Screen | Pair | Verdict |
| --- | --- | --- |
| Page placement | `page-ar-light-{1440,390}-*` | **Matches.** The block sits under the «طلباتي» header and above «سجل الطلبات», as one card. |
| Block, pending | `block-{ar,en}-{1440,390}-*` | **Matches the concept.** It keeps the same title, the type icon (building for wholesale, gem for custom), «طلب مخصص #N» / «طلب جملة #N», the warning badge «بانتظار الموافقة», «أُرسل في» with the date, and «منتج واحد» / «منتجان». The prototype's leftovers are gone. **Gap 1:** the wholesale row has no organization (see below). |
| Block, after the decision | `block-*-app` (app only, since the prototype has only pending) | **Meets the decisions.** «قيد التجهيز» and «تم الشحن» show in grey and «تم التسليم» in green, each with «السعر المتفق عليه: N $». «مرفوض» is red, «مغلق» is neutral grey, and «ملغي» is red with its price kept. |
| Row action | `block-*-app` | **Addition** following the online order rows: an outline «عرض التفاصيل» button at the row's end, which goes full-width under the row at 390. |
| Empty | `empty-ar-{1440,390}-*` | **Matches**, without the prototype's "from this tab" wording. «إرسال طلب» opens `/custom-order`. |
| Details | `details-*-app`, against `details-reference-online-order-*` | **Addition, no prototype.** It follows the online order details on the same page: the label and badge, then the facts (sent on, budget, agreed price when set), the product lines with quantity and description, the photo, and «العودة إلى الطلبات». This meets the #261 body: "lines, budget, photo and status". |
| Dark | `page-ar-dark-1440-*` | **Same as the prototype:** neither side has a dark style for this page (#253). |

## Dropped prototype elements

These were scaffolding, not part of the approved concept:

- **Dashed outline:** the prototype's own CSS comment says "a dashed outline
  marks it as the prototype's". The app gives the block the same card
  surface as «سجل الطلبات».
- **«نموذج أولي» tag:** this labels the prototype itself.
- **Hint** «تظهر هنا الطلبات المرسلة من هذه النافذة فقط، ولا يصل شيء إلى الخادم»:
  this describes the stand-in storage. It would be false once the block reads
  the server.
- **Switcher bar:** this is prototype tooling. `docs/agents/approved-ui.md`
  says to remove it when porting.

The approval recorded in `59788eac` is "after sending, the request shows in
«طلباتي» as «بانتظار الموافقة»", and the #261 decision is "a card showing the
type and status". All of that is kept.

## Gaps

1. **The wholesale row has no organization.**
   - **Prototype:** `SentRequestsPrototype.jsx` adds `· {organization}` to a
     wholesale row's meta line.
   - **App:** `frontend/customer-guest/src/pages/myOrders/SentRequests.jsx`
     line 70 has a `SEAM(#259)` comment in its place. Wholesale fields do not
     exist on this branch: no column, and the presenter does not return them.
   - **Ownership:** this is a missing field against the prototype, owned by
     #259. The #261 body does not list it. The coordinator decides whether
     #261 can merge with the seam. Whichever of #259 and #261 merges second
     must fill the seam and add E2E coverage of a wholesale row.

## Non-blocking notes

- The seeded reference photo is an 8 × 8 fixture, so the accepted request's
  details show a dot. A real-size photo lays out correctly (at most 320 × 240,
  rounded). The photo has no visible caption, only alt text.
- In English the page heading «طلباتي», its subtitle and «سجل الطلبات» stay
  Arabic (the rest of the page is Arabic-only, #253).
- English amounts read "380 $". The app uses the same order in both languages.
- At 390 a long meta line wraps its last item («منتج واحد») to a new line,
  and the pending badge on «طلب مخصص #4» drops under the label.
- The details view has no visible "products" heading over the lines, only an
  `aria-label`.
- **Out of scope (older «طلباتي» code, #253):** `MyOrdersPage.jsx` still
  formats with `ar-EG` and `toArabicDigits`. In the prototype tree's
  «سجل الطلبات», dates and totals read «١٢ ديسمبر ٢٠٢٦» and «٢٤٠,٥٠ ل.س». Its
  return section says «اختر القطع» and «القطعة ١». The new block and the
  details view are clean.

## Not compared

- **The send flow:** sending a request and pressing «عرض طلباتي» on the sent
  screen was not walked visually on either side. `tests/my-requests.e2e.ts`
  covers it in the app (the implementer ran it, and this review did not rerun
  it).
- **Loading and error states:** the skeleton and «تعذّر تحميل…» states were
  not compared. The prototype has neither.
- **Shipped, delivered, cancelled and wholesale rows:** these come from
  reviewer SQL rows, not from #260's admin actions or #259's form.
