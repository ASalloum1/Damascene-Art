# Customer storefront audit ledger

**Audit owner:** `customer-storefront`. **Inventory entries:** 167. **Rule review:** 0/167 entries reviewed; all rows are `unreviewed`.

Owns all tracked customer Vite source/styles and its app-scoped dependencies/config. It consumes shared preference/login modules and hosts staff login in the integrated test stack; those shared implementation files remain owned by `shared-runtime`.

The inventory covers tracked React/JavaScript/TypeScript source, app styles, direct dependency manifests/locks, and relevant runtime/test config. Generated output, installed dependencies, E2E artifacts/caches, and binary fixtures are excluded. The central rubric and baseline are in [README.md](README.md).

## Assigned source, dependency, and config items

| Path | Kind | Consumer(s) | Review status |
| --- | --- | --- | --- |
| `frontend/customer-guest/.env.example` | environment template | customer storefront package | unreviewed |
| `frontend/customer-guest/e2e.config.ts` | E2E verification config | customer storefront package | unreviewed |
| `frontend/customer-guest/eslint.config.js` | lint config | customer storefront package | unreviewed |
| `frontend/customer-guest/index.html` | Vite HTML entry | customer storefront package | unreviewed |
| `frontend/customer-guest/package-lock.json` | locked dependency graph | customer storefront package | unreviewed |
| `frontend/customer-guest/package.json` | direct dependency manifest | customer storefront package | unreviewed |
| `frontend/customer-guest/scripts/e2e-stack.js` | E2E stack launcher | customer storefront package | unreviewed |
| `frontend/customer-guest/src/App.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/App.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/api/catalogApi.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/api/chatbotApi.index.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/api/chatbotApi.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/api/chatbotApi.mock.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/api/customerAuth.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/api/customerSession.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/api/mockData.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/api/sceneEditor.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/api/visualSearchApi.index.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/api/visualSearchApi.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/api/visualSearchApi.mock.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Badge.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Badge.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Breadcrumb.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Breadcrumb.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Button.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Button.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/CategoryCard.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/CategoryCard.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/ChatbotFab.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/ChatbotFab.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/ConfirmModal.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/ConfirmModal.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/EmptyState.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/EmptyState.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/FAQItem.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/FAQItem.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Footer.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Footer.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/InputField.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/InputField.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Modal.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Modal.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Navbar.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Navbar.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/OrderSummary.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/OrderSummary.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Ornament.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Ornament.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/PageHero.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/PageHero.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/PolicySection.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/PolicySection.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/ProductCard.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/ProductCard.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/QuantitySelector.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/QuantitySelector.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/SectionHeader.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/SectionHeader.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Skeleton.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Skeleton.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/StarRating.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/StarRating.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/TestimonialCard.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/TestimonialCard.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Toast.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/Toast.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/TrackingStep.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/TrackingStep.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/VisualSearchButton.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/VisualSearchButton.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/chatbot/ChatbotComposer.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/chatbot/ChatbotComposer.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/chatbot/ChatbotDrawer.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/chatbot/ChatbotDrawer.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/chatbot/ChatbotEmptyState.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/chatbot/ChatbotEmptyState.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/chatbot/ChatbotErrorBanner.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/chatbot/ChatbotErrorBanner.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/chatbot/ChatbotHeader.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/chatbot/ChatbotHeader.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/chatbot/ChatbotMessageBubble.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/chatbot/ChatbotMessageBubble.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/chatbot/ChatbotMessageList.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/chatbot/ChatbotMessageList.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/chatbot/ChatbotTypingIndicator.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/chatbot/ChatbotTypingIndicator.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/toastContext.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/visualSearch/ImageDropZone.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/visualSearch/ImageDropZone.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/visualSearch/QueryImagePreview.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/visualSearch/QueryImagePreview.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/visualSearch/ResultCard.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/visualSearch/ResultCard.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/visualSearch/ResultsGrid.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/visualSearch/ResultsGrid.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/visualSearch/ResultsPagination.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/components/visualSearch/ResultsPagination.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/config/api.config.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/context/ApiProvider.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/context/apiContext.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/context/customerPrivateVisibilityContext.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/data/index.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/hooks/useChatbot.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/hooks/useVisualSearch.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/main.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/AboutPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/AboutPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/AccountPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/AccountPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/AddressesPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/AddressesPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/CartPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/CartPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/CategoryPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/CategoryPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/CheckoutPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/CheckoutPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/ConfirmationPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/ConfirmationPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/ContactPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/ContactPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/CustomOrderPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/CustomOrderPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/FAQPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/FAQPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/HomePage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/HomePage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/LoginPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/LoginPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/MyOrdersPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/MyOrdersPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/MyReviewsPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/MyReviewsPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/NotFoundPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/NotFoundPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/PrivacyPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/PrivacyPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/ProductPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/ProductPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/RegisterPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/RegisterPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/ReturnPolicyPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/ReturnPolicyPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/SceneEditor/SceneEditor.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/SceneEditor/SceneEditorPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/SceneEditor/components/GenerateButton.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/SceneEditor/components/HistoryStrip.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/SceneEditor/components/PromptInput.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/SceneEditor/components/ResultPanel.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/SceneEditor/components/SourceImagePicker.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/SearchPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/SearchPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/ShopPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/ShopPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/TrackingPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/TrackingPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/VisualSearchPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/VisualSearchPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/WishlistPage.jsx` | React component/module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/pages/WishlistPage.module.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/styles/global.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/styles/tokens.css` | stylesheet | customer storefront package | unreviewed |
| `frontend/customer-guest/src/utils/customerApi.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/utils/imageUrl.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/utils/rtl.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/src/utils/throttle.js` | JavaScript/TypeScript module | customer storefront package | unreviewed |
| `frontend/customer-guest/vite.config.js` | Vite runtime/build config | customer storefront package | unreviewed |

## Verification assets owned by this boundary

| Path | Consumer / suite | #138 status |
| --- | --- | --- |
| `frontend/customer-guest/tests/account.e2e.ts` | customer storefront regression/E2E suite | Not run in #138 |
| `frontend/customer-guest/tests/cart.e2e.ts` | customer storefront regression/E2E suite | Not run in #138 |
| `frontend/customer-guest/tests/catalog.e2e.ts` | customer storefront regression/E2E suite | Not run in #138 |
| `frontend/customer-guest/tests/checkout.e2e.ts` | customer storefront regression/E2E suite | Not run in #138 |
| `frontend/customer-guest/tests/custom-order.e2e.ts` | customer storefront regression/E2E suite | Not run in #138 |
| `frontend/customer-guest/tests/customer-http.test.mjs` | customer storefront regression/E2E suite | Not run in #138 |
| `frontend/customer-guest/tests/customer-session-lifecycle.e2e.ts` | customer storefront regression/E2E suite | Not run in #138 |
| `frontend/customer-guest/tests/customer-session.e2e.ts` | customer storefront regression/E2E suite | Not run in #138 |
| `frontend/customer-guest/tests/orders.e2e.ts` | customer storefront regression/E2E suite | Not run in #138 |
| `frontend/customer-guest/tests/scene-handoff.e2e.ts` | customer storefront regression/E2E suite | Not run in #138 |
| `frontend/customer-guest/tests/shop.e2e.ts` | customer storefront regression/E2E suite | Not run in #138 |
| `frontend/customer-guest/tests/staff-fixture.test.mjs` | customer storefront regression/E2E suite | Not run in #138 |
| `frontend/customer-guest/tests/support/price-change-fixture.ts` | customer storefront regression/E2E suite | Not run in #138 |
| `frontend/customer-guest/tests/support/staff-jar.mjs` | customer storefront regression/E2E suite | Not run in #138 |
| `frontend/customer-guest/tests/vite-proxy.test.mjs` | customer storefront regression/E2E suite | Not run in #138 |

Test assets are listed to preserve the route/test ownership map; they are not counted as source inventory or reported as run.

### Findings

No findings are recorded by #138 because the source-rule audit has not started. Do not treat this as a clean audit.

| Finding status | File:line | Vercel rule | Evidence | Impact | Priority | Disposition | Fix reference | Verification | Blockers |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| — | — | — | — | — | — | — | — | — | — |
