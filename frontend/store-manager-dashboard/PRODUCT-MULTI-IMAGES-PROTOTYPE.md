# Approved product images prototype A

Approved by the project owner on 2026-11-27 in [نموذج تفاعلي لإضافة عدة صور للمنتج وتحديد الصورة الأساسية](https://github.com/ASalloum1/Damascene-Art/issues/98), under [خريطة الدخول وصلاحيات اللوحات والتواصل وتدقيق التطبيق](https://github.com/ASalloum1/Damascene-Art/issues/57).

This is a throwaway, in-memory UI reference on `prototype/product-multi-images`, based on the approved restock/review prototype at `24c50983`. It is not a production implementation or a backend integration. Only design A remains; B, C and the variant switcher were removed at the owner's request.

## Approved behavior

- One card grid manages uploaded and marketing-scene images in add, edit, review and product details. The upload card is always the final grid item, including on mobile.
- Support 1 to 5 active images, JPEG/PNG/WebP up to 5 MB each, one primary image, ordering, deletion and a shared lightbox. Deleting the primary promotes another active image; the final image cannot be deleted.
- Generate a scene preview, then explicitly click `إضافة إلى المعرض` to add it once to the gallery. This preserves the primary image; the ordinary gallery control can make the scene primary. Both source and generated previews show the complete image with `object-fit: contain`.
- Review proposed photos in one gallery: `مضافة` identifies additions, `مطلوب حذفها` identifies requested removals, unchanged images are untagged, and `إبقاء الصورة` restores a requested removal. Pending removals do not count toward the five active images or become primary.
- Approval saves a clean gallery, excludes removed photos and clears temporary tags immediately and after reopening. Existing-product linking preserves the catalog gallery, with its separate optional scene attachment control retained.
- Preserve Arabic/English, RTL/LTR, light/dark themes, mobile 390×844 and Western digits 0–9.

The explicit gallery button and manual primary selection supersede automatic scene promotion described in the earlier image-management decision. The single proposed gallery with change tags supersedes a separate current/proposed comparison and separate marketing-scene review choices. The production data/API, publication and visual-search requirements in [دعم عدة صور للمنتج وتحديد الصورة الأساسية عند إضافة المنتج وتعديله](https://github.com/ASalloum1/Damascene-Art/issues/97) remain future implementation work.

## Run from the repository root

```sh
npm --prefix frontend/store-manager-dashboard ci
npm --prefix frontend/store-manager-dashboard run prototype:multi-images
```

Open `http://127.0.0.1:18562/?prototype=product-multi-images`. If the port is occupied, append `-- --port 18563`; the reviewed preview uses port 18563. The old `variant` query parameter no longer switches layouts. The route is gated to Vite development mode.

## Verification

```sh
cd frontend/store-manager-dashboard
npm run lint
npm run build
npm run test:prototype:multi-images -- --retries 0 --workers 1
npm run test:prototype:products -- --retries 0 --workers 1
```

Latest verified results: full ESLint passed; production build passed with the existing large-chunk warning; 4 image-prototype E2E checks and 10 dependent product-management E2E checks passed, with 0 failed/skipped tests and 0 AI model tokens. Desktop/mobile and theme/language screenshots were inspected. The latest run outputs are `.e2e/upload-last-A/` and `.e2e/upload-last-products/`; generated reports and `.vite-multi-images/` remain uncommitted, and replay caches are preserved.

No real backend persistence or live scene-generation service was exercised. Graphify was unavailable in this older worktree because its project tool environment and launcher are absent; changes were verified in source and through the browser checks.

## Main source files

- `src/pages/ProductMultiImagesPrototype.jsx` and `.module.css`: selected A grid and upload card.
- `src/pages/productMultiImagesPrototypeData.js`: image normalization and transitions.
- `src/pages/MarketingSceneDraftPrototype.jsx` and `.module.css`: scene preview and explicit gallery action.
- `src/pages/ProductsManagementIntegrationPrototype.jsx`, `ProductIntakeDialogPrototype.jsx`, `ProductRequestCardsPrototype.jsx` and `ProductRequestReviewPrototype.jsx`: integration and review state.
- `tests/product-multi-images-prototype.e2e.ts` and `tests/product-management-integration-prototype.e2e.ts`: retained behavioral coverage.
