# Six cross-role journeys, 29 December 2026

[Ticket 125](https://github.com/ASalloum1/Damascene-Art/issues/125) covers section 3.5 of [the round decision](https://github.com/ASalloum1/Damascene-Art/issues/92) and [withdrawal and zeroing](https://github.com/ASalloum1/Damascene-Art/issues/95). The starting point was local `f97713d3a`, including the storefront and assistant. The [runner](../../frontend/store-manager-dashboard/README.md#cross-role-journeys) built all three apps and a separate demo shop with the public seed names. Each run used a fresh SQLite copy, simultaneous Chromium sessions, real Laravel and Reverb, mail captured to files and a local scene service. No private pictures or raw reports are included here.

## What agreed

The test names below refer to [the permanent browser suite](../../frontend/store-manager-dashboard/journeys). Each ran in Arabic at 1440×900 and with touch at 390×844. The database connection used for comparisons is read-only.

| Test | What crossed the portals | Independent checks |
| --- | --- | --- |
| `order` | A customer buys 3 pieces for $45 after a $15 coupon. The supplying branch hands them off. Online ships and delivers. Another branch takes 1 sellable and 1 damaged unit and records a promise for the third. | Two mail captures, stock, $30 net refund, duplicate refusal (409), both daily logs. Sending $30 debits online before receipt. A $23 receipt credits only $23. Admin releases the $7 shortage. The three roles agree on dues and cash. |
| `last` | The till sells the last piece for $260 after checkout opens. The customer sees an Arabic refusal naming the piece, then removes it from the cart. | 409 with no quantity disclosure, one matching POS invoice in the daily log, the branch gains $260, no order or email. No negative or over-reserved balance for the product at any site. |
| `transfer` | A branch requests 3, admin compares sources, the sender ships, the receiver counts 1. Admin accepts 1 found and records 1 lost. | The source holds 3, then 2, then 1, then 0. Physical stock falls by 2 at source and rises by 1 at destination. Both logs, events and notification audiences agree. |
| `cash` | A $40 invoice, $15.25 payment and $4.75 expense leave $24.75 due. An old withdrawal is refused. Exact count sends no alert. A $3.25 shortage alerts admin alone. | Correction reaches the open branch screen. A $10.50 withdrawal and then $1,226.45 leave zero. Paired movements, balances, notifications and management ledger agree. Negative amounts read with the sign at the left in both bells. |
| `messages` | Customer and online share a browser context. Support text and a maximum-size image reach online and admin, with a single admin bell entry. Staff claim and reply, exchange internal and packing messages. | Channel events, saved senders, image bytes, branch 403, customer logout with staff still signed in. Disabling the manager turns both the session and paired scanner from 200 to 401 and removes its token. |
| `approval` | Branch fills a gallery including a scene. The customer cannot find the proposal. Online reviews it from the bell. The branch sees the decision and the customer opens both images. | Unsigned draft denied, gallery order and bytes, reviewer, notification recipients, 2 physical units. Approval alone grants no online source, so the card appears among unavailable pieces (ADRs 0006 and 0056). |

## Reproduced and repaired

| Before | Regression check |
| --- | --- |
| P1. A receipt notification opened the already loaded online report with $0 received and $30 outstanding. The branch had counted $23. | `order` leaves the sender on the same tab. Both dialogs must show $30 sent, $23 received, $0 released and $7 outstanding. Interrupting a later refresh also exposed a lost $5 draft. Retry now restores it without opening stale details. |
| Creating a product accepted stock at an inactive branch (201). | `AdminOnlineVisibilityTest` expects 422, no product, category or balance, and a successful warehouse addition. The create path now checks kind and active status under the same lock as the write. |
| Admin home counted $100 at a disabled branch that the management treasury excluded. | `RoleDashboardSystemTest` keeps $22 of historical sales, excludes the branch and its cash, and restores the balance on reactivation. Dues stay in the historical accounting. |
| A rejected withdrawal without a count told admin to reconfirm an entered count. | `cash` checks the existing balance-and-amount warning after a real 409 and no withdrawal. The saved-count and count-entry warnings remain separate. |

Each journey was seen failing before acceptance. The order and stock tests caught a missing coupon and a missing sale respectively. Transfer and cash rejected deliberately wrong expected values. Messaging caught a still-valid session and approval caught a pending request. The older reports of duplicate first-contact alerts and misplaced minus signs did not reproduce on this base.

## Run evidence

12 of 12 passed, with 124 private checkpoint images. Local run directories are named `journey-<test>-<size>-<suffix>` under the temporary directory and in the manager app's ignored `.e2e/` report folder. These identifiers let the owner match the report to the local evidence while it lasts.

| Test | Laptop suffix | Phone suffix |
| --- | --- | --- |
| order | vFVpsJ | P2d7iX |
| last | 1u4CPi | YjGHRo |
| transfer | FqC8AJ | yrtX1i |
| cash | 8FBtzb | rfB494 |
| messages | Wi6i5b | A4oUdX |
| approval | a8m0dh | 5kZenJ |

- The runner used strict cache, zero retries and no agent steps. All selected E2E reports showed zero model calls. The new tagged visual check for the withdrawal warning is written but was explicitly excluded from the run.
- Seven related files passed with 54 results including setup. These covered both staff settlement reports, manager notification links, admin home treasury and treasury management, customer support (including the guest path) and checkout (including 422 and 500 errors).
- PHPUnit passed in groups of 183 tests / 2,351 assertions (stock, demo and SQLite staff writes), 11 / 335 (dashboards), and 38 / 988 (treasury and concurrent additions). The treasury group covers forbidden withdrawal POSTs from both manager roles, COD withdrawals, funding and reversals. These were server checks, beyond the branch browser journey.
- The separate demo check reconciled. The three production builds passed with large-chunk warnings. Targeted ESLint, TypeScript for the journey files, Pint, dev-tools, upload cleanup and Western digit checks passed.

## Decisions and limits

- The original check got 201 for an expense, a proposed addition and a POS sale after disabling the branch. The owner settled this on 29 December in [ADR 0071](../../decisions/0071-disabling-a-branch.md). All three now fail under the write lock. [Account and branch status](https://github.com/ASalloum1/Damascene-Art/issues/329) remain separate.
- The checkout link remains in a sold-out cart. [ADR 0056](../../decisions/0056-sold-out-products-stay-visible.md) keeps checkout available to explain the alternatives. The unavailable line contributes nothing to the total.
- Checks covered actions, reloads, reversibility where applicable, touch access, Arabic errors, displayed data and horizontal overflow along these paths. They do not exhaust every control, guest action or error on each screen. Full role tours, design comparison, English and dark-mode coverage of all six, physical devices, live-model review and exploration, paid AI, external delivery and CI remain outside this run. The issue stays open pending its CI gate.

## Disabled branch follow-up

The new `branch` journey passed in Chromium on an Arabic phone viewport and an English dark laptop viewport. Admin disabled and re-enabled the branch while the manager had an invoice, expense and proposal open. The manager kept the $18.75 total, description and proposed name. The test checked the warning, disabled controls and access to returns. The server checks first caught trading still allowed, then dashboard, transfer and settlement access refused. The corrected run passed 314 tests with 5,191 assertions including the demo shop. The two tagged visual checks await the separate live run.

The follow-up started from local `35eef3a2f`. All six original journeys passed again on the laptop. Both branch runs and those six used strict cache, zero retries, zero agent events and zero model calls. The manager unit suite passed 61 checks. The two staff builds, lint and Pint passed with existing bundle size and Admin Fast Refresh warnings.

All 51 writes in [StoreManager.php](../../backend/routes/StoreManager.php) are relative to `/api/store-manager/`. This is a source inventory. The tests exercise selected cases. Existing role, ownership and state checks still apply.

| Write | Result while disabled |
| --- | --- |
| `POST expenses` | Refused. A separate expense starts new work. |
| `POST product-requests` | Refused. Covers new cards, stock additions, edits and restocks. |
| `POST pos/draft/lease`, `PUT pos/draft/coupon`, `PUT pos/draft/line`, `POST pos/draft/review`, `POST pos/draft/edit`, `POST pos/draft/sale`, `POST pos/draft/scans/{id}/ack` | Refused. These acquire, edit, review or sell a draft or acknowledge a scan. |
| `POST transfers` | Refused. Both ends of a new transfer must be active, including when Admin initiates it. |
| `DELETE pos/draft/lease` | Allowed, because releasing the till leaves the draft in place. |
| `POST pos/pairing-codes`, `DELETE pos/phones`, `PATCH pos/phones/{id}`, `DELETE pos/phones/{id}` | Allowed, because pairing, renaming and revoking devices do not sell anything. |
| `POST pos/returns/{id}/confirm`, `POST pos/returns`, `PATCH pos/returns/{id}`, `DELETE pos/returns/{id}`, `POST return-visits`, `PATCH return-visits/{visit}`, `DELETE return-visits/{visit}`, `POST return-visits/{visit}/confirm` | Allowed, because returns settle previous sales. |
| `POST damaged-inventory`, `POST damaged-inventory/{unit}/repair-receipt` | Allowed, because damage and repair records account for existing stock. |
| `POST settlements/{settlement}/receipts`, `POST treasury/counts` | Allowed, because the manager must still receive funds and count the till. |
| `POST refused-parcels/{refusal}/receive` | Allowed, because receiving a refused parcel closes a delivery, including a linked courier expense when `courier_paid` is positive. |
| `POST vendor-invoices`, `POST vendor-invoices/{invoice}/payments`, `POST vendor-invoices/{invoice}/notes`, `POST vendor-invoices/{invoice}/discounts`, `PATCH vendor-invoices/{invoice}/status` | Allowed. Vendor invoices and payments are outside the decision. |
| `POST product-requests/{productRequest}/scene`, `POST product-requests/{productRequest}/gallery/scene` | Allowed, because these act on an existing pending proposal. |
| `POST orders/{order}/status` | Allowed for existing orders in scope without allocations. The online manager keeps exclusive delivery actions. |
| `POST order-fulfillment-tasks/{allocation}/handoff`, `POST order-fulfillment-tasks/{allocation}/undo-handoff`, `POST order-fulfillment-tasks/{allocation}/shortage`, `POST order-fulfillment-tasks/{allocation}/messages` | Allowed, because these complete or correct assigned fulfillment work. |
| `POST messages/{kind}/{message}/status` | Refused regardless of branch status. Branch managers have no customer support access. |
| `POST notifications/{notification}/read`, `POST notifications/read-all`, `PUT profile`, `PUT profile/password` | Allowed, because the account and its notifications remain active. |
| `POST transfers/{transfer}/ship`, `POST transfers/{transfer}/receipt`, `POST transfers/{transfer}/report-found`, `POST transfers/{transfer}/cancel` | Allowed, because these handle an existing transfer. Sender, recipient and cancellation rules still apply. |
| `POST transfers/{transfer}/resolve-found`, `POST transfers/{transfer}/resolve-lost` | Refused to branch managers regardless of status. Admin still resolves found and lost quantities. |

The scanner also writes through [Api.php](../../backend/routes/Api.php). Under `/api/pos/`, `POST phone/scans` and `PUT phone/coupon` are refused because both change the sale. `POST phone-pairings`, `POST phone/heartbeat` and `DELETE phone` are allowed because they manage the device session.

## Locked production dependencies

Static triage on 29 December. No package changed. The table maps the advisories to application paths that use the affected features. It does not establish exploitability or certify the remaining dependencies.

| Production path | Advisory identifiers to review |
| --- | --- |
| Laravel reads JSON, nested arrays, optional fields and enumerations in the public API, including `SendChatMessageRequest` | PKSA-273f-gxck-7gpy, PKSA-5dj2-fd25-jhbd, PKSA-nbbk-znnv-3y2b, PKSA-6gnv-zb3x-x4nv, PKSA-7fhc-d1t3-wccc |
| Distinct items in restock, image ordering and custom orders. Numeric and decimal amounts in settlement requests | PKSA-8xww-thk8-8pd2, PKSA-72qz-99bg-gc1h, PKSA-9k58-88tz-n56v, PKSA-7567-ypy7-f3yn, PKSA-16fm-tg19-kz9f |
| Multipart support and gallery uploads, HTTP request headers | PKSA-4zx3-v5y3-4kd2, CVE-2026-149603, CVE-2026-108082 |
| Temporary signed scene and review links in `ProductRequestGalleryService` and `SceneController` | PKSA-ttj4-387d-f4dg, PKSA-m5cs-t1y6-qpcs. These links use named parameters, so the numeric-key condition of PKSA-z7tc-rpn4-1cc2 was not established. |
| Email validation and recipient addresses for activation, account changes, resets and order mail | Laravel PKSA-xggw-63vc-6cjz, PKSA-mdq4-51ck-6kdq and Egulias PKSA-q5t3-8g8c-p7t9, PKSA-vkg8-98zx-4wms, PKSA-drj8-zmg7-q2hs. Symfony Mime CVE-2026-149607 and CVE-2026-45067 concern addresses. SMTP CVE-2026-149610 is relevant when Gmail delivery is enabled. |

The locked non-development Composer audit reported 133 entries in 17 packages. Outbound Guzzle response handling (PKSA-3vmw-783p-b41f), forwarded headers (CVE-2026-149622 and CVE-2026-149602), host-derived URLs (CVE-2026-135802), and PostgreSQL grammar (PKSA-gzfy-jkc7-87gz) depend on the upstream, deployment or future database. Check those conditions before production. No untrusted Markdown rendering, user-supplied proxy configuration or client-controlled environment files were established in this review.

The storefront npm audit reported zero. Each staff lockfile reported 10 affected packages. Only `fflate` was in the installed production dependency tree. GHSA-px8p-9vwx-vf98 concerns `unzipSync`. The PDF renderer reaches `png-js`, which imports `unzlib`. No application call to the affected entry point was found.

## For PostgreSQL and production

For branch status, replace the SQLite-only no-op write in `BranchTrading` with the existing row lock alone. Test concurrent disablement against sale confirmation, phone scans, expenses, proposals and transfers in both directions on PostgreSQL. Measure the profile refresh load from open manager tabs.

The browser reader and snapshot preparation use SQLite. Replace both for a PostgreSQL test database. Replay the stale checkout, duplicate return and treasury cases with competing connections and the real queue. Today's browser interleavings were sequential writes. The SQLite request tests held a real competing write lock, without sustained queue traffic on the development stack. Recheck lock order, job retries, unique operation keys, mail delivery after commits and recovery of database and media together. Keep pairing codes, signed links, reports and captures private.
