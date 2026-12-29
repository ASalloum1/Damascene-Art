# Damascene Art backend

Laravel 13 API that serves the customer site, the admin panel, and the physical store-manager and online-manager dashboards. Authentication uses Laravel Sanctum tokens, and the default database is SQLite.

## Requirements

- PHP 8.4 or newer, such as 8.5. `composer.json` requires `^8.4`, which matches the Symfony 8 packages pinned in `composer.lock`.
- PHP's `gd` extension with JPEG, PNG and WebP, and `exif`: they turn and shrink the photos that customers send for a restoration ([ADR 0060](../decisions/0060-restorations-one-line-in-the-queue.md)).
- Composer

## Setup

```bash
composer install
test -f .env || cp .env.example .env
grep -Eq '^APP_KEY=base64:.+' .env || php artisan key:generate
touch database/database.sqlite
php artisan migrate --seed
node ../tools/dev/serve-backend.mjs   # http://127.0.0.1:8000, serving storage/app/public at /storage
```

`npm run dev` at the repository root does all of this and starts every other part too; see the [root README](../README.md#the-whole-application-with-one-command).

`migrate` creates the central warehouse and online store system locations with empty location balances; it does not convert legacy `products.amount` values into location stock. The production start approved for [#64](https://github.com/ASalloum1/Damascene-Art/issues/64) has no opening inventory import: earlier app stock and orders were experimental, and actual goods enter through approved intake. [#67](https://github.com/ASalloum1/Damascene-Art/issues/67) was closed as not required, so there is no historical order attribution migration.

`migrate --seed` also loads local demo data: an admin, two physical store managers, customers, a catalog, and coupons. The catalog's product images are synthetic placeholders from `database/seeders/catalog-images/`, copied into `storage/app/public` when missing. The demo accounts are listed in `database/seeders/UserRoleSeeder.php`; all use the password `password123`. They are for local development only, and demo quantities are not production opening balances. Admins create online-manager accounts through user management; `DatabaseSeeder` does not create one. E2E stack scripts seed stock fixtures with `E2EOnlineInventorySeeder`; only the store-manager dashboard E2E stack creates the online-manager login with `E2EOnlineManagerSeeder`. Neither fixture seeder is part of normal application seeding.

The tidy shop for the graduation defense is separate from this data: `php artisan demo:build` makes it in a database of its own. See [the demo shop](../docs/demo-shop.md).

The optional AI gateway in `ai-services/serve_all.py` listens on port 8100, so it runs beside Laravel on 8000. The API calls the AI services directly on ports 18001 to 18004. Browser requests remain relative to the app origin through the Vite proxy.

PHP's default upload limits (2 MB per file, 8 MB per request) reject the 10 MB photos that visual search and the scene editor accept, and full product forms (five images of 5 MB each). `php/uploads.ini` raises them. `php -d` flags do not reach the server process that `artisan serve` starts, so `tools/dev/php-server.mjs` loads `php/uploads.ini` through PHP's scan directory (`PHP_INI_SCAN_DIR`), checks the effective limits with PHP itself, and refuses to start when they are lower. It is the only place that starts `php artisan serve`: `node ../tools/dev/serve-backend.mjs`, `composer dev`, `npm run dev` and the three E2E stacks all go through it, and `tools/dev/tests/artisan-serve-sites.test.mjs` fails on any other. CI's servers are the E2E stacks', so the workflow keeps no copy of the limits.

The same part lets the server answer several requests at once, so pages open while the assistant writes or a photo is searched. `SERVER_WORKERS` there is the number; `PHP_CLI_SERVER_WORKERS` in `.env` or in the shell sets another one, and 1 makes requests wait for each other. The E2E stacks always use 1.

### Visual search with real photos

Set `VISUAL_SEARCH_SERVICE_URL` and the shared `VISUAL_SEARCH_API_KEY` (see `.env.example` and `ai-services/visual-search/.env.example`), then:

```bash
# Products and galleries from a photo folder (one subfolder per category); never commit the photos.
php artisan products:import-owner-photos "/path/to/photos" --dry-run
php artisan products:import-owner-photos "/path/to/photos" --exclude="Category/Product 1/held-out.jpg" --exclude="Category/loose.jpg"
# `npm run dev` runs this once when the photo search is up, and a server every minute. It also sends photos that the index has lost.
php artisan product-images:sync-visual-search --limit=1000   # repeat until no work is pending

# Measure the #93 criteria through POST /api/visual-search; --raw adds unfiltered service scores
# for calibrating VISUAL_SEARCH_MIN_SCORE. The output folder must be outside the repository.
php artisan visual-search:live-round manifest.json /path/outside/repo --base-url=http://127.0.0.1:8000 --raw
```

The import creates each product through `BackofficeService::createProduct` (catalog-wide categories named after folders, with placeholder `--price=100` and `--quantity=10`). The quantity is legacy stock with no location, so the products sell online ([ADR 0043](../decisions/0043-catalog-wide-categories-stock-location.md)), so photos take the normal gallery path and the visual-search outbox. Photos above 5 MB are shrunk to an upright JPEG with ImageMagick (`magick` or `convert` must be installed). Each `--exclude` is a path relative to the folder (or a path suffix) and must match exactly one photo; `--dry-run` lists what it excludes. The manifest lists `{"queries": [{"query": "photo.jpg", "expected": "product name" | "none", "case": "exact" | "other_photo"}]}`, with paths relative to the manifest.

### Realtime (Laravel Reverb)

Live internal messaging, customer support inbox updates, header notifications, and paired-phone POS scans use `BROADCAST_CONNECTION=reverb` ([ADR 0015](../decisions/0015-realtime-reverb-broadcasting.md), [ADR 0016](../decisions/0016-phone-scanner-draft-and-readiness.md)). For real-time delivery in local development, start Reverb alongside Laravel (`npm run dev` starts it for you):

```bash
php artisan reverb:start --host=127.0.0.1 --port=8080
```

- **Matching keys:** `REVERB_APP_KEY` in `backend/.env` (default `damascene-local-key` in `.env.example`) must match `VITE_REVERB_APP_KEY` in the frontend apps (defaults to `damascene-local-key`).
- **Local WebSocket proxy:** `frontend/dev-gateway.mjs` and `frontend/vite-backend-proxy.mjs` proxy `/app` WebSocket traffic to `REVERB_ORIGIN` (default `http://127.0.0.1:8080`). Override `REVERB_ORIGIN` if you run Reverb on a different host or port.
- **Production:** Run `php artisan reverb:start` under a process supervisor, configure unique `REVERB_APP_ID`/`REVERB_APP_KEY`/`REVERB_APP_SECRET`, set `REVERB_SCHEME=https` when behind TLS, and configure the reverse proxy to forward `/app` WebSocket upgrades to Reverb. Without Reverb running, REST messaging still persists and loads, but live updates remain unavailable.

The frontend E2E stacks use a per-database file-cache directory shared by PHP and Reverb. `CACHE_FILE_PATH` overrides both the file store's data and lock paths; without it, their existing storage paths remain unchanged. This keeps Reverb's periodic restart-cache reads independent of locked business SQLite transactions while preserving cross-process cache and login-throttle state. Queue configuration is unchanged.

### Product search

`GET /api/customers/search` asks the search engine for the products that the typed words name, and reads the database when there is no engine or it does not answer ([ADR 0062](../decisions/0062-product-search-with-meilisearch.md)). Install it with `npm run search:install` at the repository root. `MEILISEARCH_URL` and `MEILISEARCH_KEY` are in `backend/.env`; an empty key turns it off.

The index follows every save by itself, through the queue worker. Two commands are for the rest:

```bash
php artisan products:sync-search                  # send what differs, for example after db:seed
php artisan products:sync-search --from-scratch   # delete the index and build it again
```

On a server the scheduler runs the first one every hour. Words that customers use for the same product («شنطة», «شنتة») are in `config/product_search.php`; run the first command after changing them.

### Emails

Every email extends `App\Mail\StoreMail` and leaves through the queue ([ADR 0054](../decisions/0054-store-emails-through-gmail.md)). `MAIL_MAILER` in `backend/.env` decides where it goes:

- `log` (default): the whole email is written to `storage/logs/laravel.log`. Nothing is sent.
- `gmail`: real emails from the store's Gmail account. Addresses reserved for tests, such as the demo accounts' `example.com`, still get nothing.

`npm run doctor` says which one is active and names any missing setting.

**Set up Gmail once.**

1. Turn on [2-Step Verification](https://support.google.com/accounts/answer/185839) for the store's Google account. App passwords need it.
2. Create an [app password](https://myaccount.google.com/apppasswords). Google shows it once ([help](https://support.google.com/accounts/answer/185833)).
3. Put both values in `~/.config/damascene-art/gmail.env` (another file through `DAMASCENE_GMAIL_SECRETS_FILE`), readable only by you (`chmod 600`). Write the password without spaces:

   ```
   GMAIL_ADDRESS=
   GMAIL_APP_PASSWORD=
   ```

4. Run `npm run secrets:sync` in each checkout that should be able to send.

**Turn sending on or off.** Set `MAIL_MAILER=gmail` or `MAIL_MAILER=log` in `backend/.env`, then restart `npm run dev`. Emails still waiting in the queue follow the new setting: after a change to `log` they are written to the local log and count as sent, so they never reach the customer, even when Gmail is turned on again. If someone changes the Google account's password, Google revokes its app passwords: create a new one and repeat steps 3 and 4. A personal account can send [500 emails a day](https://support.google.com/mail/answer/22839).

**When an email fails.** The queue worker tries it again for hours (`RETRY_AFTER` in `App\Mail\StoreMail`), so a lost connection repairs itself. Each failed attempt writes one `EmailNotSent` line to the log with the email type, the record and the error code, without the address (code 535 is a refused login). After the last attempt the job stays in `failed_jobs`:

```bash
php artisan queue:failed          # list them
php artisan queue:retry all       # send them again; this also retries other kinds of failed job
php artisan queue:retry <id>      # or one of them
```

To start a worker by hand, use `php artisan queue:listen --tries=1 --timeout=0`, as `npm run dev` does. A `queue:work` that keeps running ends when a job takes longer than its `$timeout`, and waiting for a customer's scene counts ([ADR 0060](../decisions/0060-restorations-one-line-in-the-queue.md)), so something would have to start it again.

Queued emails are encrypted with `APP_KEY`, so changing the key makes the waiting ones unreadable.

**See an email in a browser** without sending it (here the invoice of order 12):

```bash
php artisan tinker --execute='file_put_contents("/tmp/email.html", (new App\Mail\OrderInvoiceMail(App\Models\Cart::find(12)))->render());'
```

**Links in emails** open `STOREFRONT_URL`, or `APP_URL` when it is empty.

### Restorations

A customer's photo of a broken mosaic box waits in one line for the restoration service ([ADR 0060](../decisions/0060-restorations-one-line-in-the-queue.md), [API](../docs/api.md#restorations)). It needs three things:

- the service, with the same `MOSAIC_SERVICE_API_KEY` on both sides ([its README](../ai-services/mosaic-restore/README.md)). While it is down, new pictures end as `failed` and their owners can repeat them;
- the queue worker, the same one that sends emails. Without it every picture stays `queued`;
- on a server, Laravel's scheduler. It runs `php artisan restorations:tidy`, which starts the line again if it stopped and deletes picture folders older than an hour that belong to no restoration and no request, as a crash leaves them. `npm run dev` runs no scheduler: it runs the command once at each start, and later the line starts again when an owner opens a waiting picture. To run it by hand: `cd backend && php artisan restorations:tidy`.

The pictures are under `storage/app/private/`: the attempts' in `restorations/`, and the copies that belong to requests in `restoration-requests/`. They are customers' private photos: never copy them out or commit them.

### Sign in with Google

«الدخول عبر Google» shows on the customer's sign-in and register pages when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are both set in `backend/.env` ([ADR 0057](../decisions/0057-google-sign-in-through-our-own-client.md)). Without them the site works as before. `npm run doctor` says which one is missing.

**Set it up once.** The words in bold are the ones on Google's screens (its help pages, read on 2026-12-23). [ADR 0057](../decisions/0057-google-sign-in-through-our-own-client.md#the-project-at-google) has the reasons for the choices.

1. **Open the console.** Sign in to the [Google Cloud console](https://console.cloud.google.com/) with the store's Google account. It must have [2-Step Verification](https://docs.cloud.google.com/docs/authentication/mfa-requirement), as for [Gmail](#emails).
2. **Create a project.** On [**Create a Project**](https://console.cloud.google.com/projectcreate), type a **Project Name** and press **Create** ([help](https://developers.google.com/workspace/guides/create-project)). It is ready after a few minutes. Check in each step below that this project is the selected one.
3. **Register the site.** Open [**Google Auth platform**](https://console.developers.google.com/auth/overview) and press **Get started** ([help](https://developers.google.com/workspace/guides/configure-oauth-consent#configure_oauth_consent)):
   - **App Information:** the **App name** is `Damascene Art`. The **User support email** is one that customers may see.
   - **Audience:** **External**. Never choose **Personal**, which Google also offers as a quick setup: only the account that created the project could then sign in, and it cannot be changed later.
   - **Contact Information:** an address that somebody reads. Google writes there about the project.
   - **Finish:** agree to the **Google API Services: User Data Policy**, then **Continue** and **Create**.
4. **Leave it in Testing.** On [**Audience**](https://console.developers.google.com/auth/audience), the **Publishing status** stays **Testing**. Do not press **Publish app**. Nobody has to be added under **Test users**: with the scopes of step 5, [any Google account can sign in](https://support.google.com/cloud/answer/15549945#publishing-status-testing).
5. **Name what the site asks for.** On [**Data Access**](https://console.developers.google.com/auth/scopes), press **Add or remove scopes**, select these three, press **Update**, then **Save** ([help](https://support.google.com/cloud/answer/15549135)):

   ```
   openid
   https://www.googleapis.com/auth/userinfo.email
   https://www.googleapis.com/auth/userinfo.profile
   ```

   They are the name, the email and the picture. Any other scope ends the rule of step 4.
6. **Create the client.** On [**Clients**](https://console.developers.google.com/auth/clients), press **Create client** ([help](https://support.google.com/cloud/answer/15549257)):
   - **Application type:** **Web application**. The **Name** shows only in the console.
   - **Authorized JavaScript origins:** none.
   - **Authorized redirect URIs:** press **Add URI** for each of these, exactly as written:

     ```
     http://localhost:5173/login/google
     http://127.0.0.1:5173/login/google
     ```

     The site sends customers back to one address only: `STOREFRONT_URL`, or `APP_URL` when that is empty, followed by `/login/google`. The second line is for a checkout whose setting names `127.0.0.1`.
   - Press **Create**.
7. **Store the two values before you close the window.** Google shows the **Client secret** only now, and later just its last four characters. Put both in `~/.config/damascene-art/google.env` (another file through `DAMASCENE_GOOGLE_SECRETS_FILE`), readable only by you (`chmod 600`):

   ```
   GOOGLE_CLIENT_ID=
   GOOGLE_CLIENT_SECRET=
   ```

   They belong in no other place: not in the repository, an issue or a chat. If you pressed **Download JSON**, delete that file afterwards.
8. **Turn the button on.** Run `npm run secrets:sync` in each checkout that should offer it, then restart `npm run dev`. `npm run doctor` says "Google sign-in is set up".
9. **Try it** at `http://localhost:5173/login`, with a Google account that is not the store's. That proves that other people can sign in.

**When Google shows an error instead of sending the customer back:**

| Google's error | What to do |
| --- | --- |
| `redirect_uri_mismatch` | The address of step 6 is missing or written differently. A change there can take five minutes to a few hours. |
| `client_user_mismatch` | The project is **Personal**. Create a new one from step 2. |
| `deleted_client` | The client was deleted. Google does that after six months without use, and writes to the contact address 30 days before. [Restore it](https://support.google.com/cloud/answer/15549257#unused-client-deletion) within 30 days, or repeat steps 6 to 8. |

**When the client secret is lost or leaked,** replace it ([help](https://support.google.com/cloud/answer/15549257#rotating-secrets)). The client ID stays, and so do the customers' accounts.

1. On [**Clients**](https://console.developers.google.com/auth/clients), open the client and press **Add Secret**. A client holds two at most, so delete a disabled one first if it already has two.
2. Put the new secret in `google.env` and repeat step 8 in every checkout that has the old one.
3. Sign in once with Google.
4. Press **Disable** beside the old secret, then delete it. Until then the old one still works, so do this at once after a leak.

Open the site at the address in that setting. At another one, such as `127.0.0.1` instead of `localhost`, the button shows a link to the right address.

**On a production server,** add its own `https` address with `/login/google` in step 6, after its domain under **Authorized domains** on [**Branding**](https://support.google.com/cloud/answer/15549049#authorized-domains). Leave the query of `/login/google` out of the web server's access log, and out of the `Referer` it logs (the ADR says why).

**Tests never reach Google.** `phpunit.xml` empties both keys, and each test that needs them sets its own. The customer app's E2E stack starts `frontend/customer-guest/scripts/google-stand-in.js`, whose accounts decide how Google answers, and points `GOOGLE_TEST_SERVER` at it. That setting counts only when `APP_ENV` is `testing` or `e2e`. The other stacks empty the keys.

## Tests

PHP formatting follows Pint's default Laravel preset. Check the entire backend without changing files:

```bash
composer lint
```

Apply formatting locally with `vendor/bin/pint`, then rerun the check. CI runs the same Composer lint command before the backend tests. Keep formatting changes separate from behavioral changes where possible.

```bash
php artisan test
```

Tests run against an in-memory SQLite database (see `phpunit.xml`), so they need no developer database or migration. Laravel still boots application configuration, so provide `backend/.env` and a non-empty `APP_KEY` before running tests; the setup commands above create the file only when missing and generate a key only when empty. [TESTING.md](TESTING.md) describes the unit, API, and whole-system test layers.

The product search is tested against a stand-in for its engine. `npm run test:search` at the repository root runs the same shop through the real one; run it after changing `app/Services/search/`, `config/product_search.php` or the engine's version.

## Layout

| Path | What it holds |
| --- | --- |
| `routes/Api.php` | Mounts the route groups: `/api/admin`, `/api/customers`, `/api/store-manager`, `/api/online-manager` |
| `routes/Admin.php`, `routes/Customers.php`, `routes/StoreManager.php`, `routes/OnlineManager.php` | Routes for each actor; online-manager access requires an account assigned to the unique Online store |
| `app/Http/Controllers/` | Controllers, grouped by actor |
| `app/Http/Requests/` | The fields each route takes, with their rules |
| `app/Http/Resources/` | The fields each route answers with, one class for each kind of record |
| `app/Services/` | Business logic, grouped by actor plus `shared` and `backoffice` |
| `app/Support/` | Helpers such as the API presenter |
| `database/migrations/`, `database/seeders/` | Schema and demo data |
| `erd.txt` | Generated entity-relationship diagram (Graphviz DOT) |

## API reference

[docs/api.md](../docs/api.md) explains the rules of each endpoint, with request and response examples.

### API reference page

`/docs/api` on the backend's own port, such as `http://127.0.0.1:8000/docs/api`, lists every route by role and topic, with who may call it, its fields, answers and refusals. It is made from the code (`app/ApiDocs/`, with [Scramble](https://scramble.dedoc.co/)), so it changes with it ([ADR 0063](../decisions/0063-api-reference-made-from-the-code.md)). The first opening after a change to the code takes about 15 seconds. The page works without internet. It opens only when `APP_ENV` is `local`; anywhere else, and with no `APP_ENV`, the page and its file answer `404`.

Write the OpenAPI file, and print the number of routes for each role and topic:

```bash
php artisan api-docs:export storage/app/openapi.json --counts
```

`ApiReferenceTest` checks the file against the official OpenAPI 3.1 schema. To check it with a second tool, which needs internet:

```bash
npx --yes @redocly/cli@2.99.0 lint storage/app/openapi.json
```

- **A new route** needs one line in `app/ApiDocs/contents.php`, under the role that calls it; `ApiReferenceTest` fails without it.
- **A field that is needed only in some cases** says so itself when the rule names the case (`required_if:type,custom`). When the case is written in PHP, a PHPDoc comment above the rule says it.
- **A check written as a function** needs a PHPDoc comment on the function that says what it wants. A rule that `app/ApiDocs/FieldRules.php` has no words for stops the page.
- **The fields of a route** are the rules of its form request in `app/Http/Requests/`. A controller or service that checks the request itself stops the page.
- **An answer about a record** is a resource in `app/Http/Resources/`, resolved where the record is read: `XResource::make($record)->resolve()`. A field that Scramble cannot work out gets a `/** @var type */` above its key; a list put together in a service gets `@scramble-return` on the method. `ApiReferenceTest` names each part that nothing describes.
- **The main routes** (`app/ApiDocs/main-routes.php`) also have a sentence and an example. `MainRoutesTest` calls them and fails when an answer changes; write the examples again with `WRITE_API_EXAMPLES=1 php artisan test tests/Feature/ApiDocs/MainRoutesTest.php`.
