# Damascene Art: handoff

Snapshot of 2026-11-05, after PR #32. Written so another Claude account, Codex, or any coding agent can pick up the work without the original chat.

Read this file first, then `CLAUDE.md` and `docs/status/PROJECT-STATUS.md` in the repo. No secrets are in this file.

**First thing to do:** check open PRs on GitHub and the latest `sandbox` to see what changed after this snapshot. The customer buying flow (items 3 to 7 in section 6) is complete. The next tasks are numbered in section 6 ("Next tasks, in order"), with ready prompts in section 9; the redesign is now unblocked.

---

## 1. The project in one paragraph

Damascene Art is an Arabic-first e-commerce platform for Damascene handicrafts. One monorepo, `ASalloum1/Damascene-Art` (private), holds a Laravel 13 API (`backend/`), three React + Vite frontends (`frontend/customer-guest`, `frontend/Admin-panel`, `frontend/store-manager-dashboard`), and three Python FastAPI AI services (`ai-services/damascene-chatbot`, `visual-search`, `scene-generation`). The project was paused for about six months and is now maintained by one person (Ahmad Salloum, GitHub `ASalloum1`). Nothing is deployed anywhere yet.

## 2. Repositories

| Repo | Role |
| --- | --- |
| `ASalloum1/Damascene-Art` | **The only active repo.** Monorepo with full history of both old repos. |
| `ASalloum1/Damascene-Art-old` | Old frontend + AI repo (renamed). Read-only history. Do not push to it. |
| `ASalloum1/Damascene-junior-backend` | Fork of teammate's old backend repo. Read-only history. Do not push to it. |
| `ASalloum1/agent-skills` (public) | Personal agent skills + cloud `CLAUDE.md`, loaded into every Claude cloud session by the setup script (section 8). |

Tag `archive/frontend-panels-backend-api` points at an earlier, never-merged attempt (by Yazan) that wires the admin and store-manager panels to the backend. Items 8 and 9 already ported its foundation; keep using it as a reference for the remaining panel pages.

## 3. Branching and merge rules

