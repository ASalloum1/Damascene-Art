# Staff products hub · #157 implementation and QA

Phase 1, 2026-12-13. Source inventory at `4c919766` on `feat/157-products-hub-port`.
The comparison baseline for integration is `origin/sandbox` (`a87bcdf0` when inspected).
Phase 2 covers units 1–9 and the isolated #163 alignment adjustment. Final QA and owner comparison are pending.

## Scope and approvals

The [register](README.md) assigns B160-01 through B160-13 and B161-01 through
B161-10 to these staff flows. B160-14 belongs to the separate customer gallery
work. Preserve the completed POS, coupon, pairing and scanner paths from
[the previous batch](160.md), including Q63–Q66. No changes to category
management, the daily log, treasury, expenses, inventory or transfer screens,
standalone scene pages or product naming policy. The owner accepted #163 as built
from R-RS (`0ec5f580`, `112af6e4`). Only its shared list card alignment changes.

The [port rule](https://github.com/ASalloum1/Damascene-Art/issues/157#issuecomment-7446800294)
and the December 13 decisions for [catalog and labels](https://github.com/ASalloum1/Damascene-Art/issues/160#issuecomment-7669442943)
and [add, edit and gallery](https://github.com/ASalloum1/Damascene-Art/issues/161#issuecomment-7669440824)
require copying the selected JSX and CSS from Git, connecting real data and
then restoring production additions. The [earlier annotations](https://github.com/ASalloum1/Damascene-Art/issues/161#issuecomment-7669073157)
still govern the two QR exceptions. The owner compares the rendered pairs.

## Pinned sources and entry points

All source paths in this table start at `frontend/store-manager-dashboard/src/pages/`.
`Hub` means `ProductsManagementIntegrationPrototype.jsx`. The catalog entry is
`/?prototype=product-management&section=products`. Switch role inside the
prototype to `stores`, `branch` or `online`. Only the prototype has these switches.

| Register rows | Approved code | What to take |
| --- | --- | --- |
| B160-01–06, 13 | [R-IMG A · e13c4f18](https://github.com/ASalloum1/Damascene-Art/blob/e13c4f184587652ba71b35b00580b459779e4214/frontend/store-manager-dashboard/src/pages/ProductsManagementIntegrationPrototype.jsx#L640-L1030) · [#98](https://github.com/ASalloum1/Damascene-Art/issues/98#issuecomment-7232763800) | Hub role tabs, page header, table headers, filters, grid, actions, visibility switches and store section. Use its module CSS, `ProductsPage.module.css`, `QrPosLabelsPrototype.module.css` and corresponding `../components/ui/` FilterBar, DataTable, Badge, Button, ActionMenu and Modal styles. Product name, photo or «عرض الصنف» leads to Hub lines 1229–1338 and `PrototypeImageLightbox.jsx` with its CSS. |
| B160-07–09, 11 | [R-IMG single](https://github.com/ASalloum1/Damascene-Art/blob/e13c4f184587652ba71b35b00580b459779e4214/frontend/store-manager-dashboard/src/pages/ProductsManagementIntegrationPrototype.jsx#L1104-L1164) · [#85 A](https://github.com/ASalloum1/Damascene-Art/issues/85#issuecomment-7168446778) | Hub row and grid QR toggles, slim selection bar and single-product modal from «طباعة ملصقات QR». Take the matching QR CSS and preview placement from `QrCodeSvg.jsx`. Supply a real symbol. |
| B160-10 | [R-RS · 24c50983](https://github.com/ASalloum1/Damascene-Art/blob/24c509836a0b3a486bef6fa6e7d3537f62803333/frontend/store-manager-dashboard/src/pages/ProductsManagementIntegrationPrototype.jsx#L1024-L1084) · [#86](https://github.com/ASalloum1/Damascene-Art/issues/86#issuecomment-7189774710) · [Q8](https://github.com/ASalloum1/Damascene-Art/issues/157#issuecomment-7607965136) | Select two QR icons, then «مراجعة وطباعة». Hub queue helpers and picker list, steppers, empty message and format/action footer with this revision's `QrPosLabelsPrototype.module.css`. |
| B160-12 | [R-QR A · fc183b12](https://github.com/ASalloum1/Damascene-Art/blob/fc183b12d739f64d767c5e457f250cfe6a1d6614/frontend/store-manager-dashboard/src/pages/qrLabelPrototypeUtils.jsx#L226-L461) · [Q62](https://github.com/ASalloum1/Damascene-Art/issues/160#issuecomment-7666983637) | From either label dialog print or download both sizes. Port the sheet calculations, wrapping, mirrored sticker positions and drawing order from `renderLabelPages`. Keep the working PDF and QR tooling below. |
| B161-01–04 | [R-IMG intake](https://github.com/ASalloum1/Damascene-Art/blob/e13c4f184587652ba71b35b00580b459779e4214/frontend/store-manager-dashboard/src/pages/ProductIntakeDialogPrototype.jsx#L94-L258) and [R-QR card](https://github.com/ASalloum1/Damascene-Art/blob/fc183b12d739f64d767c5e457f250cfe6a1d6614/frontend/store-manager-dashboard/src/pages/ProductIntakeDialogPrototype.jsx#L121-L148) | `/?prototype=product-multi-images` opens new intake. For each role use the catalog header or row «إضافة دفعة». Take `ProductIntakeCardsPrototype.module.css` form, summary, field pair and footer, plus R-QR's inline card and toggle styles. |
| B161-05–07 | [R-IMG edit](https://github.com/ASalloum1/Damascene-Art/blob/e13c4f184587652ba71b35b00580b459779e4214/frontend/store-manager-dashboard/src/pages/ProductsManagementIntegrationPrototype.jsx#L1339-L1423) | `/?prototype=product-management&scenario=marketing-edit` opens Admin direct edit. Use actual row actions for online and branch. Take Hub's `openEdit`, edit modal, `editForm`, intake form styles and role-specific footer. |
| B161-01–03, 05–10 | [R-IMG gallery A](https://github.com/ASalloum1/Damascene-Art/blob/e13c4f184587652ba71b35b00580b459779e4214/frontend/store-manager-dashboard/src/pages/ProductMultiImagesPrototype.jsx) · [guide](https://github.com/ASalloum1/Damascene-Art/blob/e13c4f184587652ba71b35b00580b459779e4214/frontend/store-manager-dashboard/PRODUCT-MULTI-IMAGES-PROTOTYPE.md) | `VariantACard`, `VariantAEditorialGrid`, `ProductMultiImagesPrototype`, `MarketingSceneDraftPrototype`, `PrototypeImageLightbox` and matching CSS. Use the transitions in `productMultiImagesPrototypeData.js` without samples, mock states or simulation buttons. |

## Live entry points and data

Paths below are relative to each app's `src/`. All overlays open inside the catalog.
Keep the lazy routes and the shared `ProductsHubChrome.jsx` action slot.

| Role and URL | Files and controls | API contract under the role prefix |
| --- | --- | --- |
| Stores Manager, `/admin/products?tab=catalog` | `Admin-panel`, `pages/admin/` → `AdminProductsHub.jsx`, `AdminCatalog.jsx` (including `EditCardDialog`), `adminOnlineVisibility.js`, `AdminProductDetails.jsx`, `AdminQrLabels.jsx` and CSS, `DirectAddStock.jsx`, `AdminCardGallery.jsx`. Header adds directly. Row and details open batch or edit. | `api/adminApi.js`, `/api/admin`. Read products, transfers, online-catalog, stores, categories and product-requests/locations. POST product-requests/direct-add, PUT products/{id}, POST status, DELETE card. PUT online-sources/order, online-sources/{store}/status, products/{id}/online-sources/{store} and products/{id}/online-visibility. |
| Branch, `/store/products?tab=catalog` | `store-manager-dashboard`, `pages/` → `ProductsHubPage.jsx`, `ProductsPage.jsx` and CSS, `ProductCatalog.jsx`, `productCatalogData.js`, `ProductDetailsHost.jsx`. Own stock, header add, row or details batch and «طلب تعديل». | `context/StoreManagerContext.jsx` → `utils/storeApi.js`, `/api/store-manager`. GET products and products/{id}/images. POST product-requests as addition or modification. No direct writes to the shared card or balances. |
| Online Manager, `/store/products?tab=catalog` | Same Store files, online role. Online visibility, direct intake at the Online store and direct edit. | `/api/online-manager`. GET products with sources, images and offered quantities. POST product-requests/direct-add. PUT products/{id}, products/{id}/online-visibility, products/{id}/sources/{store}, sources/{store}/status and sources/order. |

Both apps use `components/products/QrCodePreview.jsx`, `utils/qrCodeImage.js`,
`utils/pdf/{QrLabelsDocument.jsx,fonts.js}`, `api/productImagesApi.js`
and `api/sceneMarketingApi.js`. Store loads the renderer through
`utils/pdf/loadPdfRenderer.js`. Admin imports it on demand in `AdminQrLabels.jsx`.
For authorized saved cards use the role's
`products/{id}/images` list, upload, reorder, primary and delete endpoints.
Theme lookup, generation and publication use `/api/staff/scene`. Preserve
[staff sessions](../../../decisions/0014-scoped-browser-sessions.md) and
`frontend/shared/{browserStaffSession.mjs,staffSession.mjs,staffUpload.mjs}`.

Shared destinations in `frontend/shared/` are `ProductCatalog.jsx`,
`productCatalog.module.css`, `VisibilitySwitch.jsx`, `ProductDetailsDialog.jsx`,
`ProductGalleryViewer.jsx`, `ImageLightbox.jsx`, `productIntake.module.css`,
`ProductGalleryGrid.jsx`, `ProductGalleryDraftEditor.jsx`, `ProposalGalleryEditor.jsx`,
`LiveCardGallery.jsx`, `ProductGalleryEditor.jsx`, `DraftMarketingScene.jsx`,
`MarketingSceneSection.jsx`, `SceneSourcePicker.jsx` and their styles.
Keep `useProductGallery.js`, `productGallery.mjs`, `sceneSource.mjs` and
`productCode.mjs` as production adapters. Scope the port to these entry points.

## Additions and decisions to preserve

Each row names the source and where the behavior belongs after copying the reference.
Existing implementation commits are evidence of behavior, not separate design approvals.

| Addition or exception | Source | Placement and acceptance check |
| --- | --- | --- |
| Role-specific tabs and phone wrapping | #59, [#130 §§4–5](https://github.com/ASalloum1/Damascene-Art/issues/130#issuecomment-7437574873) | Header action slot above the tabs. Branch 4, online 5, Admin 4. At 390 Admin shows 3 then the last centered. Keep direct add in the products header. |
| Product identity independent of QR | #130 §2, ADR 0015 product QR and owner follow-up | Show DA on catalog rows and details. Selected summaries show the real QR identifier beside a symbol when available. Search name, details, numeric ID and both codes. |
| Live filters and paging | #130, `c29c32bd`, `3598d11b` | Derive options from data, keep the 200 price boundary, reset the page on filtering and retain table page size. All filtered products must be reachable in grid view. |
| Missing data fallbacks | #130, `32504e76`, `8733111a` | Package placeholder, uncategorized and missing-description copy. Keep the primary mirror while loading the saved gallery and the existing legacy scene fallback. |
| Correct failed-load and empty states | #160 V2–V3, `a97b7df6` | Loading, retryable first failure, cached refresh failure and package-icon no-results hint remain distinct. |
| Dark menu and reset control | #160 G1, V1, `a97b7df6` | Navy menu with light keyboard focus and hover states, 42×42 reset legible before and after filtering. |
| Catalog theme scoping | #160 `9f79ee79`, `359b61ae`, `2c539b3d` | Keep themed inputs, table, cards and solid gold selection under explicit and system themes. |
| Saved gallery counts | #160 `06081472`, `eba3b034` | Table thumbnail and grid badge only for multiple photos, including online API images. |
| Complete Admin balances | #160 V4, V6, `a97b7df6` | Include zero quantities, wrap long site chips, keep units with amounts and collapse details to one column on phones. |
| Translated system locations | #160 `6c89f642`, #243 | Localize warehouse and Online store by kind. Retain actual branch names. |
| Online warehouse allowance | #66, #130, ADR 0006 | Catalog and details show offered quantity only, capped by available stock and remaining grant. Use API availability for online totals. Never expose raw warehouse stock. |
| Three visibility levels | #59, #86, ADR 0006, #160 V5 | Row/card and details control product-wide visibility. Compact per-source pills explain disabled states. Global store switches preserve per-product choices. The owning Online location is outside the configurable source list. |
| All-channel disable and enable | #160 owner, ADR 0006 | Admin menu «تعطيل البطاقة» / «تفعيل البطاقة» toggles hidden/active separately from online hiding. |
| Confirmed card deletion | #243 `6f1ce373` | Admin row menu only. Confirm first, report success only after deletion, explain unfinished transfers and pending photo publication separately in the extended error toast. |
| Source priority | #66, #160 owner | In «ظهور منتجات المتاجر أونلاين» add a numbered badge and drag handle per configurable source in both roles. Focused arrow keys reorder. Persist the full ordered ID list, support non-adjacent moves, retain focus and recover from refusal. No arrow buttons. |
| Contextual navigation | #243 `a890adf7`, #130 | Keep inventory-to-editor entry repeatable, clear stale linked IDs, close details before actions and carry the selected ID to refill or transfer where authorized. |
| Real QR eligibility | #108, #129, ADR 0015 | Start with no seeded selections. Disable selection and printing without a code, including Admin single print from both menu and details. Keep selection across filters and views. |
| Inventory details label action | R-RS, #157 runner decision, 2026-12-13 | `AdminProductDetails.jsx` opens the same single dialog from catalog and warehouse details. Disable without a real code. No inventory or transfer file changed. |
| Copy defaults and capacity | #59, #108, R-IMG and R-RS, owner decision 1 | Single starts at the displayed stock with fallback 2 for unknown or zero stock. Batch starts at 2 per selected product. Both keep the 1,000-copy maximum. |
| PDF dismissal | R-IMG and R-RS, owner decision 2 | Close on successful download. Printing and failed exports leave the dialog open. Preserve the batch queue outside the dialog. |
| Equal-height request cards | #163 owner decision, 2026-12-13 | `ProductRequestQueue.module.css` stretches each grid row, stacks cards vertically and pushes the price and review action to the bottom. Also applies to «طلباتي». Compare a long store name and two-line title side by side before (`44252af6`) and after (`952c5284`). |
| Store dialog heading | #160 `db17b968` | Keep title at reading start and close at end in both languages without changing the shared camera dialog. |
| Mirroring and dark QR contrast | #160 `9f79ee79`, `2c539b3d`, `e0bcce85` | One DOM order follows direction for metadata, steppers, A4 then thermal, print then download. Gold dark-theme code chip. |
| Scannable labels | #85, #108, #160 V8 | Replace the prototype hash matrix with real Q-level encoding, 4-module quiet zone and high-resolution black-on-white output. Preserve physical sheet dimensions. |
| English A4 cut line | Q62 `aad3120e` | Four light dashed sides in either language without a solid navy inset. Keep thermal framing. |
| Offline PDF export | #243 `9324fa92`, #129 | Bundled Tajawal, lazy PDF loading, busy and failure states, existing filenames, print iframe and URL cleanup. |
| Real stock destinations | #130, ADR 0008 | Admin chooses an authorized location with warehouse identification. Branch and online show their assigned site read-only. Quantity is a positive integer. Batch sends existing ID and quantity, plus Admin destination. |
| New-card QR exception | #161 owner | Preserve default-on «تفعيل QR» and submit `qr_enabled`. No sample image, placeholder code, label counter or pending QR identity. |
| Existing batch QR exception | #161 owner | Enlarge the R-IMG summary with primary image, name, DA code, price, details and real QR when enabled. No separate QR section or toggle. |
| Live field contracts | #130 `32504e76`, ADR 0008 | Retain decimal prices, field limits and role-specific validation. Leave existing Admin edit-only store and dependent category controls intact. No new picker or category changes. |
| Branch submission | #130, ADR 0008 | Successful submission returns the actual request number and existing navigation. No premature stock, card or shared-image change. |
| Editing context | #130, `c29c32bd` | Retain the Store selected card's photo, name, details and price when editing. Keep the approved role-specific edit title and form order. |
| Branch gallery protection | #131, ADR 0023 | In the edit proposal preserve base fingerprint, revision, saved IDs, removed entries, file indices and scene references. Added/removed tags and «إبقاء الصورة» affect only the proposal. |
| Ordered direct-add files | #131 `5c4e0f8c`, ADR 0022 | Keep uploaded files in order, independent primary index and optional scene draft ID/index in the multipart body. |
| Live direct gallery mutations | #112, #131, ADR 0022 | Admin and online save photo changes immediately. Keep card fields on submit, refresh the primary on close and reconcile optimistic edits against the server. |
| Permanent photo confirmation | #243 `6426321f` | Confirm a saved photo deletion inline, restore focus on cancel, keep draft and reversible proposal actions immediate. |
| Stale gallery recovery | #243 `9258966f`, `ee0a53ba`, `a962d4ca` | Restore and reload after rejected writes. Localize rejected file, changed order, last-photo and replacement errors. |
| Truthful upload feedback | #131 `71caae40`, `eb01d4d4` | Distinguish saving from full, suppress stale count notices, revoke temporary URLs and prevent duplicate submissions. |
| Single add-window scene draft | #131, `productGallery.mjs` | Replacing a generated draft replaces the earlier draft entry, retaining uploaded photos and the five-active-image limit. |
| Scene generation from real sources | #131 `576e48e7` | Use selected active file or same-origin photo and configured theme. Keep waiting, generating, failed and full states. Use a private draft before the card exists. |
| Publication recovery | ADR 0011, `8a3749e3` | Warn when intake succeeds but publication is pending. Keep the saved-card publication retry inside the scene section. Never repeat stock intake. |
| Re-add a removed scene | #243 `cf7daf28` | Retain the generated preview after deleting its gallery copy, clear the added state and permit one re-add. No automatic primary. |
| Error presentation | #243, ADR 0034 | Localized field errors under fields, load failures on retry cards, operation feedback in informational toasts with a plain X and no action buttons. |
| Locale and session isolation | ADRs 0014, 0037, #157 | Relative staff API calls with scoped cookies and CSRF. Western digits throughout, logical layout, app theme tokens and Lucide icons. |

## Concept audit before implementation

These findings describe the starting point at `4c919766`. The implementation table below maps each change. Rendered comparisons are still pending.

| Reference | Gap to check and close |
| --- | --- |
| R-IMG catalog and details | The shared catalog identifies #86 as its base. The grid maps only `pageRows` without grid paging and lacks the selected-card outline. R-IMG maps all filtered cards. Restore the selected state after a real interaction, keep gold QR selection separate and preserve filters on return. Store «نقل بضاعة» currently switches tab without the product ID. The #162 branch owns that handoff (`9d4aeb13`, `20202e03`). It remains unchanged here. |
| R-IMG single and R-RS batch | Separate app implementations reset counts on open. The live batch stepper cannot decrement the last copy to remove a row. Port R-RS removal through zero, retained queue and empty state with disabled print/download. Check actual row order, preview, total, format and dismissal in each role. |
| R-QR sheet | The apps use React PDF instead of the prototype canvas. Move the reference layout calculations into the real render path. Check 21/22 labels, mirrored columns, two-line name, category, brand, navy price pill, quiet zone, cut guides and thermal 50×30 mm. Keep actual QR, embedded fonts and vector output. |
| R-IMG intake and R-QR toggle | Admin currently pairs name with price ahead of details. Both apps show a sample on new products and a separate batch QR block. Restore gallery → scene → name → specifications → price → quantity and location → new-card toggle. Batch uses the reference summary (120 px image on desktop) and field pair with the owner exceptions above. |
| R-IMG edit | Replace the generic edit label and mixed intake layout with «طلب تعديل» or «تعديل المنتج وصوره» across menu, details, title and related guidance. Preserve the Store selected-product information and Admin metadata. Keep draft and direct saves separate. |
| R-IMG gallery A and scene | Reuse the pinned card, upload-last grid, source picker, full previews and lightbox. Verify 1–5 active JPEG/PNG/WebP images up to 5 MB each, keyboard and drag ordering, phone move controls, primary independent of order, promotion on delete, last-photo guard, source removal, scene inserted once, save and reopen. Keep the picker in the form, without prototype sandbox tools. |

## Atomic implementation order

1. Port the R-IMG catalog header, controls, table and grid into the staff routes. Wire role data, paging and filters.
2. Port details and the read-only viewer. Restore role balances, visibility, navigation, Admin status and delete protections.
3. Implement source ordering with drag, keyboard and numbered priority using the existing sortable library and both order APIs.
4. Port QR selection and single print from R-IMG, then the batch queue and dialog from R-RS.
5. Port R-QR sheet layout to the real export path and preserve Q62, offline fonts and decodable output.
6. Port the R-IMG intake form and R-QR toggle. Wire new-card and existing batch submissions with the December 13 overrides.
7. Port the R-IMG edit window, role-specific actions and protected data adapters.
8. Port gallery A and lightbox controls, then restore live saves, draft order, proposal safety and confirmations.
9. Port the embedded scene section and wire draft, publication and retry behavior.
10. Record the final evidence and remaining gaps separately when authorized.

For each UI unit, trace copied blocks to the pinned file and selector, retain only
the chosen variant and update assertions in authorized final QA. Keep independent
reads parallel, modal-only dependencies lazy and interaction writes in handlers.
During implementation run lint and build only. No integration or final QA until directed.

## Phase 2 concept audit against pinned source

| Unit and commit | Source port and production integration | Remaining verification |
| --- | --- | --- |
| #163 · `952c5284` | Only the four shared queue selectors changed. No request review, photo or fulfilment logic changed. | One before/after pair using the same two cards and viewport. |
| 1 · `5fe5f929`, `a494783f` | R-IMG Hub header actions, photo/name cells and grid in `CatalogControls` and `ProductCatalog`. Reuse the ported Hub, filters, table and styles. Grid uses the complete filtered set. Menu and detail actions remember the card. Retry first load without discarding cached rows. | More than one table page, switch views, filter, reopen, zero balances, phone and cached failure. |
| 2 · `61c64beb` | R-IMG detail photo, thumbnail buttons, chips and publication section in `ProductGalleryViewer` and `ProductDetailsDialog`. Preserve the two role hosts, permissions, fallback primary, site pills and Admin status/delete menu. | Gallery navigation, modal focus, language, disabled and hidden states. |
| 3 · `f9de1c6d`, `a494783f` | The #66 addition uses `SalesSourceOrder` in the Hub switch group. Handle-only drag and arrow keys use the same insertion operation in each API adapter. | Drag between nonadjacent positions, focus, RTL, persistence and rejection. |
| 4 · `e76be280`, `96baac13` | R-IMG selection and preview, R-RS queue helpers, picker rows and empty state in `useLabelQueue.js`, `ProductQrLabels.jsx` and matching CSS. App adapters supply real QR, PDF, modal and toast implementations. Admin details host owns the single overlay. | Menu and inventory entry, count boundaries, decrement through zero, empty queue, successful download, failed export, print and reopen. |
| 5 · `dd9dd16a` | `qrLabelSheet.jsx` takes R-QR page slicing, scale, cell geometry and mirrored positions into both PDF documents. Use exact page dimensions, two-line titles, fixed print colors, bundled fonts, real QR and Q62 guides. | Decode both outputs, check 21/22 labels, English and Arabic, offline fonts and physical sizes. |
| 6 · `a367d02f`, `b06aa6bc` | `ProductIntakeDialog` and `ProductForm.module.css` take R-IMG fields, summary and footer, plus R-QR's toggle. Each app keeps its gallery and submission adapters. The QR sample is gone. Batches show real codes within the 120 px photo summary. | Toggle payload, disabled codes, all destinations, draft photos and validation. |
| 7 · `32153245` | R-IMG edit title, footer and form in `ProductEditDialog`. Keep Admin metadata, Store summary, immediate direct photo saves and separate branch proposal fingerprint. Ignore aborted proposal loads and offer retry. | Edit, cancel, save, reopen, proposal isolation, retry and prior inventory entry points. |
| 8 · `37df06af` | R-IMG Variant A grid and lightbox in `ProductGalleryGrid` and `ImageLightbox`. Retain existing tokenized card CSS, permanent deletion confirmation, active count, mobile moves and draft ordering. `ProductGalleryEditor` adds load recovery. | Drag, keyboard, phone, focus return, maximum files, promotion, last-photo refusal and failed saves. |
| 9 · `c491d38b` | R-IMG comparison and source states in `MarketingSceneSection`. `useSceneDraft` tracks the actual generation source. Removing it clears the draft preview. A published or pending scene keeps its retry or re-add path. | Source changes, removal while generating, full gallery, adding once, pending publication and re-add via test stand-ins. |

`af23ee86` binds injected JSX components inside the shared functions so the app lint configuration can check these files directly. The code at `96baac13` passed both apps' `npm run lint` and `npm run build` and direct ESLint on changed shared modules. Existing warnings remain for Admin Toast fast refresh, the two standalone MarketingScenePage effect cleanups and large Vite chunks. No backend changes. No E2E, screenshots, live model calls or paid generations in phase 2.

## Evidence and remaining work

- Phase 1 setup passed. Composer install, npm ci in all three apps and Store ZXing verification completed. npm reported 11, 13 and 12 vulnerabilities in customer, Admin and Store respectively, including one critical in each. Dependencies were left at locked versions.
- Each archived prototype installed and served its catalog entry and Hub module with HTTP 200 on loopback (R-IMG 41953, R-RS 36519, R-QR 37597). Each Vite process exited. Each historical install reported 12 vulnerabilities including one critical. This checks startup only. No browser comparisons or app tests ran. No E2E cache use, live model calls or paid generations.
- Final QA only on runner instruction. Exercise both `catalog-conformance` suites, Admin `product-card-actions` and `qr-labels-offline`, Store `products`, `online-sources` and `add-window-scenes`, both apps' `product-gallery`, `gallery-window-states` and `real-size-uploads`. Update assertions for label defaults, successful download dismissal, edit titles, the retired sample and arrow buttons with checks for absence, payload, keyboard/drag order and persistence. Record deliberate red evidence for each changed check. Use runtime maximum-size inputs.
- Run full Admin without live-model and Store's isolated `npm run test:e2e:ci` with no live cases. Use the shared slot wrapper with a 45-minute timeout from each app, fresh database paths under the dedicated products-hub cache, no retries and preserved replay cache. Run the digit guard and ZXing verification, plus PHPUnit if backend changes. Record attempts, cache and model counts.
- Adapt the [#160 capture workflow](160/README.md) for six proposed reference-left pairs. Prioritize Admin catalog with priority controls, branch details, Admin batch intake, branch new product, online direct edit/gallery on a 390×844 English dark phone and R-RS batch labels. Also capture the #163 before/after pair using the revisions in the decisions table. Default to Arabic light at 1440×900. Record the exact served commit, commands, ports, seeded roles and routes for owner review without publishing passwords.
- **Unverified** across all roles and states, Arabic and English, light and dark, desktop and phone, including actual PDF output, physical printing and real scene generation. No acceptance row closed. Later list every uncaptured cell and each deviation alongside the owner's verdict.
- **#179** retains long site-name wrapping, English casing and Arabic plural polish. **#243** protections are listed above. No new prototype handoff identified.

## Owner decisions, 2026-12-13

1. **Decided.** Use R-IMG stock for single printing. The prototype's `physical(card) || 2` uses the selected store's balance when filtered, otherwise the role total. Unknown and zero stock both start at 2. Start R-RS batch items at 2. Limit each to 1,000. Decrementing a batch entry to zero removes it.
2. **Decided.** Both successful PDF downloads close their window. A failed export stays open. Reopen for a different format.

No open design questions. The #157 runner reserved test updates, red-first demonstrations, captures and serve instructions for unit 10.

## Final QA (unit 10)

The child agent ran the suites and captures. It stopped on an out-of-credits error before writing this section, so the #157 runner wrote it from the run reports on disk: the Admin reports in `frontend/Admin-panel/.e2e/runs/hub-*`, the Store reports in `frontend/store-manager-dashboard/.e2e/runs/hub-*`, and the slot logs under `~/.cache/damascene-art/spec157/tmp/products-hub/`.

Each E2E command ran from its app through `~/.local/share/damascene-art/e2e-slot.sh timeout 45m`, with `--exclude-tag live-model`, `--retries 0` and a fresh `E2E_DATABASE_PATH`. Every report shows **0 model tokens and 0 model calls**, and no paid generation ran.

The backend is unchanged: `git diff --name-only 4c919766..HEAD -- backend/` is empty at `2c967c0c`, so PHPUnit was not needed.

### Test commits

| Commit | Assertions updated for the port |
| --- | --- |
| `d93e3431` | Store `online-sources`: numbered source priority, reordered with the keyboard and the pointer, and the saved order after reload |
| `ae6126a6` | Store `products` and both `catalog-conformance` suites, plus Admin `admin` and `qr-labels-offline`: no QR sample on new products, the `qr_enabled` payload, label copy defaults and the 1,000 cap, and the dialog closing after a successful download. The Q62 cut-line checks now print one copy, so they inspect a single sticker. |
| `3cff8b9d` | Gallery, `gallery-window-states` and `real-size-uploads`: the approved edit titles and fields («تعديل المنتج وصوره», «طلب تعديل») |
| `864aa517` | Admin `product-requests`: the direct warehouse add checks the «تفعيل QR» toggle instead of the retired sample image |
| `2c967c0c` | Admin `qr-labels-offline`: selects only QR-enabled rows. The ported catalog disables the QR select button on rows without QR. |

### Red-first evidence

Each changed assertion was run against the code before the port, with the new assertions in a scratch file `tests/zz-hub-red.e2e.ts` and the guarded code restored to its pre-port form. The failures:

| Run | Assertion | Failure shown |
| --- | --- | --- |
| Store `hub-red1` | Single label copies start at stock; the dialog closes after download | `{stock:1, increment:2, open:1}` instead of `{stock:3, increment:4, open:0}` |
| Store `hub-red1` | Batch labels start at 2 per product, the queue persists, the dialog closes | `{start:1, next:2, openCount:1, retained:2, total:0}` instead of `{start:2, next:3, openCount:0, retained:3, total:1}` |
| Store `hub-red1` | No QR sample and no separate batch QR section | `{sample:1, img:1, section:2}` instead of `{sample:0, img:0, section:0}` |
| Store `hub-red1`, `hub-red2` | The «تفعيل QR» toggle reaches the multipart request both ways | `["0","1"]` instead of `["1","0"]` |
| Store `hub-red1` | Priority numbers, keyboard and drag order, persistence | the badges read `0↑↓` (the old arrow buttons) instead of the numbered priority |
| Store `hub-red1` | Approved edit names and save action | `{menu:0, title:0, save:0}` instead of `{menu:1, title:1, save:1}` |
| Store `hub-red3` | Single labels use 2 copies without positive stock, and the cap is 1,000 | `[1,1,200,false]` instead of `[2,2,1000,true]` |
| Store `hub-red3` | Batch labels carry the real QR | `[0,0]` instead of `[1,1]` |
| Admin `hub-ared` | The direct warehouse add has no sample and sends the toggle | `{images:1, placeholders:1, enabled:"1"}` instead of `{images:0, placeholders:0, enabled:"0"}` |

Two scratch cases failed for harness reasons, not on an assertion: a dynamic-import error in `hub-red1` («red missing, zero, capping») and an undefined `route.fulfill` body in `hub-red2`. They do not count as red evidence. Their assertions were rerun in `hub-red3`, which shows real failures (rows 7 and 8 above). The scratch file was removed from `tests/` before committing.

The green runs on the same assertions passed:

| Run | Result |
| --- | --- |
| Admin `hub-agreen` | 3/0 |
| Admin `hub-ao` | 4/0 |
| Admin `hub-aa2` | 4/0 |
| Store `hub-sa3` | `add-window-scenes` 4, `gallery-window-states` 4, `online-sources` 2, `product-gallery` 4, `products` 5, `real-size-uploads` 4, all 0 failed |

### Failures fixed during QA

None of these needed a product-code change. Each failing test still expected the pre-port design, and each fix updates the test to the ported design.

| Run (commit) | Result | First failure | Fix |
| --- | --- | --- | --- |
| Admin affected `hub-aa1` (`d2f8fd60` plus test edits) | 29/1 | `catalog-conformance` English label windows: the Q62 cut-line check counted 52 dashed edges instead of 4, because the label dialog now starts at the product's stock, so the sheet held many stickers | `ae6126a6` prints one copy for that check (`hub-aa2` 4/0) |
| Store affected `hub-sa1`, `hub-sa2` | 1/1 each | `online-sources`: first the old priority text, then the old edit field label | `d93e3431`, `3cff8b9d` (`hub-sa3` green) |
| Admin full `hub-admin-full` (`3cff8b9d`) | 104/1 | `product-requests` direct warehouse add: no node for the retired «مثال رمز QR للملصق» sample image | `864aa517` |
| Admin full `hub-admin-final` (`864aa517`) | 104/1 | `qr-labels-offline`: the first row's «تحديد ملصق QR» button is disabled for a product without QR | `2c967c0c` |

### Final results at `2c967c0c`

| Check | Result |
| --- | --- |
| Admin full suite (`hub-admin3`) | **105/105 passed**, 0 failed, 1 live-model test excluded |
| Store isolated runner `npm run test:e2e:ci` (`hub-store-full`) | **137/137 passed in 38 isolated groups**, setups included, 0 failed |
| Digit guard `node --test frontend/tests/western-digits.test.mjs` | 5/5 passed |
| `npm run verify:zxing-patch` (store-manager-dashboard) | exit 0 |
| Lint and build (Admin, Store, shared) | passed at `d2f8fd60`. The test-only commits after it changed no app code. |

### Comparison pairs

The original six pairs show the reference on the left and app on the right, Arabic light at 1440×900. The QR follow-up below replaces 02 and adds 07. The originals were captured by [capture-admin.e2e.ts](products-hub/capture-admin.e2e.ts) at `2c967c0c` (`hub-capture1`, 3/0) and composed with [compose.py](products-hub/compose.py). Each file was checked only for rendering (2896×928, both sides nonblank). **The visual verdict is the owner's.**

| Pair | Reference | App state (Admin) |
| --- | --- | --- |
| [01 catalog priority](products-hub/comparison/01-catalog-priority.jpg) | R-IMG `e13c4f18`, role `stores` | Catalog with the drag handles and numbered priority in «ظهور منتجات المتاجر أونلاين» |
| [02 batch labels](products-hub/comparison/02-batch-labels.jpg) | R-RS `24c50983`, role `stores` | Batch label window after selecting two QR rows |
| [03 existing batch](products-hub/comparison/03-existing-batch.jpg) | R-IMG `e13c4f18` | `1e509335` · «إضافة دفعة» with `QR-DA-001` in the larger summary and no separate QR section |
| [04 new product](products-hub/comparison/04-new-product.jpg) | R-IMG `e13c4f18` | New product window with no QR sample; the «تفعيل QR» toggle kept |
| [05 gallery](products-hub/comparison/05-gallery.jpg) | R-IMG `e13c4f18` | `1e509335` · Copper Tray edit summary with one identifier and the gallery |
| [06 request row](products-hub/comparison/06-request-row.jpg) | Before: `44252af6`, from an archived tree whose queue stylesheet matches that commit | After: `952c5284` and later. Same two request cards (long store name, two-line title) in one row |
| [08 details header](products-hub/comparison/08-details-header.jpg) | R-IMG `e13c4f18` | `1e509335` · Mosaic Mirror with only `DA-001` in the header |
| [09 hidden card](products-hub/comparison/09-hidden-card-app-only.jpg) | App only, R-IMG has no hidden-card state | `1e509335` · Mosaic Mirror shows «مخفي» after «تعطيل البطاقة» and reload |

**Unverified.** Everything outside these six cells, including:
- branch and online roles in every hub window;
- English, dark mode and the 390 px phone layout;
- the single-product label window and the R-QR sheet as printed;
- decoding the PDF output, and physical printing;
- the edit-request flow, and the details and lightbox navigation;
- real scene generation;
- the «طلباتي» side of the #163 fix.

**Coverage gap closed for functional checks.** Admin «تعطيل/تفعيل البطاقة» and inventory details «طباعة ملصقات QR» now have red-first E2E coverage in `product-card-actions`. Both remain visually unverified. See the follow-up below.

### How to serve for the owner's comparison

The coordinator serves both sides on loopback. Don't use the fixed-port development gateway.

**References.** All three use `frontend/store-manager-dashboard` from their pinned commits, with no sign-in. Define the function, then run one reference per terminal:

```bash
serveHubReference() (
  set -e -o pipefail
  tmp="$HOME/.cache/damascene-art/spec157/tmp/products-hub"
  mkdir -p "$tmp"
  dir=$(mktemp -d "$tmp/ref-XXXXXX")
  git archive "$1" frontend/store-manager-dashboard | tar -x -C "$dir"
  cd "$dir/frontend/store-manager-dashboard"
  npm ci --ignore-scripts
  exec node node_modules/vite/bin/vite.js --configLoader runner --host 127.0.0.1 --port "$2" --strictPort
)
```

| Reference | Command | Open |
| --- | --- | --- |
| R-IMG | `serveHubReference e13c4f18 47170` | `http://127.0.0.1:47170/?prototype=product-management&section=products` (choose the role in «الدور الحالي»). New product with gallery: `/?prototype=product-multi-images` |
| R-RS | `serveHubReference 24c50983 47171` | `http://127.0.0.1:47171/?prototype=product-management&section=products`. Select two QR icons, then «مراجعة وطباعة». Request review is in the same hub. |
| R-QR | `serveHubReference fc183b12 47172` | `http://127.0.0.1:47172/?prototype=product-management&section=products`. Print or download from a label dialog to see the sheet. |

**Built hub.** Use `feat/157-products-hub-port` at the commit that adds this section (worktree `/home/asalloum1/worktrees/Damascene-Art/t3-7e5fbd2e-0028e9af446e918a`, with dependencies already installed). Choose another free port if 47174 is in use.

```bash
cd frontend/store-manager-dashboard
tmp="$HOME/.cache/damascene-art/spec157/tmp/products-hub"
mkdir -p "$tmp"
dir=$(mktemp -d "$tmp/owner-XXXXXX")
PORT=47174 E2E_DATABASE_PATH="$dir/owner.sqlite" \
  ~/.local/share/damascene-art/e2e-slot.sh timeout 45m node scripts/e2e-stack.js
```

Open `http://127.0.0.1:47174/staff/login` and use a separate browser profile per role. The seeded accounts are Admin (`admin@example.com`) and branch manager Store Manager One (`manager1@example.com`) from `backend/database/seeders/UserRoleSeeder.php`, and the online manager (`online.manager@example.com`) from `backend/database/seeders/E2EOnlineManagerSeeder.php`. Passwords are in those seeders; they are not reproduced here.

| Screen | Route and role |
| --- | --- |
| Catalog, details, source priority, labels | Admin `/admin/products?tab=catalog`. Branch or online `/store/products?tab=catalog`. |
| New product, «إضافة دفعة», edit and gallery | The catalog header «إضافة منتج», or the row menu and details actions, in each role |
| Admin inventory «طباعة ملصقات QR» | Admin warehouse inventory, then a product's details |
| Request review (#163 card fix) | Admin `/admin/products?tab=requests`. Branch or online «طلباتي» from the products hub. |

### Follow-up · Warehouse edits and Admin actions

The full results above apply to `2c967c0c`. These follow-up changes are on top of `e40187ed`. The app and tests with all three changes are at `652b5be3`. Use that revision for the warehouse and status checks with the same serve commands.

| Change | Red evidence | Fix and green evidence |
| --- | --- | --- |
| Warehouse card edit · `538732ec` | Admin `hub-held-editred` added a card with two units to the central warehouse, verified null store and category, opened «تعديل البطاقة» from inventory details, changed only price from 210 to 235 and saved. PUT returned 422 “A valid store is required.” instead of 200. The new `AdminOnlineVisibilityTest` case independently failed on the same 422. | Intake stores balances by location and creates a shared card without a category. Admin `BackofficeService::updateProduct` always tried to resolve a store through a category. It now skips resolution only for an unscoped, uncategorized card without assignment input. A metadata edit keeps status despite the zero legacy amount. Scoped and assigned cards keep store validation. The test rejects a mismatched category and a named category without a store, then verifies a valid assignment. `hub-held-editgreen` passed both warehouse and store-assignment flows plus setup. |
| Admin disable and enable · `ffc04f8a` | In `hub-held-actionsred` the real status write returned `hidden` but the reloaded two-unit card still showed «نشط». In `hub-held-restorered` a deliberately broken enable operation returned `hidden` instead of `active`. | Admin opts into a hidden state in the shared catalog. Table, grid and status filter use the same rule, with hidden taking precedence over positive stock. The row test verifies both responses, «مخفي» and «نشط» after the respective reloads, and unchanged two-unit stock. |
| Admin inventory QR · `652b5be3` | Disabling the dialog transition in `hub-held-actionsred` left no single-label dialog. Substituting another product in `hub-held-restorered` failed the named QR image check. | Restored the original component. The test opens inventory details for Mosaic Mirror and checks the single-label dialog, its product-specific QR image and `QR-DA-001`. |

- Full backend `php artisan test` passed **744 tests, 9,640 assertions, 0 failures**. `composer lint` and the backend pre-commit Pint check passed.
- Affected Admin `hub-held-admin` passed **13 business cases and 1 setup, 0 failures** across `admin`, `catalog-conformance` and `product-card-actions`. Store `hub-held-store` passed **6 catalog-conformance cases and 1 setup, 0 failures**. The warehouse fix affects only the Admin update and status paths. Online Manager calls `updateCard` separately. The shared badge adjustment belongs to the Admin action follow-up and defaults off for both manager roles. The full E2E suites were not repeated.
- All six follow-up reports used the shared slot, a 45-minute timeout, a fresh products-hub SQLite path and `--strict-cache --exclude-tag live-model --retries 0`. There were 0 retries, agent steps, cache replays, model calls, model tokens or paid generations.
- Admin and Store lint and build passed, as did direct ESLint on `ProductCatalog.jsx`. The same three lint warnings and Vite chunk warnings remain. No new captures or visual review. The hidden grid badge and filter have no dedicated interaction check.

### Owner comparison follow-up · QR labels and product identifiers

The owner accepted 04 (new product) and 06 (#163 row). The decision on 02 was acceptance with the corrections below. Pairs 01, 03 and 05 remain pending. Only [02 · batch labels](products-hub/comparison/02-batch-labels.jpg) was replaced. [07 · catalog identifiers](products-hub/comparison/07-dedup-catalog.jpg) is new. The other files retain their original revision. The owner judges visual fidelity.

**Label controls · `43350504`.** The R-RS `24c50983` `stores` window was opened at 1440×900 in Arabic light. Its badge has a 6 px radius, no border, 11 px monospace type, gold text and a 15% gold fill. The shared dialogs take the `inlineQrMeta`, `inlineQrTitleRow`, `qrCodeBadge` and `qrSvg` rules from `QrPosLabelsPrototype.module.css`, using the project theme and type scale. R-IMG uses the same badge in its single window. Both use Lucide Download.

R-RS uses a 48 px outer frame with a 1 px border. Its sample has a one-module margin. The first adaptation at `43350504` enlarged the frame to 60 px to accommodate the real four-module quiet zone. The clarification below supersedes that sizing. The label PDF and its physical dimensions are unchanged.

**One visible identifier · `63a05d9e`.** The owner removed duplicate pairs where the prototypes showed both. Search still indexes the product code and the real QR string.

| Spot | Visible choice | Source |
| --- | --- | --- |
| Catalog table row | `DA-001` only | **owner override of R-IMG** line 681. R-RS line 543 also showed both codes. |
| Catalog grid | No code next to the name. Keep the QR selection control. | R-IMG grid at line 957 |
| Product details header, including the shared inventory dialog | `DA-001` only under the photo | **owner override of R-IMG** line 1287. R-RS line 1100 also showed both codes. |
| New product | No code before creation. Keep the toggle. | #161 owner exception, accepted pair 04 |
| Existing batch and the shared selected-product summary in edit | `QR-DA-001` beside the actual symbol. Fall back to `DA-001` beside the price when QR is disabled. | R-IMG `ProductIntakeDialogPrototype.jsx` lines 115 and 250, #161 summary override and owner's QR-context rule |
| Single label dialog | `QR-DA-001` | R-IMG line 1126, R-RS line 983 |
| Batch label rows | `QR-DA-001` | R-RS line 1054 |
| A4 and thermal sheet, print and downloaded PDF | `QR-DA-001` only | R-QR `fc183b12` `qrLabelPrototypeUtils.jsx` lines 342 and 390. Both apps use `qrLabelSheet.jsx` for the printed string. |

#### Red-first evidence and targeted checks at `63a05d9e`

| Check | Observed failure | Passing evidence |
| --- | --- | --- |
| Admin chip, frame and download | `hub-held-qrred` failed the dark chip lookup against the old `bdi`. In light mode the old chip had a 1 px outline and navy text, the 48 px preview lacked a frame and the Download icon was absent. | `hub-held-qrgreen` passed both chip cases. The batch check measures computed badge colors and border, monospace font, frame geometry and the Lucide icon. |
| Admin identifiers | The third failure in `hub-held-qrred` returned both codes in all three locations for Mosaic Mirror. | `hub-held-qradmin` searched for `QR-DA-001` and found only `DA-001` on the row and in details, then only `QR-DA-001` in the selected batch. |
| Store QR decode | In `hub-held-decRed`, substituting another payload and restoring the old size gave `QR-DA-002` and 7 px of clearance at the top and leading edge. | After removing the mutation, `hub-held-decGreen` decoded `QR-DA-001` at displayed size with 8 px of clearance on both measured edges. |

- Admin `hub-held-qradmin` passed **16 cases + 1 setup, 0 failures** across `admin`, `catalog-conformance`, `product-card-actions` and `qr-labels-offline`.
- Store `hub-held-qrcatalog` passed **7 cases + 1 setup** and `hub-held-qrproducts` passed **4 cases + 1 setup**, **0 failures**. Total across the affected files was **27 cases + 3 setups**. No full-suite repeat or backend changes in this round.
- Admin and Store lint and build passed. Direct ESLint on changed shared components passed. The existing Admin Toast Fast Refresh warning, both MarketingScenePage ref-cleanup warnings and Vite chunk warnings remain.
- The prototype measurement (`hub-held-qrref`) and capture (`hub-held-labelcaptures`) each passed 1 check plus setup. All nine reports used the shared slot, a 45-minute timeout, separate fresh products-hub databases and `--strict-cache --exclude-tag live-model --retries 0`. There were 0 retries, agent steps, cache replays, model calls, model tokens or paid generations. Live-model judgment was untested.
- To reproduce just 02 and 07, serve R-RS on 48262 and R-IMG on 48261 using the prototype commands above. Run a temporary Admin test copy of [capture-admin.e2e.ts](products-hub/capture-admin.e2e.ts) with `HUB_LABELS_ONLY=1` through the same slot and flags, then run `python3 -I docs/qa/spec-157-design-conformance/products-hub/compose.py --labels-only <run-output-dir>` from the repo root. Both pairs rendered at 2896×928 with nonblank 1440×900 Arabic light panels. Only rendering was checked. The updated pairs await the owner’s comparison. All other states remain visually unverified in this round, including phone, English, dark, single labels, physical printing and the QR-disabled summary.

#### Owner clarification · chip text and unchanged preview sizes

The owner identified the code text as the problem. The original app at `103ca601` already requested 48 px for batch and 86 px for single, exactly as R-RS `24c50983` lines 1050 and 979 and R-IMG `e13c4f18` lines 1193 and 1122. `0a268f1f` removes the intermediate 60 px enlargement. The single size never changed. Both windows retain the ported borderless gold monospace chip and the prototype frame. Both old PDF buttons used Lucide `FileDown`. The prototype uses `Download` in both places (R-RS lines 970 and 1039, R-IMG lines 1113 and 1182), so the arrow stays. No identifier or PDF output changes in this correction.

- Against the intermediate version, `hub-held-frameAdminRed` measured 60×60 instead of 48×48 and `hub-held-frameStoreRed` measured 8 instead of 6 px at the first dark pixel on both axes.
- `hub-held-frameCatalog` exposed a ZXing checksum failure after restoring the 48 px frame. Its 1 px border leaves 46 px for the QR image. A temporary diagnostic (`hub-held-frameProbe`) isolated the failure to smoothing the 46 px raster. `hub-held-frameScalingRed` reproduced the checksum failure with canvas smoothing tied to the preview's computed CSS. Only the batch raster now uses `image-rendering: pixelated`. The deployed encoders keep #160 V8's four-module quiet zone. The Store check decoded `QR-DA-001` on a 46 px canvas with 6 px of clearance at the top and leading edge (4 of 29 modules, rounded). Physical scanning and printing were not tested.
- Targeted E2E passed **27 cases + 3 setups, 0 failures**. Admin `hub-held-frameAdminGreen` covered the four files above (16 + 1). Store `hub-held-frameCatalogGreen` (7 + 1) and `hub-held-frameProductsGreen` (4 + 1) ran separately. Both apps passed lint and build with the same existing warnings.
- `hub-held-frameCapture` passed the capture and setup. Updated only [02 · batch labels](products-hub/comparison/02-batch-labels.jpg) against R-RS. The 2896×928 pair rendered with both halves nonblank. No visual review was performed. Pair 07 and the other captures remain unchanged. The owner’s updated verdict is pending. All runs used the same slot and isolation rules. There were 0 retries, agent steps, cache replays, model calls, model tokens or paid generations.

| CI fix | Red evidence on the local merge of `48621a16` and `a87bcdf0` | Verified after correction |
| --- | --- | --- |
| [#284](https://github.com/ASalloum1/Damascene-Art/pull/284) · `c91fb8fd`, `93ab0347` | Mosaic Mirror was on page 2, tenth in a shop with nine items per page. Search exposed an em dash where the shipping copy required an Arabic comma. Restoring the paired header temporarily failed both the exact `DA-001` check and the exclusion of `QR-DA-`. | Customer 151 cases + 1 setup, Store 107 cases + 32 setups across 39 groups. After interruptions, only the 14 outstanding customer cases and Store groups 32–39 resumed on fresh stacks. Reports reconciled by test ID. One customer replay, zero live calls or retries. Both apps passed lint and build. The digit guard and ZXing verification passed. No compared staff UI changed. |
