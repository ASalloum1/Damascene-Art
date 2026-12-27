# Project instructions

Apply the global `AGENTS.md` first. This file adds repository-specific guidance. If the two differ, follow the global instructions.

## Monorepo layout

| Path | What it holds |
| --- | --- |
| `backend/` | Laravel 13 API (PHP 8.4+), Sanctum auth, SQLite by default. Routes per actor in `routes/Admin.php`, `routes/Customers.php`, `routes/StoreManager.php`, and `routes/OnlineManager.php`. |
| `frontend/customer-guest/` | Customer storefront (React + Vite) |
| `frontend/Admin-panel/` | Admin panel (React + Vite) |
| `frontend/store-manager-dashboard/` | Physical store-manager and online-manager dashboards (React + Vite); the role selects its own protected route group and navigation. |
| `ai-services/` | Python 3.12 FastAPI services: `damascene-chatbot/`, `visual-search/`, `scene-generation/`, `mosaic-restore/`, plus the `serve_all.py` gateway. `mosaic-restore/engine/` is a colleague's code under a hash manifest: never reformat or tidy it ([its README](ai-services/mosaic-restore/README.md#the-engine)) |
| `ai-services/review-emotion/` | The #134 review emotion analysis experiment. Keep corpora, benchmark items and the shared Jev spend ledger in the same external `REVIEW_EMOTION_DATA_DIR` across runs. [Jev commands](ai-services/review-emotion/README.md#part-b-jev) are paid and gated on frozen dev. Only the scoring workflow may use benchmark test gold. |
| `docs/` | Requirements, API reference (`docs/api.md`), agent workflows (`docs/agents/`), approved design references, audits and QA evidence |
| `docs/academic/` | English research write-ups for the AIU graduation report (`review-emotion/` for #134) |
| `decisions/` | Architecture decision records |
| `package.json`, `tools/dev/` | Root commands that run the whole application (`npm run dev`, `stop`, `doctor`, `secrets:sync`) |
| `.github/workflows/ci.yml` | CI for pull requests to `sandbox` and `main` |

Each frontend app has its own `package.json` and `package-lock.json`; the root `package.json` only runs `tools/dev/` and has no dependencies or workspaces. The UI is Arabic-first.

## Running each part

Run the whole application with `npm run dev` at the repository root ([README](README.md#the-whole-application-with-one-command)). Run `npm run doctor` first when something does not start, and end a run with `npm run stop` rather than by killing its processes. Copy an `.env.example` only when the target `.env` is missing. Generate a Laravel `APP_KEY` only when none is configured. Live messaging and notifications need Reverb (`npm run dev` starts it) with matching `REVERB_APP_KEY`/`VITE_REVERB_APP_KEY` and `/app` proxied via `REVERB_ORIGIN`; see [Realtime (Laravel Reverb)](backend/README.md#realtime-laravel-reverb) and [ADR 0015](decisions/0015-realtime-reverb-broadcasting.md).

The development machine is my Linux laptop (RTX 3060); the old Windows laptop is gone. Each AI service runs from its own `<service>/.venv` (Python 3.12; visual-search and the chatbot use CUDA torch there). `npm run dev` starts them on 18001 to 18004 and `--no-ai` leaves them out; `mosaic-restore` alone is optional, so when its key or `.venv` is missing or wrong, the rest starts with a warning ([ADR 0059](decisions/0059-mosaic-restoration-as-its-own-service.md)); `ai-services/start-ai-services.sh --services-only` still starts them alone. Laravel calls them directly. Service secrets stay in each part's git-ignored `.env`; never read them into logs or transcripts. The keys shared between Laravel and a service live once in `~/.config/damascene-art/ai-secrets.env`, and `npm run secrets:sync` copies them into both `.env` files (and backend's Reverb key into each frontend), printing names only. It also copies the Jev key `TYPESAFE_API_KEY` from `~/.config/damascene-art/jev.env` into `backend/.env`; with it set, every new text review costs one paid Jev call. The Gmail credentials come from `gmail.env` beside it, and the Google sign-in keys from `google.env` ([setup](backend/README.md#sign-in-with-google)). Set the Gemini key by hand (`LLM_API_KEY` for the chatbot, `GEMINI_API_KEY` for scene generation).

The shop for the graduation defense has a database of its own: `php artisan demo:build` makes it and `demo:reset` puts it back after a rehearsal. [The demo shop](docs/demo-shop.md) has the commands, the accounts and how to add a product. After a change to a service that the build uses, run `tests/Feature/Demo`: it plays the whole shop and checks its figures and stages.

Product search: Meilisearch is optional and the database answers without it ([ADR 0062](decisions/0062-product-search-with-meilisearch.md)). A new name, or a new column that decides what customers see, goes into the list in `FoundByProductSearch`; a write past the models calls `SyncProductSearch::whenConfigured()`. The index holds names only. After changing `backend/app/Services/search/`, `backend/config/product_search.php` or the engine's version, run `npm run test:search` on the laptop: GitHub has no engine.

Emails: extend `App\Mail\StoreMail`. Its docblock says who sets the recipient and the language, and when to send the email. Links come from `App\Support\Storefront::url()` ([ADR 0054](decisions/0054-store-emails-through-gmail.md)). Every view uses `<x-email.layout :message="$message" :title="...">`; take colours from `App\Support\EmailColors` and wrap names, numbers and amounts with `App\Support\EmailText`, never `<bdi>`, which Gmail removes. A customer who signs up cannot sign in before opening the emailed link, unless they came with a Google account whose address Google vouches for ([ADR 0057](decisions/0057-google-sign-in-through-our-own-client.md)); `User` marks an account created any other way as active ([ADR 0055](decisions/0055-account-activation-by-email.md)). `MAIL_MAILER=gmail` in `backend/.env` sends real emails; setup and failed jobs are in [Emails](backend/README.md#emails). E2E stacks keep emails as files: read them with `waitForEmail` from `frontend/tests/support/capturedEmails.mjs`.

Start `php artisan serve` only through `tools/dev/php-server.mjs` (or `node tools/dev/serve-backend.mjs`): it loads `backend/php/uploads.ini` through `PHP_INI_SCAN_DIR`, which `php -d` flags cannot reach, and refuses to start when PHP's limits are below the app's upload rules. A test fails on any other place that starts it. CI's servers are the E2E stacks', which start through the same part, so keep the limits in `uploads.ini` only. Never commit owner photos, index snapshots, or `visual-search:live-round` reports; see the [backend README](backend/README.md#visual-search-with-real-photos).

## Checks

Both staff apps' unit tests render QR labels and use Poppler's `pdftotext` to check the printed content. Install it as shown in the frontend CI job and run the tests from the app directory so each app uses its own renderer and fonts.

Backend PHP formatting follows Pint's default Laravel preset; see [backend checks](backend/README.md#tests) for the formatting workflow. Keep check commands authoritative in Composer and CI. In a new clone, enable both [Git hooks](https://git-scm.com/docs/githooks) with `git config core.hooksPath tools/git-hooks`. Pre-commit checks staged files and pre-push checks live E2E evidence.

Use the matching jobs in [the CI workflow](.github/workflows/ci.yml) for check commands and dependencies. After changing `tools/dev/`, the PHP upload limits or how a stack starts PHP, run the CI `dev-tools` job's tests. Run the QA pass once, at the end of a task before its PR. On the laptop it covers the changed screens and flows, including dependent apps when shared behavior changes, plus the live checks; the full suites run once, as the PR's required CI checks ([ADR 0027](decisions/0027-live-model-e2e-evidence.md)). Do not run a full suite on the laptop before a push; that run belongs to the release PR. While iterating (prototype rounds, owner edits, fix-ups), run lint and build only. Keep each app's `.e2e/cache/` between runs. E2E runs never retry (`retries: 0` in the Admin-panel and customer-guest configs, `--retries 0` in the store-manager runner and standalone CI step): a stack seeds once per run, so a retry meets the rows its first attempt changed and reports a later, different error. Fix the first failure rather than rerunning. CI runs each suite in parts on several machines, and the files of a part change over time ([`frontend/e2e-parts.mjs`](frontend/e2e-parts.mjs)). So each Admin and customer test file must pass alone on a fresh database, whatever other files left behind. For a new or updated agent recording, rerun the test with `--strict-cache` and verify a replay hit with zero model calls in the report; that proves the recording replays, not that the feature works ([ADR 0027](decisions/0027-live-model-e2e-evidence.md)). Use the [project e2e skill](.agents/skills/e2e/SKILL.md) for the pinned CLI. Before running store-manager E2E tests, install the dependencies listed in [its README](frontend/store-manager-dashboard/README.md), then run each changed test file in its own command. The full suite runs only through the [isolated runner](frontend/store-manager-dashboard/README.md#end-to-end-tests), which selects the CI and live suites separately and isolates credential revocation from saved-session consumers. Do not substitute one monolithic run: the shared login throttle and password-mutating security test invalidate that boundary.

Each app's e2e config starts the whole stack itself, including a seeded SQLite database, PHP and Vite on free ports; start nothing by hand. The stack behaviour all three apps share (database reset, cache folder, backend and Reverb start, readiness waits, shutdown) lives in `frontend/e2e-stack.mjs`; each app's `scripts/e2e-stack.js` keeps only its stand-ins, seeders and Vite servers, so change shared behaviour there once. Set `E2E_DATABASE_PATH` to a fresh, nonexistent file for isolated or concurrent runs; the stack refuses to replace that explicit path. Without it, the app-specific default fixture is recreated. The customer preview and built-gateway options are documented in `frontend/customer-guest/README.md`.

Start each E2E Vite dev server through `listenVite(stack, server)` from `frontend/e2e-stack.mjs`. It registers cleanup before listening and waits for pending dependency scans before closing, including when a port is already taken.

Both staff stacks serve the storefront for the links on staff login. Install dependencies in `frontend/customer-guest/` before starting either stack, including standalone Admin.

For staff report timestamp checks, set `E2E_BROWSER_TIMEZONE=UTC` on the Admin and manager E2E commands to exercise browsers outside the site timezone. This changes only the test browser. Run the manager daily intake and financial report files in separate stacks because the intake test signs out its saved manager session.

For customer address changes, run the country E2E files with each `E2E_BROWSER_TIMEZONE` used in the customer CI job. The device timezone suggests a country only on new addresses. Refresh the shared country list through [ADR 0050](decisions/0050-address-country-codes.md).

The store-manager dashboard installs a version-checked ZXing patch during npm postinstall, which requires Git. If install scripts were disabled, explicitly apply and verify the patch before running the app or tests; see [the patch notes](frontend/store-manager-dashboard/patches/README.md) and the package scripts.

The E2E stacks share an isolated file cache between PHP and Reverb under `<E2E_DATABASE_PATH>.cache`, with an absolute path overriding inherited cache settings. Preserve this directory alongside the test database. Do not switch Reverb to process-local array cache or the business SQLite cache: its restart polling must share cache state without contending with business transactions. Run the affected app's `test:reverb-lifecycle` script after changing stack cache or Reverb startup behavior; it exercises the real processes under an exclusive SQLite lock on Linux.

## Git

- `main` is production only. `sandbox` is the integration branch; create task branches from it.

## Code

- Browser API code uses relative paths through the same-origin gateway or Vite proxy; follow [ADR 0014](decisions/0014-scoped-browser-sessions.md) for separate customer/staff cookie and CSRF sessions. Keep session credentials out of `localStorage` and `sessionStorage`; nonsecret preferences and broadcast keys may use browser storage. Device-scanner personal access tokens remain separate credentials.
- Every request of customers and staff that can write takes SQLite's write lock before its first read, a new route too, so everybody else waits until it commits (SQLite only). Keep it under 500 ms, and do not let it wait for the network before the commit: queue it or use `DB::afterCommit` (every backend test fails on a call it notices inside a transaction, `tests/TestCase.php`). A new customer route needs a case in `CustomerWritesOnSqliteTest`. A new route that cannot take the lock needs its exception, with the reason, in `BootstrapPortalSession` and in that test or `StaffWritesOnSqliteTest`. A page that also saves something belongs in `PAGES_THAT_WRITE` ([ADR 0054](decisions/0054-store-emails-through-gmail.md)).
- In a queued job, put every write in a `DB::transaction`, a single `update` too: only the worker's transactions wait without making the late write of a page fail. Keep that transaction to a few milliseconds, with no network call in it: while it lasts nobody else can even read ([ADR 0060](decisions/0060-restorations-one-line-in-the-queue.md)).
- A new route needs a line in `backend/app/ApiDocs/contents.php`; a test fails without it. Check its fields in a form request (`app/Http/Requests/`) and answer a record through a resource (`app/Http/Resources/`): the [API reference page](backend/README.md#api-reference-page) is made from them, and its tests name what they cannot read ([ADR 0063](decisions/0063-api-reference-made-from-the-code.md)).
- Code that exists only because of SQLite carries the words `SQLite only`, so that one search finds it before the move to PostgreSQL.
- Show digits 0-9 only, in both languages and even where an approved prototype shows ٠-٩ ([ADR 0037](decisions/0037-western-digits.md)). Format through the app's formatter (`toLatinNum`, `formatNumber`, `formatCurrency`) or its Arabic locale constant ending in `-u-nu-latn`; `frontend/tests/western-digits.test.mjs` guards the source.
- On staff screens take money from `formatCurrency` (`frontend/shared/staffCurrency.mjs`), a number with its noun from `countWords.mjs`, and dates and times from `staffDateTime.mjs`: day first, 12-hour clock, the store's time zone ([ADR 0037](decisions/0037-western-digits.md)). In PHP sentences for staff use `App\Support\StaffText`.
- A restoration request is a custom order with a mark ([ADR 0061](decisions/0061-a-restoration-request-is-a-marked-custom-order.md)). Name a request by `SpecialOrder::kind()` in PHP and `requestKind()` (`frontend/shared/specialRequests/requestsModel.js`) on staff screens, never by its `type`.
- Write a staff notification only through `SystemNotification::record()`. Add its kind to `StaffNotificationKind` and its English sentence to `frontend/shared/staffNotificationText.mjs`; a test fails when one is missing. The title says what it is, with its number, and the text adds only what the title does not say.
- Staff pages share these pieces in `frontend/shared/`; use them instead of a page's own version. `unsavedChanges.js` with `data-edited` on the form asks before typed text is lost, also on a reload or a closed tab (what is not typed text, such as a paid marketing scene, names itself in `data-edited-kind`), `focusFirstInvalid.mjs` moves to the first wrong field, `useTabKeys.js` and `tabLook.module.css` give tab bars and filter chips their keys and look (`reports/ReportTabs.jsx` for report tabs), `ui/PageActions.jsx` puts a page's buttons, place and date at the end of its first row (`end` of `ui/Tabs.jsx`, `TabActions` in a page of `ui/PageTabs.jsx`, or the row of the search), because the top bar holds only the page's name, the search, the bell and the account, `radioGroupKeys.js` gives the keys of radio buttons drawn as cards, `moneyAmount.mjs` reads a typed amount, `useReplyDrafts.js` keeps an unsent reply with its own conversation, `LoadFailure.jsx` shows a failed load, `ui/Modal.jsx` with `variant="sheet"` (`Dialog sheet` in `staff-orders/`) and `ui/RecordNav.jsx` open a record beside its list, with its id in the address through `useQueryChange.js` so Back closes it, `onOpen` of `ui/DataTable.jsx` (`pressedRow.mjs` for any other list) opens a record from every place of its row, `ui/PickField.jsx` gives a long choice a search, `ui/EmptyList.jsx` says why a list is empty and gives the way on, `changeWords.mjs` writes a change against an earlier period, `stockLevel.mjs` says when stock is low, `answer` in `ui/controls.module.css` is the look of one of a few answers about a piece (a button with `aria-pressed`, or a label around a radio), `ui/Hint.jsx` keeps an explanation behind an "i", `ui/ActionMenu.jsx` (the ⋮) holds what is done to a row now and then, such as edit, stop and delete, while a switch turns something on and off all day and the next step of a piece of work is a button with words, `StopSellingQuestion.jsx` asks before a whole store stops selling online, `useRowPages.js` with `ui/ShowMore.jsx` loads a long list a page at a time (the server's `page` has `remaining` and `next_cursor`, and goes on after the last row), `useFocusBack.js` gives a closed panel's focus back to its row and `returnFocus` (`focusWasLost.js`) gives it back when a pressed button went with the answer, `staffProfile/ProfilePage.jsx` is the profile of all three roles, and the class `growing-note` (`base.css`) makes a short note or reason one line that grows with its text, without a handle. Charts are Recharts and stay in `reports/`, which loads with the reports page only; what they draw comes from the report's `overview`, never from a sum in the browser. Tests answer the unsaved-text question through `frontend/tests/support/unsavedText.mjs`, and work on requests, coupons and reviews through `requestsPage.mjs`, `couponsPage.mjs` and `reviewsPage.mjs` beside it.
- The quick search of both staff apps (Ctrl+K) takes its kinds, matches and links from `frontend/shared/staffShell/quickSearch.mjs`. A new kind reads its list from an endpoint that the role already has, in the `search` that `App.jsx` gives the staff shell. Every count on a home comes from the server's `workbench.counts`, never from the length of a list ([dashboard API](docs/api.md#get-admindashboard)). A photo beside a row is `frontend/shared/ui/Thumb.jsx`. A Base UI part that is first imported in a lazy piece also goes into `optimizeDeps.include` of both apps' Vite configuration; without it the first opening in development fails with "Invalid hook call".
- The store's name on a screen is "Damascene Art" in both languages. Take the name and the mark from `frontend/shared/storeBrand.mjs` and `StoreBrand.jsx`. Rules that both staff apps need globally go in `frontend/shared/base.css`; their font comes from `frontend/shared/fonts/`.
- Take every colour from `frontend/shared/palette.css`, in light and dark ([ADR 0053](decisions/0053-one-palette-light-and-dark.md), [ADR 0065](decisions/0065-the-staff-panels-look-on-base-ui.md) for the staff panels' look and parts); never write a raw colour or a second dark palette in a page. A solid red button uses `--color-danger-fill`, not `--color-red`. Staff screens have no text under 12px.
- Align short values, lists and columns with the interface. Isolate values in `<bdi>` (`dir="ltr"` for fixed LTR values). Use `dir="auto"` for paragraphs and free-text fields, and `dir="ltr"` for fixed LTR fields: typed emails, passwords and phones start on the left in Arabic too ([ADR 0039](decisions/0039-user-text-direction.md)).
- In the storefront, a card, menu entry, breadcrumb or link in a text that opens a page is a real link: use `components/PageLink.jsx`, so a new tab and the keyboard work. A form with steps on one address uses `pages/customOrder/useStepHistory.js`, so Back goes one step back. E2E tests find a toast through `tests/support/toast.ts`.
- Every password field has the eye that shows what was typed, hidden by default, at the right end of the field. The storefront's `InputField` adds it to `type="password"` by itself.

## Approved UI designs

- Before starting or resuming UI implementation, review, or integration, read the spec and issue bodies, comments, attachments, and linked design decisions. Follow their approved prototypes and mockups; the most recent explicit approval supersedes earlier variants. Record each affected page's reference URL/path, variant, and commit when available.
- A ticket that designs a new page or changes a page's design needs an approved prototype before implementation; follow [when a prototype is required](docs/agents/approved-ui.md#when-a-prototype-is-required).
- Build from the approved design. Complete unspecified details using the existing page and component patterns. A different visual direction requires the owner's explicit approval.
- When the approved design is a prototype branch, port its code; never redraw it:
  - Copy the prototype's components, markup and CSS from the pinned commit into the app. Replace only the data layer with the real API and hooks. Never rebuild the page from a description, a screenshot or memory.
  - Keep only the additions that a later owner decision or ADR made, placed in the approved layout.
  - Before reporting, diff the ported components against the prototype files and list each remaining difference with the decision that justifies it. A difference without one is a bug: remove it.
  - Small "polish later" differences on a ported page mean the page was not ported. Port it instead of deferring them.
- Include the exact design references and these constraints in delegated implementation and review briefs; children on any provider read only this file and their brief. Apply the same checks when taking over previous work; an earlier completion report or passing tests does not establish design fidelity.
- Before declaring UI work complete, compare the rendered result with its approved reference for the affected layout, content and interactions. Capture the few states the change affects most (about 4–6 images) and list the other viewport/language/theme states as unverified. Record the comparison evidence and any deviations alongside functional test results. Source inspection or passing E2E tests alone is insufficient to claim visual fidelity.
- Keep checks and repairs within the assigned spec. Record design gaps owned by other specs for handoff, preserving their implementation. Missing references, unresolved deviations, or unperformed visual comparisons must remain explicit in completion and merge reports; do not claim full conformity or close the affected acceptance item without evidence.

## QA

- For UI tickets and PRs with an approved prototype, follow the [approved prototype workflow](docs/agents/approved-ui.md) when writing the ticket, implementing the flow, or reviewing the PR.
- Run e2e steps that need a live model (`agent.assert`, `agent.waitFor`, `agent.extract`, new or stale `agent.act` steps) on my Linux laptop, where the ChatGPT Plus login lives. Use `agent.assert` for judgments a locator cannot express, and before every release PR from `sandbox` to `main`, run each suite with `--no-cache` and feature-scoped `e2e explore` with real-size inputs on the laptop ([ADR 0027](decisions/0027-live-model-e2e-evidence.md)). Every report states the live agent steps and model calls.
- Before every release PR from `sandbox` to `main`, also run `npm run live:ai` on the laptop. It starts the stack on an isolated copy of the owner-photo dataset, runs `frontend/customer-guest/tests-live/` against the real AI services, and writes one report in the round folder outside the repository ([ADR 0030](decisions/0030-live-ai-round-isolated-dataset.md)). A round spends paid scene generations (the count is in the ADR); ask the owner before running it. `npm run live:ai -- --serve` keeps the stack up for writing those tests. Keep `browser.route` and stand-ins out of `tests-live/`, and tag each test there with the `case:` ids from `tools/dev/live/report.mjs` that it covers.
- For every app with changes under its `src/`, include at least one `agent.assert` in a `live-model` test covering the changed screen. Show the assertion red then green. Commit first, then run the [final laptop checks](README.md#before-pushing-a-frontend-change) on that clean commit and pass the gate before pushing. Zero model events for any changed app blocks the push. Paste the gate output and the screen-specific evidence in the PR. Only the owner can approve a branch-specific exception. Include the approved reason in the PR.
- Tag every test that needs live judgment `live-model`. CI excludes this tag. Use that exclusion only for model-free runs. For manager live checks use [the separate laptop suite](frontend/store-manager-dashboard/README.md#laptop-live-tests) in addition to replaying the changed test files. If a model call fails with `fetch failed` or a connect timeout while `curl` reaches the host, run with `NODE_OPTIONS=--network-family-autoselection-attempt-timeout=3000`.
- An upload test sends files at the largest size the server rule accepts, generated at run time with `frontend/tests/support/realSizePhoto.mjs`; never commit large fixtures. A test file that makes them registers `afterEach(removeRealSizePhotos)` so its photos leave the shared `/tmp` tmpfs; `node --test frontend/tests/real-size-photo.test.mjs` checks every caller.
- Keep placeholders, never real values, in tracked `.env.example` templates.
- When configuring CI for TesterArmy e2e, run feature-scoped `e2e explore` after successful checks and preview readiness once CI has a model (until then it runs on my Linux laptop, per ADR 0027), with an explicit timeout and supported exploration limits. Save findings/artifacts, review evidence, and turn confirmed bugs into regression tests. Persist regular-test replay caches separately; allow cache writes only from trusted CI runs.

## Project documentation

- This file is the repository's agent instructions file (there is no `CLAUDE.md`): update it when changes affect agent workflows, non-obvious setup requirements, or conventions.
- Number decision records in order (`decisions/0001-...md`).

## Agent skills

- For React-related implementation, changes, refactors, debugging, or reviews, read and apply `vercel-react-best-practices` before starting. It complements the recorded Impeccable design workflow.

### Graphify lifecycle

Before feature work, worktree setup, graph-backed exploration, or post-merge
verification, follow [the Graphify workflow](docs/agents/graphify.md).
The agent owns initialization, watcher startup/shutdown, and freshness checks.
Start watchers through the project launcher documented there.
Confirm startup output and actual watcher exit using that workflow's managed-terminal guidance.

### Issue tracker

Issues and specs live in GitHub Issues (`ASalloum1/Damascene-Art`).
Before ticket operations, read `docs/agents/issue-tracker.md`.

### Triage labels

Use the canonical triage labels. Before triaging issues or changing
their readiness, read `docs/agents/triage-labels.md`.

### Domain docs

Single-context: root `GLOSSARY.md` and shared ADRs in `decisions/`.
Before codebase exploration or domain and architecture work,
read `docs/agents/domain.md`.
When the owner settles a term, rule, or decision during a run, load
`domain-modeling` and record it as that file's
[Record decisions during a run](docs/agents/domain.md#record-decisions-during-a-run)
describes, before opening the PR.
