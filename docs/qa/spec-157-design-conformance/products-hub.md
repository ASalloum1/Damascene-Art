# Staff products hub · #157 port plan

Phase 1, 2026-12-13. Source inventory at `4c919766` on `feat/157-products-hub-port`.
The comparison baseline for integration is `origin/sandbox` (`a87bcdf0` when inspected).
No integration, application changes or visual sign-off in this phase.

## Scope and approvals

The [register](README.md) assigns B160-01 through B160-13 and B161-01 through
B161-10 to these staff flows. B160-14 belongs to the separate customer gallery
work. Preserve the completed POS, coupon, pairing and scanner paths from
[the previous batch](160.md), including Q63–Q66. No changes to category
management, the daily log, treasury, expenses, inventory or transfer screens,
standalone scene pages or product naming policy. #163 is on hold pending the
owner's decision. No work on its screens or behavior.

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
| Product identity independent of QR | #130 §2, ADR 0015 product QR | Name, details and selected batch show DA code. Only enabled cards show their actual QR-DA value. Search name, details, numeric ID and both codes. |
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
| Copy counts and repeated export | #108 `cfe2ca50`, `89a23356`, #160 tests | Retain the production 1,000-copy capacity above the prototype stepper's 200. See questions 1–2 for conflicting defaults and dismissal. |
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

These are source findings. No fixes or comparison verdicts yet.

| Reference | Gap to check and close |
| --- | --- |
| R-IMG catalog and details | The shared catalog identifies #86 as its base. The grid maps only `pageRows` without grid paging and lacks the selected-card outline. R-IMG maps all filtered cards. Restore the selected state after a real interaction, keep gold QR selection separate and preserve filters on return. Store «نقل بضاعة» currently switches tab without the product ID. Coordinate that handoff with #162. |
| R-IMG single and R-RS batch | Separate app implementations reset counts on open. The live batch stepper cannot decrement the last copy to remove a row. Port R-RS removal through zero, retained queue and empty state with disabled print/download. Check actual row order, preview, total, format and dismissal in each role. |
| R-QR sheet | The apps use React PDF instead of the prototype canvas. Move the reference layout calculations into the real render path. Check 21/22 labels, mirrored columns, two-line name, category, brand, navy price pill, quiet zone, cut guides and thermal 50×30 mm. Keep actual QR, embedded fonts and vector output. |
| R-IMG intake and R-QR toggle | Admin currently pairs name with price ahead of details. Both apps show a sample on new products and a separate batch QR block. Restore gallery → scene → name → specifications → price → quantity and location → new-card toggle. Batch uses the reference summary (120 px image on desktop) and field pair with the owner exceptions above. |
| R-IMG edit | Replace the generic edit label and mixed intake layout with «طلب تعديل» or «تعديل المنتج وصوره» across menu, details, title and related guidance. Preserve the Store selected-product information and Admin metadata. Keep draft and direct saves separate. |
| R-IMG gallery A and scene | Reuse the pinned card, upload-last grid, source picker, full previews and lightbox. Verify 1–5 active JPEG/PNG/WebP images up to 5 MB each, keyboard and drag ordering, phone move controls, primary independent of order, promotion on delete, last-photo guard, source removal, scene inserted once, save and reopen. Keep the picker in the form, without prototype sandbox tools. |

## Atomic implementation order after go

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
the chosen variant and add focused assertions with the change. Keep independent
reads parallel, modal-only dependencies lazy and interaction writes in handlers.
During implementation run lint and build only. No integration or final QA until directed.

## Evidence and remaining work

- Phase 1 setup passed. Composer install, npm ci in all three apps and Store ZXing verification completed. npm reported 11, 13 and 12 vulnerabilities in customer, Admin and Store respectively, including one critical in each. Dependencies were left at locked versions.
- Each archived prototype installed and served its catalog entry and Hub module with HTTP 200 on loopback (R-IMG 41953, R-RS 36519, R-QR 37597). Each Vite process exited. Each historical install reported 12 vulnerabilities including one critical. This checks startup only. No browser comparisons or app tests ran. No E2E cache use, live model calls or paid generations.
- Final QA only on runner instruction. Exercise both `catalog-conformance` suites, Admin `product-card-actions` and `qr-labels-offline`, Store `products`, `online-sources` and `add-window-scenes`, both apps' `product-gallery`, `gallery-window-states` and `real-size-uploads`. Replace assertions for the retired sample and arrow buttons with checks for absence, payload, keyboard/drag order and persistence. Record deliberate red evidence for each changed check. Use runtime maximum-size inputs.
- Run full Admin without live-model and Store's isolated `npm run test:e2e:ci` with no live cases. Use the shared slot wrapper with a 45-minute timeout from each app, fresh database paths under the dedicated products-hub cache, no retries and preserved replay cache. Run the digit guard and ZXing verification, plus PHPUnit if backend changes. Record attempts, cache and model counts.
- Adapt the [#160 capture workflow](160/README.md) for six proposed reference-left pairs. Prioritize Admin catalog with priority controls, branch details, Admin batch intake, branch new product, online direct edit/gallery on a 390×844 English dark phone and R-RS batch labels. Default to Arabic light at 1440×900. Record the exact served commit, commands, ports, seeded roles and routes for owner review without publishing passwords.
- **Unverified** across all roles and states, Arabic and English, light and dark, desktop and phone, including actual PDF output, physical printing and real scene generation. No acceptance row closed. Later list every uncaptured cell and each deviation alongside the owner's verdict.
- **#179** retains long site-name wrapping, English casing and Arabic plural polish. **#243** protections are listed above. No new prototype handoff identified.

## Open owner questions

1. Should label dialogs start at the current one copy per product or use the prototype defaults (single uses stock, falling back to 2, batch starts at 2)? See R-IMG Hub line 394 and R-RS Hub line 329 against [Admin](../../../frontend/Admin-panel/tests/catalog-conformance.e2e.ts#L66-L69) and [Store](../../../frontend/store-manager-dashboard/tests/products.e2e.ts#L265-L270). The current 1,000-copy capacity can remain in either case.
2. Should a successful PDF download keep the window open for repeated exports as the current tests require, or close it as both approved dialogs do? The [Store test](../../../frontend/store-manager-dashboard/tests/products.e2e.ts#L341-L372) switches sizes and prints again from the same window.
