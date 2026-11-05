# Damascene Art: handoff

Snapshot taken 2026-11-05, about 02:55 UTC. Replaces the earlier handoff from 02:35. Written so another Claude account, Codex, or any coding agent can pick up the work without the original chat.

Read this file first, then `CLAUDE.md` and `docs/status/PROJECT-STATUS.md` in the repo. No secrets are in this file.

**First thing to do:** check open PRs on GitHub. One task (item 4, order history) was still running at snapshot time; see section 5.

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
- Both are protected by the ruleset `protect-main-sandbox`: no direct pushes, no force pushes, no deletion, PR required (0 approvals), and 5 required CI checks:
  - `Frontend (customer-guest)`
  - `Frontend (Admin-panel)`
  - `Frontend (store-manager-dashboard)`
  - `Backend (Laravel tests)`
  - `AI services (Python syntax)`
- A sixth CI job, `E2E (customer-guest)`, runs on every PR and has passed on every PR since #8, but is **not required yet**. Make it required after a few more green PRs.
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

## 5. In progress at snapshot time

| Session title | Task | State at snapshot |
| --- | --- | --- |
| `Order history API integration` | Item 4: My orders reads `data.orders`, Account orders count, order details view on `GET /api/customers/orders/{cart}`, Tracking on `orders/{cart}/tracking`, e2e test | Branch pushed; was waiting for `composer install` to run the e2e suite, then open the PR |

**What to do with it:**

- If a PR for item 4 is open: review it and merge if CI is green.
- If no PR exists and the session is dead: look for its pushed branch (`git branch -r | grep -i order`). If the branch exists, open a new session that checks it out, runs `npm run lint`, `npm run build` and `npm run test:e2e` in `frontend/customer-guest`, fixes failures, and opens the PR. If there is no branch, rerun the item 4 prompt in section 9.
- Do not start item 5 until item 4 is merged (both touch customer-guest).

## 6. Remaining work, in order

### Customer-guest buying flow (one at a time, merge each before the next)