- `main`: production only. `sandbox`: integration branch and **default branch**.
- Both are protected by the ruleset `protect-main-sandbox`: no direct pushes, no force pushes, no deletion, PR required (0 approvals), and 8 required CI checks:
  - `Frontend (customer-guest)`
  - `Frontend (Admin-panel)`
  - `Frontend (store-manager-dashboard)`
  - `Backend (Laravel tests)`
  - `AI services (Python syntax)`
  - `E2E (customer-guest)` (job since #8)
  - `E2E (Admin-panel)` (job since #19)
  - `E2E (store-manager-dashboard)` (job since #30)
- The owner made the three e2e jobs required after #32; each had passed on every PR since it was added. Risks that come with that:
  - A flaky e2e run blocks merging until someone re-runs the failed job.
  - An outage of the npm registry or of the Chromium download blocks every merge. The owner can disable the rule in the ruleset for the time being, then turn it back on.
  - The ruleset matches checks by job name. Renaming a CI job in `.github/workflows/ci.yml` leaves the old name required and never reported, so every PR waits forever. Mirror any job rename in the ruleset in the same step.
- Every task: new branch from the latest `sandbox`, one PR to `sandbox`. The owner reviews and merges.
- **Task agents must not follow a PR** after opening it: no PR subscriptions, no check-ins, no scheduled tasks. Put this sentence in every task prompt; one session did it anyway when not told.
- If a PR fails CI on errors unrelated to its change, its branch is behind `sandbox`: press **Update branch** on the PR, CI reruns.
- Release: PR from `sandbox` to `main` (none done yet).

## 4. What is done (all merged into `sandbox`)

| PR | What |
| --- | --- |
| (bundle push) | Monorepo built from both old repos with full history; CI workflow; `CLAUDE.md`; `decisions/0001-monorepo.md`; backend requires PHP 8.4 |
| #1 | `CLAUDE.md`: separate laptop vs cloud instructions |
| #2 | `frontend/dev-gateway.mjs` no longer crashes on abrupt client disconnects |
| #3 | All 23 ESLint errors fixed in customer-guest and store-manager-dashboard |
| #4 | `docs/status/PROJECT-STATUS.md`: full inventory and a prioritized "Next 10 pieces of work" |
| #5 | `frontend/dev-all.mjs` no longer leaves orphan Vite processes |
| #6 | Security: DB inspector routes require an admin login |
| #7 | Security: DB inspector exists only when `APP_ENV=local`, hides password/token columns, blocks raw inserts into `users` and `admins` |
| #8 | TesterArmy e2e for customer-guest: model-free test, seeded stack started by the e2e config (`npm run test:e2e`), separate CI job; `decisions/0002-e2e-testing.md` |
| #9 | AI services smoke test results written into `PROJECT-STATUS.md` (see section 7) |
| #10 | Item 9, store-manager foundation: real auth via `GET /api/store-manager/profile` (no mock fallback), `storeApi.js`, `StoreManagerContext.jsx`; Dashboard, Products, Orders read live data |
| #11 | Item 8, admin panel foundation: admin login screen and role guard, `adminApi.js`, `AdminContext.jsx`; Dashboard and Products (full CRUD + hide) on live data; admin e2e suite (`frontend/Admin-panel`, `npm run test:e2e`, 3 tests); `decisions/frontend-skill.md` records `impeccable` |
| #12 | Item 3, cart: fixed the crash (`Button` now renders `forwardRef` icons), navbar badge from `GET /api/customers/cart-summary`, cart e2e test; e2e runs with `workers: 1` |
| #13 | Backend: store-manager weekly sales chart was flat because orders with null `placed_at` were dropped; now falls back to `created_at`; seeder sets `placed_at`; 110 tests pass |
| #14 | Item 4, order history: My orders reads `data.orders`, order details view on `GET /api/customers/orders/{cart}`, Tracking on `orders/{cart}/tracking` (falls back to the latest order when opened without an id, now requires login), Account orders count fixed; orders e2e test (3 customer-guest e2e tests total) |
| #15 | `HANDOFF.md` added at the repo root (this file), then updated after #14 merged |
| #16 | `docs/status/PROJECT-STATUS.md` refreshed after #6 to #14 (not a full re-inventory): findings 1, 2 and 6 marked fixed, panel status, screen, route and requirement rows, items 1, 2, 3, 4, 8 and 9 marked done, custom order bugs noted, e2e setup described |
| #17 | Follow-up docs to #16: `PROJECT-STATUS.md` notes that #2 fixed the dev gateway crash; rows #15 to #17 added here |
| #18 | Item 5, account page: profile form on `GET/PUT profile`, password form on `PUT profile/password`, recent orders from `orders/latest`, My reviews (read-only) and the reviews count from `carts/rate-feedbacks` filtered to the customer's own orders; `tests/account.e2e.ts` |
| #19 | CI: new `E2E (Admin-panel)` job, mirroring `E2E (customer-guest)`; not a required check |
| #20 | Store manager: product create, edit, delete, hide/show and order cancel call the real routes; field errors under the form; store-manager e2e suite (`frontend/store-manager-dashboard`, `npm run test:e2e`, 1 test; also needs `npm ci` in customer-guest), not in CI |
| #21 | Item 10, backend half: Laravel chatbot proxy `POST /api/chat` (throttle 10/min) and `GET /api/chat/health` (30/min), public routes, `CHATBOT_URL` / `CHATBOT_API_KEY`, 503 when the service is down; 11 feature tests. A real question from the drawer through Laravel to the running service is **not verified yet** |
| #22 | Admin Users and Stores pages on live data (list, create, edit, status, reset password); `store_manager_id` added to the admin user and store lists; admin e2e runs with `workers: 1`; `tests/users-stores.e2e.ts` |
| #23 | Backend: customer validation errors return 422 instead of 500 (profile, password, checkout; rethrow added in every customer controller) |
| #24 | Chatbot on Gemini's OpenAI-compatible endpoint, default model `gemini-3.5-flash`; Skywork removed from every default; verified end to end in the cloud (`/health`, `/ingest` of 2,035 documents, `/chat` answered in Arabic) |
| #25 | Custom order: reference image uploaded as `multipart/form-data` and stored on the public disk (`special-orders/`, max 2 MB, jpg/png/webp); `variants` now optional; `tests/custom-order.e2e.ts` |
| #26 | Backend: admin and store-manager validation errors return 422 instead of 500; 131 backend tests pass |
| #27 | `HANDOFF.md` and `PROJECT-STATUS.md` refreshed after #18 to #26 |
| #28 | Admin Orders (list, details, status change) and Reviews (publish, hide) pages on live data; `tests/orders-reviews.e2e.ts`. Reply and delete review removed (no backend routes) |
| #29 | Item 6, checkout: summary from `cart-summary`, `POST /api/customers/checkout` places a real order, confirmation page shows it, navbar badge back to 0. Cash on delivery only; the Stripe step stays in code behind `PAYMENTS_ENABLED = false`. `tests/checkout.e2e.ts` |
| #30 | CI: new `E2E (store-manager-dashboard)` job, mirroring `E2E (Admin-panel)` plus `npm ci` in customer-guest; not a required check |
| #31 | Scene editor Laravel proxy: `GET /api/scene/themes` (any signed-in actor), `POST /api/scene/customer-edit` and `POST /api/scene/customer-edit/{id}/used-in-order` (customers only); new `customer_scene_edits` table; images stored on the public disk; 5 edits per minute and 30 per day per customer. Scene service default model now `gemini-3.1-flash-lite-image`. 149 backend tests pass |
| #32 | Item 7, catalog discovery: Home, Shop, Category and Search on live data (`categories`, `categories/{category}/products`, `search`); Shop store and category filters on the server, price, rating, stock and sort in the browser; `tests/catalog.e2e.ts` (3 tests) |
| (this PR) | `HANDOFF.md` and `PROJECT-STATUS.md` refreshed after #27 to #32 |

## 5. In progress at snapshot time

Nothing. Every PR up to #32 is merged and no task session was running. Check open PRs before starting anything anyway.

## 6. Remaining work, in order

Done so far: items 1 to 9 of `docs/status/PROJECT-STATUS.md` "Next 10" (the customer buying flow ends with checkout #29 and catalog discovery #32), admin Users, Stores, Orders and Reviews (#22, #28), store-manager product actions and order cancel (#20), the chatbot proxy and Gemini (#21, #24), the customer half of the scene proxy (#31), and all three e2e suites in CI (#8, #19, #30).

### Next tasks, in order

1. **Item 10 live check:** send a real question from the chat drawer through Laravel (`/api/chat`) to the running chatbot service, in the cloud, and fix what breaks. Prompt in section 9.
2. **Marketing scene routes:** `/api/scene/marketing` and `/api/scene/marketing/{id}/save` for the admin and store-manager Marketing scene pages, reusing `SceneGenerationService` from #31, with the same budget limits. Prompt in section 9.
3. **Admin Finance, Analytics and Coupons pages**, one or two per PR. Prompt in section 9.
4. **Small fixes bundle** (backend and customer-guest), from the known bugs list below: payment label mismatch, `in:` rules for order and review status, `carts/rate-feedbacks` returning every customer's ratings, the `orders/latest` format, clearing phone and address, the `ProductPage.jsx` breadcrumb, seeded product images, and `reviewsApi.js` cleanup. Split it into two PRs if it grows past about 10 files.
5. **"After that" items**, in this order: admin category CRUD and product image upload (FR-012, FR-013, `product_images` table), visual-search bridge and indexing job (FR-022), rule-based recommendations (FR-021), login rate limiting, a logout route (both panels only forget the token locally today), email notifications (FR-015), sidebar and bell badge counts in both panels (still mock), and filling the empty architecture and academic docs.
6. **Redesign** of `customer-guest` on a trial branch, with the rules below. Prompt in section 9.

**Parallel-safe pairs:** tasks in different folders (backend only, one frontend app, `ci.yml`) can run at the same time. Two tasks in the same app must run one after the other. Task 1 and task 2 both touch `backend/`, so run them one after the other.

### Redesign rules

Redesign `customer-guest` on a separate trial branch (never merged unless the owner likes it; delete the branch otherwise). Design skill: `impeccable` (already recorded in `decisions/frontend-skill.md`). Animations: GSAP with the official `greensock/gsap-skills` skills. Start with the home page plus one or two pages.

How the e2e tests constrain it:

- The e2e tests find elements by role and Arabic accessible name (`getByRole`, `getByLabel`, and `getByText` for visible text), never by CSS class or selector. Colours, fonts, spacing, layout and animation never break them.
- What does break them: renaming a button, heading or field label, or changing visible text a test reads; turning a button into a link (or the other way round); moving a step to another page.
- Keep accessible names where you can. When the redesign changes one on purpose, update the affected e2e tests in the same PR.
- The e2e checks are required, so a redesign PR cannot merge until its tests pass.

### Known bugs not yet assigned

- Scene editor to custom order hand-off fails in `npm run dev` only (React StrictMode runs the effect twice and clears the session keys); works in production builds.
- `GET /api/admin/tables` (local only) still returns `sessions`, `cache` and `jobs` payloads.
- `src/data/index.js` still holds the unused mock `trackingSteps`; remove it in a later cleanup.
- `CustomerPortalService::orderQuery()` still sorts by `latest('placed_at')`; after #13's seeder fix this only affects old rows with null `placed_at`.
- e2e tests all log in as `customer1@example.com`, and the backend revokes a user's earlier tokens on each login, so tests must run with `workers: 1`. Seed one customer per test file if the suite gets slow.
- `GET /api/customers/carts/rate-feedbacks` returns every customer's ratings and names to any signed-in customer (`CartRateFeedbackIndexTest` asserts it). My reviews filters the list on the client, but the data still leaves the server.
- `GET /api/customers/orders/latest` returns `order_number` as `#<id>` and the raw `status`, while `GET orders` returns `ORD-` numbers and `status_label`.
- Phone and address cannot be cleared in the customer profile: the service keeps the old value when the field is empty.
- The order `status` rule (admin and store manager) accepts any string, and unknown values are normalized to `new`. An `in:` rule is a behavior change for its own PR.
- `CustomOrderPage.jsx` sends `variants || dimensions`, so when both are filled the dimensions are dropped.
- Special-order images are stored on the public disk, but admins or store managers can see them only after `php artisan storage:link` (or a URL accessor).
- `ai-services/damascene-chatbot/INTEGRATION.md` and `PROJECT-STATUS.md` used to say `CHATBOT_SERVICE_URL`; the code uses `CHATBOT_URL` (`backend/config/services.php`). `INTEGRATION.md` still has the old name.
- Checkout says "الدفع عند الاستلام" (`CheckoutPage.jsx`), but the confirmation page shows the backend label "دفع عند التسليم" (`ApiPresenter.php`). Pick one wording.
- `POST /api/customers/checkout` writes `first_name`, `last_name`, `phone` and `address` back onto the user (`CustomerPortalService`). The form pre-fills them from the profile, so an unchanged form leaves the profile as it was.
- `frontend/Admin-panel/src/api/reviewsApi.js` is unused since #28 (no reply route). Delete it, or add a reply route.
- The review `status` rule (admin and store manager) accepts any string, and unknown values become `pending`. Same fix as the order status rule: an `in:` rule in its own PR.
- Sidebar and bell badge counts are still mock in both panels; the admin Reviews sidebar button reads "إدارة التقييمات 2" (`AdminLayout.jsx`).
- The breadcrumb in `ProductPage.jsx` opens the category page without an id, so it lands on the category picker instead of the product's category.
- Seeded product image files do not exist, so product images fail to load everywhere.
- Shop price, rating and stock filters and the sort run in the browser on the full product list (#32). Move them to the server when the catalog grows.
- Scene routes answer 401/403 with the app's common English `Unauthenticated.` message, without an `error_code`, so the scene editor shows English text.
- Scene editor uploads above 2 MB (the app allows up to 10 MB) need PHP's `upload_max_filesize` and `post_max_size` raised from their defaults (2M/8M); until then they get a 422.

## 7. AI services: providers, keys and cloud status

Smoke test of 2026-11-05 (PR #9), updated after PRs #24 and #31:

| Service | Needs | Status |
| --- | --- | --- |
| `scene-generation` (port 18003) | `GEMINI_API_KEY`, `SCENE_SERVICE_API_KEY` (shared secret with Laravel) | **Works through Laravel**, in the cloud too (PR #31): default model `gemini-3.1-flash-lite-image`, about 0.034 USD per 1K image, 1K (1024×1024) output only; an edit takes about 4 s. Billing is on for the key's project, with a 5 USD budget alert. Laravel needs `SCENE_SERVICE_URL`, `SCENE_SERVICE_API_KEY` and `php artisan storage:link`. The marketing routes (`/api/scene/marketing*`) are not wired yet. |
| `visual-search` (port 18002) | `facebook/dinov2-large` weights from Hugging Face (about 1.2 GB), no key | On 2026-11-05 it failed at startup downloading the weights (Hugging Face CDN blocked then). The CDN is reachable now, but the service has not been re-run since. Never run end to end. Not wired into Laravel. |
| `damascene-chatbot` (port 18001) | `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`; `intfloat/multilingual-e5-large` from Hugging Face | **Works**, in the cloud too: Gemini through its OpenAI-compatible endpoint, model `gemini-3.5-flash` (PR #24). Laravel proxy merged (PR #21); the path from the drawer through Laravel is not verified yet. |

The Hugging Face CDN hosts (`us.aws.cdn.hf.co`, `transfer.xethub.hf.co`, `cdn-lfs.hf.co`, `cdn-lfs-us-1.hf.co`) are now reachable from the cloud: PR #24 downloaded the chatbot's embedding weights and ran ingest there (2,035 documents, about 16 minutes on CPU). Ingest builds `chroma_db/` locally; point `CHROMA_DB_PATH` and `HF_HOME` outside the repo.

`ai-services/serve_all.py` assumes Windows (`.venv/Scripts/python.exe`) and port 8000, which clashes with `php artisan serve`. On Linux, run each service with `python3.12 -m uvicorn app.main:app --port <port>` from its folder. The two Hugging Face services pull about 5 GB of packages each; in the cloud, run them one at a time and delete the venv between them.

Keys live only in environment settings (cloud) or local `.env` files (laptop), never in the repo.

## 8. Environments

### Laptop (Linux, `~/projects/Damascene-Art`)

- PHP 8.5 and Composer installed; Node 22.
- Old frontend clone renamed to `~/projects/Damascene-Art-old`.
- GitHub: SSH key for `ASalloum1` works. The `gh` CLI token lacks the `workflow` scope, so pushes that change `.github/workflows/` must go over SSH or after `gh auth refresh -h github.com -s workflow`.
- GitHub email privacy is on: commits must use `176403681+ASalloum1@users.noreply.github.com`.
- After merging PRs: `cd ~/projects/Damascene-Art && git switch sandbox && git pull`. PRs #8, #11 and #12 added e2e dev dependencies, so run `npm ci` in `frontend/customer-guest` and `frontend/Admin-panel`; #13 changed the seeder, so rerun `php artisan migrate:fresh --seed` on a scratch database if you want the new data. After pulling #31, run `php artisan migrate` (new `customer_scene_edits` table) and, once, `php artisan storage:link` in `backend/`.
- e2e with live-model steps: run on the laptop after `npx e2e login openai` (ChatGPT Plus). Commit the replay cache in `.e2e/cache/` so CI and cloud sessions can replay recorded `agent.act` steps. On Windows the e2e runner must run inside WSL.
- Personal skills live in `~/.agents/skills` (pushed to `ASalloum1/agent-skills`). Global Codex rules: `~/.codex` / `AGENTS.md` on the laptop.

### Claude cloud environment (to recreate on another Claude account)

1. GitHub access: connect GitHub at claude.ai and install the Claude GitHub App on `ASalloum1/Damascene-Art`.
2. Network access: package managers allowed, plus these extra domains (the last four are the Hugging Face CDN hosts the AI services need):
   ```
   ppa.launchpadcontent.net
   api.launchpad.net
   huggingface.co
   cdn-lfs.huggingface.co
   cas-bridge.xethub.hf.co
   cas-server.xethub.hf.co
   us.aws.cdn.hf.co
   transfer.xethub.hf.co
   cdn-lfs.hf.co
   cdn-lfs-us-1.hf.co
   ```
3. Environment variables (values from Google AI Studio, never pasted in chat or committed):
   ```
   GEMINI_API_KEY=<key>
   LLM_API_KEY=<same key>
   ```
4. Setup script (installs PHP 8.4, the Graphify CLI, personal skills and the cloud `CLAUDE.md`):
   ```bash
   export GIT_TERMINAL_PROMPT=0 PIP_DISABLE_PIP_VERSION_CHECK=1 DEBIAN_FRONTEND=noninteractive

   # PHP 8.4 (Laravel backend needs >= 8.4; the image ships 8.3)
   if ! php -r 'exit(PHP_VERSION_ID >= 80400 ? 0 : 1);' 2>/dev/null; then
     timeout 300 bash -c '
       python3.12 /usr/bin/add-apt-repository -y ppa:ondrej/php &&
       apt-get update -qq &&
       apt-get install -y -qq php8.4-cli php8.4-sqlite3 php8.4-mbstring php8.4-xml php8.4-curl php8.4-zip php8.4-bcmath php8.4-intl &&
       update-alternatives --set php /usr/bin/php8.4
     ' </dev/null || echo "php 8.4 install skipped"
   fi

   # Graphify CLI
   timeout 180 pip install -q graphifyy </dev/null || echo "graphify install skipped"

   # Personal skills and global CLAUDE.md
   TMP=$(mktemp -d)
   timeout 60 git clone -q --depth 1 https://github.com/ASalloum1/agent-skills.git "$TMP" </dev/null || { echo "skills clone failed"; exit 0; }
   mkdir -p "$HOME/.claude/skills"
   [ -f "$TMP/CLAUDE.md" ] && mv "$TMP/CLAUDE.md" "$HOME/.claude/CLAUDE.md"
   for s in gh context7-cli chrome-devtools-cli; do rm -rf "$TMP/$s"; done
   [ -d "$TMP/code-review" ] && mv "$TMP/code-review" "$TMP/standards-review" && sed -i '0,/^name: code-review$/s//name: standards-review/' "$TMP/standards-review/SKILL.md"
   rm -rf "$TMP/.git"
   cp -r "$TMP"/*/ "$HOME/.claude/skills"/
   rm -rf "$TMP"

   # Refresh the graphify skill so it matches the installed package
   cp "$HOME/.claude/CLAUDE.md" /tmp/global-claude.md 2>/dev/null
   timeout 60 graphify install --platform claude </dev/null >/dev/null 2>&1 || echo "graphify skill refresh skipped"
   [ -f /tmp/global-claude.md ] && mv /tmp/global-claude.md "$HOME/.claude/CLAUDE.md"

   echo "php: $(php -r 'echo PHP_VERSION;' 2>/dev/null) | skills installed: $(ls "$HOME/.claude/skills" | wc -l)"
   ```
   The environment caches the setup result. If a new skill pushed to `agent-skills` does not show up, change any character in the script and save to force a rebuild.
5. Cloud limits to remember: `gh` is search-only (use the GitHub MCP tools), `cdn.playwright.dev` is blocked (e2e locally uses the preinstalled Chromium through `PLAYWRIGHT_BROWSERS_PATH`; CI uses the pinned build), no ChatGPT login so live-model e2e steps cannot run, `ctx7` / SearXNG / Firecrawl are laptop-only. Backend tasks spend a few minutes on `composer install` before tests can run.

## 9. Ready-to-paste task prompts

Every prompt names the skills to load and ends with the same rule. Use medium effort for these routine tasks. The numbers match "Next tasks, in order" in section 6. Task 4 and task 5 have no prompt yet: write them in the same shape.

### Task 1: chatbot live check (item 10)

```text
Task: check the chatbot end to end (item 10 in docs/status/PROJECT-STATUS.md, "Next 10 pieces of work"): one real question from the chat drawer through Laravel (POST /api/chat) to the running chatbot service, in this cloud session. Fix what breaks.

Read CLAUDE.md, HANDOFF.md (section 7), docs/status/PROJECT-STATUS.md (critical finding 5, the "Chatbot drawer" row and the chatbot section) and ai-services/damascene-chatbot/INTEGRATION.md first.

Branch: new branch from latest origin/sandbox. PR target: sandbox.
Files allowed: backend/ (chat proxy, config, tests), frontend/customer-guest/ (chatbot drawer and its API client), ai-services/damascene-chatbot/ (only if the service itself is broken), ai-services/damascene-chatbot/INTEGRATION.md (it still says CHATBOT_SERVICE_URL; the code uses CHATBOT_URL).
Do not touch: other AI services, the admin and store-manager apps, .github/.

Steps:
1. Install the chatbot service outside the repo (venv, HF_HOME and CHROMA_DB_PATH outside the repo), set LLM_BASE_URL to Gemini's OpenAI-compatible endpoint and LLM_API_KEY from the environment, start it on port 18001, run the ingest once (about 16 minutes on CPU).
2. Start Laravel on another port with CHATBOT_URL=http://127.0.0.1:18001 and send one Arabic question to POST /api/chat with curl. Then do the same from the drawer in the customer site (VITE_CHATBOT_USE_MOCK=false).
3. Fix every break on that path. Record the request, status and a short part of the answer in the PR (no keys).

Tests: one e2e test that opens the drawer and sends a question, but against a faked chat response (Playwright route on /api/chat), so CI needs no service or key. Exact locators only (getByRole with Arabic names). Model-free steps only in this cloud session.
Checks: cd backend && php artisan test; cd frontend/customer-guest && npm run lint && npm run build && npm run test:e2e; python -m compileall -q ai-services.
Skills: load the e2e skill before writing or running e2e tests, the pr skill before writing the PR body, and impeccable before visual changes.

Commit, push, open the PR to sandbox with the repo's PR template, then stop. Do not subscribe to PR activity, do not create check-ins or scheduled tasks, and do not follow the PR.
```

### Task 2: marketing scene routes

```text
Task: add the marketing scene routes to Laravel, so the admin and store-manager Marketing scene pages work: POST /api/scene/marketing and POST /api/scene/marketing/{id}/save. This is the second half of the scene proxy; the customer half is PR #31.

Read CLAUDE.md, HANDOFF.md (sections 6 and 7), docs/status/PROJECT-STATUS.md (critical finding 5, both "Marketing scene" rows, the scene-generation section), the PR #31 description, and these files first: backend/app/Services/shared/SceneGenerationService.php, backend/app/Http/Controllers/SceneController.php, backend/routes/Api.php, ai-services/scene-generation/app/main.py (POST /marketing), frontend/Admin-panel/src/api/sceneMarketingApi.js and frontend/store-manager-dashboard/src/api/sceneMarketingApi.js (the contract the pages expect).

Branch: new branch from latest origin/sandbox. PR target: sandbox.
Files allowed: backend/ (routes, controller, service, request, model and migration, config, .env.example, tests), the product pickers in both MarketingScenePage.jsx files if they must read live products.
Do not touch: ai-services/, the customer site, .github/.

Scope:
1. Reuse SceneGenerationService: add a marketing call (image, theme_id, product_id) next to createCustomerEdit; do not copy the HTTP code.
2. Routes for admins and store managers only (actor middleware); a store manager may use only products of their own store.
3. Store each scene like customer edits (public disk, one row per scene) and return exactly what sceneMarketingApi.js keeps: { id, image_url } and { ok: true }. save is idempotent. There is no product_images table, so save only marks the scene as saved; do not build a product gallery here (that is FR-013).
4. Same budget limits as #31: a named rate limiter per user, configurable per minute and per day, with the same {error_code, message} errors (validation 422, rate_limited 429, scene.unavailable 503, not_found 404).

Tests: backend feature tests with a faked service (same style as tests/Feature/Scene/SceneProxyTest.php): role checks, store ownership, stored file, response shape, limits, service down. If a page changes, one e2e test per changed app with a faked /api/scene/marketing response (Playwright route), exact locators only. Model-free steps only in this cloud session. At most one real image call for the smoke test; each call is billed.
Checks: cd backend && php artisan test; npm run lint && npm run build && npm run test:e2e in each frontend app you change.
Skills: load the e2e skill before writing or running e2e tests, the pr skill before writing the PR body, and impeccable before visual changes.

Commit, push, open the PR to sandbox with the repo's PR template, then stop. Do not subscribe to PR activity, do not create check-ins or scheduled tasks, and do not follow the PR.
```

### Task 3: admin Finance, Analytics and Coupons pages

```text
Task: wire the admin Finance and Analytics pages to the backend (one PR). Coupons follows in a second session with the same prompt, with "Coupons" in place of "Finance and Analytics".

Read CLAUDE.md, HANDOFF.md, docs/status/PROJECT-STATUS.md (the admin "Finance", "Analytics" and "Coupons" rows), the PR #22 and #28 descriptions (the patterns to follow), and backend/routes/Admin.php with PortalController and BackofficeService for the response shapes.

Branch: new branch from latest origin/sandbox. PR target: sandbox.
Files allowed: frontend/Admin-panel/src/pages/admin/FinancialManagement.jsx, Analytics.jsx (or CouponsManagement.jsx), their CSS modules, frontend/Admin-panel/src/api/adminApi.js, frontend/Admin-panel/tests/.
Do not touch: backend/, other apps, other admin pages, .github/. If the backend is missing something, write it down in the PR instead of changing it.

Scope:
1. Finance on GET /api/admin/financials, Analytics on GET /api/admin/analytics (Coupons: GET, POST, PUT and DELETE /api/admin/coupons...), through new helpers in adminApi.js.
2. Remove the mockData imports from these pages. Arabic loading, empty and error states with a retry, and serverFieldErrors + describeApiError in forms, as in #22 and #28.
3. Drop any control that has no backend route, and list what you dropped in the PR.
Reference: git show archive/frontend-panels-backend-api:frontend/Admin-panel/src/pages/admin/<file> (adapt, do not copy blindly).

Tests: one e2e test per page in frontend/Admin-panel/tests/: sign in as admin@example.com, open the page, see one seeded value (for Coupons: create, edit and delete a coupon). Exact Playwright locators only (getByRole with Arabic names). Model-free steps only in this cloud session.
Checks: cd frontend/Admin-panel && npm run lint && npm run build && npm run test:e2e.
Skills: load the e2e skill before writing or running e2e tests, the pr skill before writing the PR body, and impeccable before visual changes.

Commit, push, open the PR to sandbox with the repo's PR template, then stop. Do not subscribe to PR activity, do not create check-ins or scheduled tasks, and do not follow the PR.
```

### Task 6: redesign trial

```text
Task: redesign the customer site's home page plus one or two other pages, on a trial branch. The owner decides afterwards whether to merge it.

Read CLAUDE.md, HANDOFF.md (section 6, "Redesign rules"), decisions/frontend-skill.md and frontend/customer-guest/README.md first, then read every file in frontend/customer-guest/tests/ to see which accessible names the tests rely on.

Branch: new branch from latest origin/sandbox, named redesign/<short-name>. PR target: sandbox, opened as a draft.
Files allowed: frontend/customer-guest/ only (pages, components, styles, design tokens, tests).
Do not touch: backend/, other apps, .github/, the API helpers' request and response handling.

Rules:
1. Keep the Arabic-first layout, logical properties (ms-, me-, ps-, pe-, start-, end-) and the existing styling stack; theme tokens, no hardcoded hex values; light and dark follow prefers-color-scheme.
2. Keep accessible names (button, link, heading and field labels) and the visible text the tests read where you can. If you rename one, turn a button into a link, or move a step to another page on purpose, update the affected e2e tests in this PR. The e2e checks are required, so the PR cannot merge until they pass.
3. Animations with GSAP, respecting prefers-reduced-motion.

Tests: all existing customer-guest e2e tests must pass; add one e2e test if a new interactive element appears. Exact Playwright locators only. Model-free steps only in this cloud session. Add before and after screenshots (desktop and 390 px) to the PR.
Checks: cd frontend/customer-guest && npm run lint && npm run build && npm run test:e2e.
Skills: load the e2e skill before writing or running e2e tests, the pr skill before writing the PR body, and impeccable before visual changes; GSAP with the official gsap skills.

Commit, push, open the PR to sandbox with the repo's PR template, then stop. Do not subscribe to PR activity, do not create check-ins or scheduled tasks, and do not follow the PR.
```

### Docs refresh (after every 4 to 6 merges)

```text
Task: docs-only refresh of HANDOFF.md and docs/status/PROJECT-STATUS.md after PRs #<first> to #<last>.

Read CLAUDE.md, HANDOFF.md and docs/status/PROJECT-STATUS.md first, then read the description and changed files of each merged PR in that range on GitHub (ASalloum1/Damascene-Art). Check every claim against the PRs and the code on latest origin/sandbox before writing it; if a PR in the range is not merged yet, stop and say so.

Branch: new branch from latest origin/sandbox. One PR, target: sandbox. Touch only HANDOFF.md and docs/status/PROJECT-STATUS.md. No code, no CLAUDE.md.

HANDOFF.md: snapshot line and "First thing to do"; one row per PR in section 4 plus this PR; section 5 (in progress); strike through finished tasks in section 6 and keep "Next tasks, in order" current; new known bugs from the PR descriptions; sections 7 and 8 if services, keys or laptop steps changed; remove prompts for finished tasks from section 9 and write prompts for the next ones in the same shape.
PROJECT-STATUS.md: update the affected rows only (findings, screens, routes, requirement rows, "Next 10", e2e description), not a full re-inventory.

Checks: no code changes, so no build. Make sure every link and PR number you add resolves to a merged PR, and every table still renders (same column count per row).
Skills: load the pr skill before writing the PR body.

Finish all commits before opening the PR. Commit, push, open the PR to sandbox with the repo's PR template, then stop. Do not subscribe to PR activity, do not create check-ins or scheduled tasks, and do not follow the PR.
```

## 10. How to continue with another agent

### Claude (another account)

Recreate section 8's cloud environment, put this file at the repo root (commit it through a small PR, or paste it into the first message), then open a coordinator session with:

```
You coordinate my work on ASalloum1/Damascene-Art. Read HANDOFF.md, CLAUDE.md and docs/status/PROJECT-STATUS.md first. Check open PRs and the latest sandbox to see what has been merged since the handoff snapshot. Keep answers short; do no implementation yourself; give me ready-to-paste prompts for separate task sessions, one task per session, one PR per task to sandbox. Every task prompt must tell the session not to follow its PR.
```

### Codex (laptop or cloud)

Codex reads `AGENTS.md`, not `CLAUDE.md`. Either tell it to read `CLAUDE.md` first, or add an `AGENTS.md` at the repo root containing one line: `Read CLAUDE.md first and follow it.` Then give it the prompts from section 9, one per task.

### Task prompt pattern (any agent)

- One item per session. State the item, the files or app it may touch, what not to touch, how to verify, and that the result is a PR to `sandbox`.
- Ask for model-free e2e steps in cloud sessions; live-model steps only on the laptop.
- Name the skills to load: `e2e` for e2e tests, `pr` for the PR body, `impeccable` for visual changes.
- Ask for the repo's PR template, but know that `.github/PULL_REQUEST_TEMPLATE.md` is an empty file; the `pr` skill's layout (Summary, Evidence, Merge Danger) fills the gap.
- Tell it not to follow the PR, not to subscribe to PR events and not to create check-ins.

## 11. Credit and cost notes

- The coordinator pattern used on 2026-11-05 worked: one coordinator session that writes prompts and does no implementation, many small task sessions (one task, one PR each), up to 3 or 4 running in parallel in separate folders, and a docs refresh every few merges (prompt in section 9).
- Long coordinator chats get expensive because every message re-reads the whole history. When the coordinator gets long, start a fresh one from this file.
- Prefer small PRs and medium effort for routine tasks. Observed cost per task session today: about 1 to 6 USD; the e2e setup was the most expensive.
- When the cloud credit runs out, Claude cloud sessions fall back to the plan's normal limits. Make sure paid "Extra usage" is off unless you want charges.
- Archive finished sessions so scheduled check-ins or PR events do not wake them.