1. ~~Item 3 cart~~ (done, #12)
2. **Item 4 order history** (in progress, see section 5)
3. **Item 5 account page:** profile form on `GET/PUT /api/customers/profile` and `PUT profile/password`, recent orders from `orders/latest`, My reviews on `carts/rate-feedbacks` (the page calls `/api/customers/my-reviews`, which does not exist). Reference: archive tag `AccountPage.jsx`.
4. **Custom order fixes** (small, frontend + backend): the page sends only the file name of the reference image (`CustomOrderPage.jsx`, around line 170), so it needs a real `multipart/form-data` upload on both sides; and the "colors and details" field (`variants`) looks optional but the backend returns 422 when it is empty: make the form and the backend agree.
5. **Item 6 checkout:** summary from `cart-summary`, submit `POST /api/customers/checkout`, show the result on the confirmation page, hide the Stripe step until payments exist; full purchase e2e test (FR-004, FR-007). This completes the MVP buying flow.
6. **Item 7 catalog discovery:** categories from `GET categories`, Category page from `categories/{category}/products`, Search from `GET search`, Shop filters and sort (FR-001, FR-003, FR-009).

### Can run in parallel with the list above (other apps or backend only)

- **Admin e2e in CI:** add an `E2E (Admin-panel)` job to `.github/workflows/ci.yml`, mirroring the customer-guest job. Not required at first.
- **Store-manager product actions:** create, edit, delete and hide on the Products page only change local state; wire them to the existing store-manager routes. Same for order cancel.
- **Further admin pages:** one or two per PR (Users, Stores, Orders, Finance, Analytics, Reviews, Coupons), using the archive tag as reference.
- **Chatbot on Gemini:** point the chatbot at Gemini's OpenAI-compatible endpoint through env vars only (`LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/`, `LLM_API_KEY`, `LLM_MODEL`), no code change if possible.
- **Item 10 chatbot end to end:** Laravel proxy `POST /api/chat`, `GET /api/chat/health` per `ai-services/damascene-chatbot/INTEGRATION.md` section 7. The chatbot service itself works on the laptop; finish the proxy there or in the cloud once Hugging Face hosts are allowed (section 7).

### After that

Admin category CRUD and product image upload (FR-012, FR-013, `product_images` table), visual-search bridge and indexing job (FR-022), scene-generation proxy and storage, rule-based recommendations (FR-021), login rate limiting, a logout route (both panels only forget the token locally today), email notifications (FR-015), sidebar and bell badge counts in both panels (still mock), and filling the empty architecture and academic docs.

### Then: redesign

Redesign `customer-guest` on a separate trial branch (never merged unless the owner likes it; delete the branch otherwise). Design skill: `impeccable` (already recorded in `decisions/frontend-skill.md`). Animations: GSAP with the official `greensock/gsap-skills` skills. Start with the home page plus one or two pages. Wait until items 4 to 6 are merged, since the redesign touches the same files.

### Known bugs not yet assigned

- Scene editor to custom order hand-off fails in `npm run dev` only (React StrictMode runs the effect twice and clears the session keys); works in production builds.
- `GET /api/admin/tables` (local only) still returns `sessions`, `cache` and `jobs` payloads.
- `CustomerPortalService::orderQuery()` still sorts by `latest('placed_at')`; after #13's seeder fix this only affects old rows with null `placed_at`.
- e2e tests all log in as `customer1@example.com`, and the backend revokes a user's earlier tokens on each login, so tests must run with `workers: 1`. Seed one customer per test file if the suite gets slow.

## 7. AI services: providers, keys and cloud status

Smoke test of 2026-11-05 (PR #9):

| Service | Needs | Status |
| --- | --- | --- |
| `scene-generation` (port 18003) | `GEMINI_API_KEY`, `SCENE_SERVICE_API_KEY` (shared secret with Laravel) | Starts; `/health` and `/themes` work. Image edit returns 502 because Google answers `429 RESOURCE_EXHAUSTED`: the free tier has zero quota for the image model. **Turn on billing in the key's Google project.** Not wired into Laravel (`/api/scene/*` missing). |
| `visual-search` (port 18002) | `facebook/dinov2-large` weights from Hugging Face (about 1.2 GB), no key | Installs, fails at startup downloading the weights: the cloud proxy blocks the Hugging Face CDN hosts below. Never run end to end. Not wired into Laravel. |
| `damascene-chatbot` (port 18001) | `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`; `intfloat/multilingual-e5-large` from Hugging Face | Works on the laptop. In the cloud: default `LLM_BASE_URL` (`skywork-proxy.onrender.com`) is blocked and the weights hit the same CDN block. Plan: Gemini's OpenAI-compatible endpoint (section 6). Not wired into Laravel. |

Hosts the cloud proxy refused (CONNECT 403). Add them under the environment's allowed domains to run visual search and the chatbot in the cloud:

```
us.aws.cdn.hf.co
transfer.xethub.hf.co
cdn-lfs.hf.co
cdn-lfs-us-1.hf.co
```

`skywork-proxy.onrender.com` is also blocked; drop it rather than allow it, by moving the chatbot to Gemini.

`ai-services/serve_all.py` assumes Windows (`.venv/Scripts/python.exe`) and port 8000, which clashes with `php artisan serve`. On Linux, run each service with `python3.12 -m uvicorn app.main:app --port <port>` from its folder. The two Hugging Face services pull about 5 GB of packages each; in the cloud, run them one at a time and delete the venv between them.

Keys live only in environment settings (cloud) or local `.env` files (laptop), never in the repo.

## 8. Environments

### Laptop (Linux, `~/projects/Damascene-Art`)

- PHP 8.5 and Composer installed; Node 22.
- Old frontend clone renamed to `~/projects/Damascene-Art-old`.
- GitHub: SSH key for `ASalloum1` works. The `gh` CLI token lacks the `workflow` scope, so pushes that change `.github/workflows/` must go over SSH or after `gh auth refresh -h github.com -s workflow`.
- GitHub email privacy is on: commits must use `176403681+ASalloum1@users.noreply.github.com`.
- After merging PRs: `cd ~/projects/Damascene-Art && git switch sandbox && git pull`. PRs #8, #11 and #12 added e2e dev dependencies, so run `npm ci` in `frontend/customer-guest` and `frontend/Admin-panel`; #13 changed the seeder, so rerun `php artisan migrate:fresh --seed` on a scratch database if you want the new data.
- e2e with live-model steps: run on the laptop after `npx e2e login openai` (ChatGPT Plus). Commit the replay cache in `.e2e/cache/` so CI and cloud sessions can replay recorded `agent.act` steps. On Windows the e2e runner must run inside WSL.
- Personal skills live in `~/.agents/skills` (pushed to `ASalloum1/agent-skills`). Global Codex rules: `~/.codex` / `AGENTS.md` on the laptop.

### Claude cloud environment (to recreate on another Claude account)

1. GitHub access: connect GitHub at claude.ai and install the Claude GitHub App on `ASalloum1/Damascene-Art`.
2. Network access: package managers allowed, plus these extra domains (the last four are new, from the smoke test):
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

Every prompt ends with the same rule. Use medium effort for these routine tasks.

### Item 4: order history (only if the running session left nothing usable)

```text
Task: fix order history (item 4 in docs/status/PROJECT-STATUS.md, "Next 10 pieces of work"; critical finding 6).

Read CLAUDE.md, HANDOFF.md, docs/status/PROJECT-STATUS.md (critical finding 6, the "My orders", "Account" and "Order tracking" rows) and frontend/customer-guest/README.md first. First check whether a remote branch for this task already exists (git branch -r); if it does, continue from it.

Branch: new branch from latest origin/sandbox. PR target: sandbox. Touch only frontend/customer-guest.

Scope:
1. MyOrdersPage.jsx reads data.data, but GET /api/customers/orders returns data.orders. Fix it, and the orders count on AccountPage.jsx (reads data.length). Check the real response shape in the backend.
2. Replace the "View details" TODO with an order details view on GET /api/customers/orders/{cart}.
3. Wire TrackingPage.jsx to GET /api/customers/orders/{cart}/tracking (FR-018). Reference: git show archive/frontend-panels-backend-api:frontend/customer-guest/src/pages/TrackingPage.jsx (adapt, do not copy blindly).
Do not touch the rest of the account page.

Tests: one e2e test: sign in as customer1@example.com, open My orders, see a seeded ORD- number, open details, open tracking. Exact locator assertions only.
Checks: npm run lint, npm run build, npm run test:e2e in frontend/customer-guest.

Commit, push, open the PR to sandbox with the repo's PR template, then stop. Do not subscribe to PR activity, do not create check-ins or scheduled tasks, and do not follow the PR.
```

### Item 5: account page

```text
Task: wire the customer account page (item 5 in docs/status/PROJECT-STATUS.md, "Next 10 pieces of work").

Read CLAUDE.md, HANDOFF.md, docs/status/PROJECT-STATUS.md (the "Account" and "My reviews" rows) and frontend/customer-guest/README.md first.

Branch: new branch from latest origin/sandbox. PR target: sandbox. Touch only frontend/customer-guest.

Scope:
1. Profile form in AccountPage.jsx: load from GET /api/customers/profile, save with PUT /api/customers/profile, change password with PUT /api/customers/profile/password. Show validation errors from the backend.
2. Replace the hard-coded recent orders (#1084) with GET /api/customers/orders/latest.
3. Point My reviews at GET /api/customers/carts/rate-feedbacks (it calls /api/customers/my-reviews, which does not exist), and fix the reviews count on the account page.
Check every response shape against the backend controllers and tests. Reference: git show archive/frontend-panels-backend-api:frontend/customer-guest/src/pages/AccountPage.jsx (adapt, do not copy blindly).

Tests: one e2e test: sign in, open the account page, change the first name, reload, see the new name. Exact locator assertions only.
Checks: npm run lint, npm run build, npm run test:e2e in frontend/customer-guest.

Commit, push, open the PR to sandbox with the repo's PR template, then stop. Do not subscribe to PR activity, do not create check-ins or scheduled tasks, and do not follow the PR.
```

### Custom order fixes

```text
Task: fix two bugs on the customer custom order page.

Read CLAUDE.md, HANDOFF.md, the "Custom order" row of docs/status/PROJECT-STATUS.md and frontend/customer-guest/README.md first.

Branch: new branch from latest origin/sandbox. PR target: sandbox. Touch frontend/customer-guest/src/pages/CustomOrderPage.jsx (and its API helper) and the backend special-orders request, controller/service, storage and tests only.

Bugs:
1. The reference image is never uploaded: the page sends only the file name as a string (CustomOrderPage.jsx, around line 170). Send it as multipart/form-data, and make POST /api/customers/special-orders validate (image types, size limit) and store it on the public disk, saving the path on the special order. Add a migration only if no column exists for it.
2. The "colors and details" field (variants) looks optional in the form, but the backend returns 422 when it is empty. Decide from the requirements in docs/ whether it is required; then either mark it required in the form with a clear Arabic message, or make it nullable in the backend. Keep both sides consistent.

Tests: backend feature tests for the upload (stored file, path saved, wrong type rejected) and for the variants rule; one e2e test that submits a custom order with an image. Exact locator assertions only.
Checks: cd backend && php artisan test; npm run lint, npm run build, npm run test:e2e in frontend/customer-guest.

Commit, push, open the PR to sandbox with the repo's PR template, then stop. Do not subscribe to PR activity, do not create check-ins or scheduled tasks, and do not follow the PR.
```

### Item 6: checkout

```text
Task: make checkout place an order (item 6 in docs/status/PROJECT-STATUS.md, "Next 10 pieces of work"; critical finding 3).

Read CLAUDE.md, HANDOFF.md, docs/status/PROJECT-STATUS.md (critical finding 3, the "Checkout" and "Order confirmation" rows) and frontend/customer-guest/README.md first.

Branch: new branch from latest origin/sandbox. PR target: sandbox. Touch only frontend/customer-guest.

Scope:
1. CheckoutPage.jsx: build the order summary from GET /api/customers/cart-summary instead of the two hard-coded mock products.
2. Submit POST /api/customers/checkout with the selected address and the fields the backend expects (check the request class and tests). Remove the call to /api/customers/payments/create-intent (404).
3. Hide the Stripe step until a payments backend exists; do not delete the Stripe code.
4. Show the real order (number, total, items) on ConfirmationPage.jsx, refresh the navbar cart badge to 0.

Tests: one e2e test for the whole purchase: sign in, add a product, open the cart, checkout with a seeded address, see the confirmation with an ORD- number, see the order in My orders. Exact locator assertions only.
Checks: npm run lint, npm run build, npm run test:e2e in frontend/customer-guest.

Commit, push, open the PR to sandbox with the repo's PR template, then stop. Do not subscribe to PR activity, do not create check-ins or scheduled tasks, and do not follow the PR.
```

### Item 7 and the parallel tasks

Write them in the same shape: the item text from section 6, files allowed, files not to touch, checks from `CLAUDE.md`, one e2e test with exact locators for user-facing changes, and the closing rule about not following the PR.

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
- Tell it not to follow the PR, not to subscribe to PR events and not to create check-ins.

## 11. Credit and cost notes

- Long coordinator chats get expensive because every message re-reads the whole history. Start a fresh coordinator often, using this file.
- Prefer small PRs and medium effort for routine tasks. Observed cost per task session today: about 1 to 6 USD; the e2e setup was the most expensive.
- When the cloud credit runs out, Claude cloud sessions fall back to the plan's normal limits. Make sure paid "Extra usage" is off unless you want charges.
- Archive finished sessions so scheduled check-ins or PR events do not wake them.
