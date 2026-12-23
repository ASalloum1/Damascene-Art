# Long AI requests and SQLite concurrency

- **Date:** 2026-12-09
- **Branch:** `fix/slow-scene-generation`
- **Question:** how do experienced teams handle 30 to 180 s calls to an AI API from a web request? What does that mean for this app's SQLite sessions, cache and queue, and for production in about 4 months?
- **Method:** primary sources (official docs, RFCs, framework and library source code, named practitioners). Forum answers were not used. Every web page was fetched on this date, the Laravel docs straight from laravel.com (not through ctx7). Vendor claims were checked in `backend/vendor` (Laravel `v13.4.0`, from `backend/composer.lock`).

> **Correction to the brief.** Issue #134 is the review-analysis spec, not PostgreSQL. The PostgreSQL decision lives in #153 (closed) and the map #152 (open). Production shape is #207 (open).

## What the repository shows (verified 2026-12-09)

| Fact | Where |
| --- | --- |
| `BootstrapPortalSession` runs `$next($request)` inside `$connection->transaction()`. Three routes are exempt (`$domainCommitsBeforePublication`): staff marketing *save* and two product-request *reviews*. (Since 2026-12-23 the list is the constant `COMMITS_ITSELF`, and #389 added the two requests that wait for Google.) | `backend/app/Http/Middleware/BootstrapPortalSession.php` |
| All three scene **generation** routes run inside that transaction (`portal-protected` calls `BootstrapPortalSession`): `POST api/customers/scene/customer-edit`, `POST api/staff/scene/marketing`, `POST api/store-manager/product-requests/{id}/scene`. | `routes/Customers.php:28`, `routes/Api.php:35`, `routes/StoreManager.php:59`, `PortalProtectedRequests.php:23` |
| The `throttle:scene-*` middleware runs inside the transaction **before** the Gemini call. With the database cache, `RateLimiter::increment` calls `DatabaseStore::add`/`increment`, which writes a cache row in a nested transaction (`lockForUpdate`). This first write turns the request's DEFERRED transaction into a write transaction. On SQLite, the request then holds the database's only write lock for the whole Gemini wait. | `vendor/.../Cache/RateLimiter.php:160-172`, `vendor/.../Cache/DatabaseStore.php:273-279` |
| `createCustomerEdit` calls the service, then writes the image file to the public disk, then inserts one `CustomerSceneEdit` row. A later rollback does not delete the file, and it does not undo the Gemini bill. | `app/Services/shared/SceneGenerationService.php:104-190` |
| SQLite config: `busy_timeout` 250 ms (`DB_BUSY_TIMEOUT`, added in `d3a96243`), `journal_mode` null (so SQLite's default rollback journal, `DELETE`), `synchronous` null. `transaction_mode` `DEFERRED` is the Laravel skeleton default, present since the first commit (`261f57a1`); nobody chose it on purpose. | `backend/config/database.php:35-45` |
| The login path already emulates `BEGIN IMMEDIATE`. A no-op `UPDATE` takes the write lock first ("writer admission"), and up to 3 attempts follow. `PortalSqliteConcurrencyTest` covers it. | `BootstrapPortalSession.php` (`$login && sqlite`), `tests/Feature/Auth/PortalSqliteConcurrencyTest.php` |
| Queue: `database` connection, `retry_after` 90 s. Dev runs `queue:listen --tries=1 --timeout=0`. **The E2E stacks start no queue worker.** PHPUnit uses `sync`. No `ShouldQueue` job exists yet. Broadcasts use `ShouldBroadcastNow`, which is synchronous. | `config/queue.php:39-44`, `tools/dev/parts.mjs:96`, `frontend/*/scripts/e2e-stack.js`, `phpunit.xml:30`, `app/Events/*` |
| Local PHP 8.5.4 has `pcntl` and `pdo_pgsql`. CI runs PHP 8.4. `composer.json` requires `^8.4`. | `php -m`, `.github/workflows/ci.yml` |
| Scene service: `GEMINI_TIMEOUT_SECONDS` 170 (this branch), Laravel `SCENE_SERVICE_TIMEOUT` 180. With no `retry_options`, google-genai 2.8.0 does not retry: `retry_args(None)` returns `stop_after_attempt(1)`. | `ai-services/scene-generation/app/{config,gemini_client}.py`, `.venv/.../google/genai/_api_client.py:521-532` |
| No other portal route makes an outbound HTTP call inside the transaction. Chat and visual search are public routes, and `ExternalProductImageFetcher` is used only by a console command. | `routes/Api.php:84-90`, `grep Http::` |

---

## Q1. How do production apps handle 30 to 180 s calls to AI or third-party APIs?

**Short answer.** Take the call off the request.

1. Accept the request, validate it, store a job record, and queue the work.
2. Answer at once with `202 Accepted` and a status URL.
3. Let the client poll that URL. Push the result over a WebSocket where one exists.

Keeping a request open for minutes is the option the sources warn against. Laravel documents this exact shape, and its own AI SDK queues image generation.

- **The HTTP model for this is `202`.**
  - RFC 9110 §15.3.3 says 202 lets a server accept work "without requiring that the user agent's connection to the server persist until the process is completed". The response "ought to … point to (or embed) a status monitor". https://www.rfc-editor.org/rfc/rfc9110.html#section-15.3.3
- **The Asynchronous Request-Reply pattern** (Microsoft Azure Architecture Center) describes the flow:
  1. The API "responds synchronously as quickly as possible" with 202, a `Location` status endpoint and an optional `Retry-After` polling hint.
  2. The status endpoint returns 200 while work is pending, then the result (or a 303 redirect to it).
  3. The page also lists polling as possibly unsuitable where "server-side persistent network connections like WebSockets … are available", because those can notify the caller instead.
  https://learn.microsoft.com/en-us/azure/architecture/patterns/async-request-reply

  This app has Reverb, so by that guidance a WebSocket push would be the first choice. Polling stays primary here only because of ADR 0015 (next point).
- **Laravel's own example.**
  - The broadcasting docs open with an export that "takes several minutes so you choose to create … within a queued job". When it finishes, the app broadcasts an event to the page. https://laravel.com/docs/13.x/broadcasting
  - Laravel 13's first-party AI SDK documents `->queue()->then(...)` for agent prompts, and states "Image generation may also be queued". https://laravel.com/docs/13.x/ai-sdk#queueing (image section of the same page)
  - This app calls a Python service, not `laravel/ai`. The pattern applies; the package does not.
- **ADR 0015 already fits this.** REST is authoritative and Reverb is "a real-time acceleration layer with REST catch-up". So the status endpoint is the primary design and a Reverb event is optional. See `decisions/0015-realtime-reverb-broadcasting.md`.

**Laravel queue rules that matter here** (https://laravel.com/docs/13.x/queues):

- **Worker timeout.** `--timeout` defaults to 60 s; a job running longer kills the worker ([#job-expirations-and-timeouts](https://laravel.com/docs/13.x/queues#job-expirations-and-timeouts)).
- **`retry_after` vs `--timeout`.**
  - `retry_after` is set per connection. A job that has run that long without finishing is released back onto the queue ([#job-expiration](https://laravel.com/docs/13.x/queues#job-expiration)).
  - "The `--timeout` value should always be at least several seconds shorter than your `retry_after` configuration value … If your `--timeout` option is longer than your `retry_after` configuration value, your jobs may be processed twice."
  - Vendor check: `DatabaseQueue::isReservedButExpired` uses that connection's `retryAfter`.
- **pcntl and I/O.** "The PCNTL PHP extension must be installed in order to specify job timeouts." Also, "IO blocking processes such as sockets or outgoing HTTP connections may not respect your specified timeout … always attempt to specify a timeout using their APIs as well." ([#max-job-attempts-and-timeout](https://laravel.com/docs/13.x/queues#max-job-attempts-and-timeout))
- **Supervisor.** Set `stopwaitsecs` "greater than the number of seconds consumed by your longest running job". Restart workers on every deploy (`queue:restart`), because they are long-lived ([#supervisor-configuration](https://laravel.com/docs/13.x/queues#supervisor-configuration), [#queue-workers-and-deployment](https://laravel.com/docs/13.x/queues#queue-workers-and-deployment)).
- **Dispatching inside a transaction.** A worker can pick up the job before the parent transaction commits. Use `after_commit` or `->afterCommit()` ([#jobs-and-database-transactions](https://laravel.com/docs/13.x/queues#jobs-and-database-transactions)).
- **`deferred` and `background` drivers.** Both run the job after the response with no worker ([#deferred-dispatching](https://laravel.com/docs/13.x/queues#deferred-dispatching)). Vendor source shows what that costs:
  - `DeferredQueue` runs the job in the same PHP worker through `defer()`, so the worker stays busy.
  - `BackgroundQueue` uses `Concurrency::driver('process')->defer()`, which runs `php artisan invoke-serialized-closure … &`. It is fire-and-forget: nothing is stored, nothing retries, and a restart loses the work (`vendor/.../Queue/{Deferred,Background}Queue.php`, `Concurrency/ProcessDriver.php:72-85`).
  - Fine for a demo, not durable enough for a billed call.

**Timing order for a scene job.** Derived from the rules above, using today's numbers. These are values to start from, not tested ones.

Gemini HTTP timeout 170 s < Laravel HTTP client timeout 180 s < job `$timeout` ≈ 200 s < connection `retry_after` ≈ 240 s < Supervisor `stopwaitsecs` ≥ 240 s.

- **Separate connection.** Put the job on its own connection (for example a `scene` database connection). The default connection's `retry_after` of 90 s would re-run a 130 s job, and that second run is a second billed call.
- **Tries.** Use `$tries = 1` with `#[FailOnTimeout]`, because a Gemini edit is billed and not idempotent. Retry only on errors that prove nothing was generated.

**Why "keep the request open" does not survive production:**

| Layer | Default | Source |
| --- | --- | --- |
| nginx `fastcgi_read_timeout` and `proxy_read_timeout` | 60 s between two reads, then the connection closes. Laravel's sample nginx config does not change it. | https://nginx.org/en/docs/http/ngx_http_fastcgi_module.html#fastcgi_read_timeout, https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_read_timeout, https://laravel.com/docs/13.x/deployment#nginx |
| Octane `max_execution_time` | 30 s | https://laravel.com/docs/13.x/octane#specifying-the-max-execution-time |
| PHP `max_execution_time` | Counts CPU time, not waiting on a stream, on NTS Linux. It counts **real** time on ZTS builds (default since PHP 8.3). FrankenPHP builds libphp with `--enable-zts`. | https://www.php.net/manual/en/function.set-time-limit.php, https://frankenphp.dev/docs/compile/ |
| PHP-FPM | `request_terminate_timeout` is off by default. `pm.max_children` is mandatory and caps the pool, so each 2-minute request holds one of a fixed number of workers. | https://www.php.net/manual/en/install.fpm.configuration.php |

---

## Q2. Is holding a DB transaction across an external HTTP call an anti-pattern?

**Short answer.** Yes, in practice. The sources below don't use the word "anti-pattern", but each one tells you to avoid it.

- Commit local state **before** calling the outside system.
- Keep transactions short.
- Hand the outside work to a separate process.

**Sources:**

- **Brandur Leach, "Implementing Stripe-like Idempotency Keys in Postgres".**
  - "Atomic phases should be safely committed *before* initiating any foreign state mutation."
  - Once a foreign call is made "we're committed one way or another", because the database cannot roll it back. This includes "foreign calls within your own infrastructure".
  - https://brandur.org/idempotency-keys#atomic-phases
- **PostgreSQL docs, `idle_in_transaction_session_timeout`.** The setting exists so "idle sessions do not hold locks for an unreasonable amount of time". "An open transaction prevents vacuuming away recently-dead tuples … so remaining idle for a long time can contribute to table bloat." https://www.postgresql.org/docs/current/runtime-config-client.html#GUC-IDLE-IN-TRANSACTION-SESSION-TIMEOUT
- **SQLite, "Appropriate Uses".** SQLite's one-writer model works because "each application does its database work quickly and moves on, and no lock lasts for more than a few dozen milliseconds". https://sqlite.org/whentouse.html
- **Transactional outbox (Chris Richardson, microservices.io).** Store the intent in the database in the same transaction, and let "a separate process" perform the outside action. https://microservices.io/patterns/data/transactional-outbox.html
- **Laravel.** Laravel warns that a job dispatched inside a transaction can run before the commit, and offers `after_commit` (Q1).

**What this means for this app.** The scene routes break this rule. When the transaction rolls back after the call (a 5xx, or "Session storage is busy" at commit):

- the database row is gone;
- the image file stays on disk;
- Gemini has already billed the call;
- if the client retries, Gemini bills it a second time.

A smaller instance of the same problem: `ShouldBroadcastNow` events are sent to Reverb during the transaction. ADR 0015 §4 already accepts that in-flight events cannot be recalled.

---

## Q3. SQLite under concurrent web writes

### What the SQLite docs say

- **DEFERRED, the default.** A transaction starts as a read and is "upgraded to a write transaction if possible. If some other database connection has already modified the database or is already in the process of modifying the database, then upgrading … is not possible and the write statement will fail with SQLITE_BUSY." https://sqlite.org/lang_transaction.html
- **IMMEDIATE** "causes the database connection to start a new write immediately". The `BEGIN` itself may return `SQLITE_BUSY`, and there the busy timeout applies. EXCLUSIVE and IMMEDIATE are the same in WAL mode. https://sqlite.org/lang_transaction.html#immediate
- **The busy handler is not always called.**
  - The docs: "If SQLite determines that invoking the busy handler could result in a deadlock, it will go ahead and return SQLITE_BUSY … instead". Their example is a process trying to promote a read lock to a reserved lock. https://sqlite.org/c3ref/busy_handler.html
  - The source is stricter. In `btreeBeginTrans`, the retry loop calls the busy handler only while `pBt->inTransaction==TRANS_NONE`. A connection that already holds a read transaction gets `SQLITE_BUSY` at once, whatever `busy_timeout` says. https://github.com/sqlite/sqlite/blob/master/src/btree.c (master at `e524460b`, `btreeBeginTrans`)
  - Samuel Štancl reproduces this with Laravel and PDO; Laravel's PR #56681 links his article as its reason. https://stancl.substack.com/p/using-sqlite-in-production-with-laravel
- **WAL.**
  - Readers and the writer don't block each other, but "there can only be one writer at a time".
  - All processes must be on the same host; WAL "does not work over a network filesystem".
  - A long-open reader causes checkpoint starvation.
  - https://sqlite.org/wal.html#concurrency
  - In WAL mode, a stale read that then tries to write fails with `SQLITE_BUSY_SNAPSHOT` (517). https://sqlite.org/rescode.html#busy_snapshot
- **Rollback journal**, which this app uses today. Only one RESERVED lock exists at a time. To commit, a writer needs every SHARED lock to clear, through PENDING then EXCLUSIVE. So in this mode a long reader also blocks other writers from committing. https://sqlite.org/lockingv3.html
- **`PRAGMA busy_timeout`** sets the busy handler. https://sqlite.org/pragma.html#pragma_busy_timeout, https://sqlite.org/c3ref/busy_timeout.html

### What follows for this app

No SQLite setting fixes a transaction that is open during a 36 to 130 s call:

| Setting | What happens during a scene request |
| --- | --- |
| DEFERRED with the rollback journal (today) | The throttle write takes RESERVED. Every portal request reads the session first, so its first write is an upgrade, which fails **at once** with a 503 and never waits the 250 ms. Only the login path, which writes first, waits 250 ms per attempt (3 attempts). |
| IMMEDIATE | Every portal request takes the write lock at `BEGIN`, because every request is wrapped. All of them wait behind the scene request. |
| WAL + DEFERRED | Readers proceed. Writers are still blocked, because the throttle write holds the WAL write lock. If the write lock were not held, the late session save would hit `SQLITE_BUSY_SNAPSHOT` instead, after the billed call. |
| `busy_timeout` above 130 s | Every other request hangs as long as Gemini takes, which is the single-worker symptom again. |

**The admin dashboard 503s.** The measured failures (3 of 4 `/api/admin/dashboard` calls with 4 workers) match the deferred-upgrade rule. Parallel requests each read the session, then try to upgrade for the session-renewal write; one wins and the others get an immediate `SQLITE_BUSY`, which the middleware turns into a 503. If this is right, it happens even with no scene request running.

**Experiment (2026-12-09).** This isolates the mechanism; it was not run against the real app.

Setup:

- PHP 8.5.4 PDO, SQLite 3.46.1, `busy_timeout` 2000 ms, two connections to one temp file.
- Connection A has written and keeps its transaction open.
- Connection B has read in its own transaction, then writes.

| Mode | DEFERRED (read, then write) | IMMEDIATE |
| --- | --- | --- |
| Rollback journal, A never commits | B fails after **0 ms** ("database is locked") | B waits the full 2000 ms, then fails |
| WAL, A never commits | B fails after **0 ms** | B waits the full 2000 ms, then fails |
| Rollback journal, A commits after 500 ms | B fails after 0 ms. B's open read then blocks A's `COMMIT`, which fails after 2000 ms. | B commits after about 430 ms |
| WAL, A commits after 500 ms | B fails after 0 ms | B commits after about 430 ms |

So `busy_timeout` protects only transactions that write first, and IMMEDIATE turns a collision into a short wait. More workers on SQLite therefore need write-first transactions (IMMEDIATE, or the existing "writer admission" pattern extended to session renewal), ideally with WAL.

### What Laravel 13.4.0 exposes (verified in vendor source)

| Option | Effect | Source |
| --- | --- | --- |
| `busy_timeout`, `journal_mode`, `synchronous` | Run as `pragma … = …` on connect | `vendor/.../Database/Connectors/SQLiteConnector.php:109-148`; added in laravel/framework PR #52052 (11.x, merged 2024-07-10) https://github.com/laravel/framework/pull/52052 |
| `transaction_mode` | `BEGIN {mode} TRANSACTION`, default `DEFERRED`, **applied only on PHP ≥ 8.4**; older PHP falls back to `PDO::beginTransaction()` | `vendor/.../Database/SQLiteConnection.php:28-39`; PR #56681 (merged 2025-08-20), whose rationale is that WAL plus IMMEDIATE is "the recommended production setup" https://github.com/laravel/framework/pull/56681 |
| `pragmas` (array of any pragmas) | Runs each `pragma k = v` | `SQLiteConnector.php:73-82` |
| `foreign_key_constraints` | `pragma foreign_keys` | `SQLiteConnector.php:91-100` |

- **Not on the docs page.** The Laravel 13 database docs page mentions only `DB_FOREIGN_KEYS` for SQLite (https://laravel.com/docs/13.x/database#sqlite-configuration). The other options above are cited from the source and the PRs; other docs pages were not searched for them.
- **Retries.** `DB::transaction($cb, attempts: n)` retries on deadlock (https://laravel.com/docs/13.x/database#handling-deadlocks). Laravel's `ConcurrencyErrorDetector` counts "database is locked" as a concurrency error.

### Do serious teams run SQLite in production for multi-worker web apps?

Yes, within limits:

- **One host.**
- **WAL mode.**
- **Write-first (IMMEDIATE) transactions** plus a `busy_timeout`.
- **Short transactions.**
- **Ideally, separate database files** for cache and queue.

The evidence:

- **SQLite itself.** It fits "most low to medium traffic websites" (under about 100K hits/day is a conservative figure). Use a client/server engine when a site "is write-intensive or is so busy that it requires multiple servers". https://sqlite.org/whentouse.html
- **Rails 8.**
  - It ships SQLite-backed jobs, cache and WebSockets ("Solid" adapters). https://rubyonrails.org/2024/11/7/rails-8-no-paas-required
  - Its SQLite adapter defaults to `journal_mode: wal` and `default_transaction_mode: :immediate` (`activerecord/lib/active_record/connection_adapters/sqlite3_adapter.rb`, `DEFAULT_PRAGMAS`, rails/rails main).
  - Its production template puts `cache`, `queue` and `cable` in **separate SQLite files** from `primary` (`railties/.../config/databases/sqlite3.yml.tt`).
  - Stephen Margheim explains why IMMEDIATE plus `busy_timeout` stops `SQLITE_BUSY` errors under load in Rails. https://fractaledmind.com/2024/04/15/sqlite-on-rails-the-how-and-why-of-optimal-performance/
- **Laravel Cloud** does not support SQLite in production, because its filesystem is ephemeral; it recommends Postgres. https://cloud.laravel.com/docs/knowledge-base/sqlite

---

## Q4. PostgreSQL (or MySQL) vs SQLite for this app's production

**Short answer.** PostgreSQL removes the single database-wide write lock, which is the cause of the 503s between unrelated users. It does **not** make an open transaction during a Gemini call acceptable. The engine is already decided: #153 chose PostgreSQL as the only engine and #152 says not to reopen it.

**What changes:**

- **MVCC.** "Reading never blocks writing and writing never blocks reading." https://www.postgresql.org/docs/current/mvcc-intro.html
- **Row locks.** They "block only writers and lockers to the same row" and are released at transaction end. https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS
- **Sessions and cache.** Different customers' session and cache rows no longer collide. Parallel requests on the *same* session wait on that row instead of failing with `SQLITE_BUSY`.
- **Queue.** `DatabaseQueue::getLockForPopping` uses `FOR UPDATE SKIP LOCKED` on pgsql ≥ 9.5, so several workers can pop jobs without blocking each other. SQLite gets no row locking. (`vendor/.../Queue/DatabaseQueue.php:394-416`; https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE)
- **Errors.** Contention shows up as lock waits (`lock_timeout` 0, meaning wait forever, by default), deadlocks or serialization failures (SQLSTATE 40001), not as instant `SQLITE_BUSY`. https://www.postgresql.org/docs/current/runtime-config-client.html

**What does not change, if the transaction stays open during the call:**

- The connection sits "idle in transaction" for up to 130 s. That holds a DB connection per scene request and blocks vacuum (bloat). If a host sets `idle_in_transaction_session_timeout`, it kills the session.
- `DatabaseStore::incrementOrDecrement` takes `lockForUpdate` on the throttle row. That lock lasts the whole call, so a second scene request by the same user **waits** for up to 130 s instead of getting a fast 429.

**Project state:**

- **Sequencing.** Migration execution waits until #130, #131, #132 and #134 close (#152). The PostgreSQL CI job also waits for #134 (owner, 2026-12-08). Neither is a "next step" now.
- **Inconsistency to flag.** #207 still lists "SQLite with WAL or Postgres/MySQL" as an open production question, which conflicts with #153. The owner should settle it there.

---

## Q5. What do production PHP servers run instead of `php artisan serve`?

**Short answer.** Not the built-in server. Laravel's deployment docs give three ways:

- **nginx + PHP-FPM**, with a sample config;
- **FrankenPHP** (`frankenphp php-server`);
- **Octane** on FrankenPHP, Swoole or RoadRunner.

Forge and Laravel Cloud manage these for you. https://laravel.com/docs/13.x/deployment, https://laravel.com/docs/13.x/octane

**What the PHP manual says about the built-in server.** https://www.php.net/manual/en/features.commandline.webserver.php

- It "runs only one single-threaded process, so PHP applications will stall if a request is blocked". That is the measured symptom.
- `PHP_CLI_SERVER_WORKERS` exists "to test code that requires multiple concurrent requests". The manual marks it "experimental … not intended for production usage".
- The server "should not be used on a public network".

**Production also needs:**

- A process manager (Supervisor) for `queue:work` and `reverb:start` ([queues#supervisor-configuration](https://laravel.com/docs/13.x/queues#supervisor-configuration), [reverb#production](https://laravel.com/docs/13.x/reverb#production)).
- `php artisan optimize` and `php artisan reload` on every deploy (https://laravel.com/docs/13.x/deployment#optimization).

**Server shape.** #207's research suggested `serversideup/php` (`fpm-nginx`) containers on one VPS; it is not decided. Whatever shape is chosen, its default timeouts (Q1 table) cut off a 130 s request unless they are raised. With the async design, they don't need to be.

---

## Q6. Should clients retry a 503 that carries `Retry-After`?

**Short answer.** Only for requests that are safe to repeat: idempotent methods, or requests the server can prove were never applied. Retry once or twice, wait at least the `Retry-After` value, and add backoff with jitter. Never retry automatically a POST that may already have caused a billed or external side effect.

**RFC 9110:**

- **§15.6.4, 503.** A temporary overload "which will likely be alleviated after some delay". The server "MAY send a Retry-After header field … to suggest an appropriate amount of time for the client to wait before retrying". https://www.rfc-editor.org/rfc/rfc9110.html#section-15.6.4
- **§10.2.3, Retry-After.** On a 503 it says "how long the service is expected to be unavailable to the client". https://www.rfc-editor.org/rfc/rfc9110.html#section-10.2.3
- **§9.2.2, idempotent methods.**
  - "A client SHOULD NOT automatically retry a request with a non-idempotent method unless it has some means to know that the request semantics are actually idempotent … or some means to detect that the original request was never applied."
  - "A proxy MUST NOT automatically retry non-idempotent requests. A client SHOULD NOT automatically retry a failed automatic retry."
  - https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2

**Common practice:**

- **AWS Builders' Library (Marc Brooker).**
  - "Retries are selfish."
  - Use exponential backoff with jitter.
  - Retry at a single layer of the stack, because retries multiply across layers.
  - "APIs with side effects aren't safe to retry unless they provide idempotency."
  - https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/
- **Gemini API.** Retry `429` and `5xx` with exponential backoff, jitter and a maximum number of attempts; don't retry `400`/`403`. https://ai.google.dev/gemini-api/docs/troubleshooting#retry-strategy
  - The same page says the Python SDK retries by default. The installed google-genai 2.8.0 does **not**: there is no retry without `retry_options` (see the table at the top). Keep retry behaviour explicit in the service.

**What this means for this app's 503s:**

- **"Session storage is busy" (`BootstrapPortalSession`).** The database work was rolled back.
  - Safe to retry automatically for GETs: `/me`, the dashboard, lists.
  - Unsafe for scene POSTs: the Gemini call and the file write may already have happened.
  - For other POSTs, safe only when the busy error came before `$next()`, as on the login path's `PortalAdmissionBusy`. Today the client cannot tell the two apart; a machine-readable code would let it.
- **Upstream-unavailable 503s** (ADR 0024 visual search, ADR 0025 chatbot, ADR 0026 `scene.unavailable`). These are a different contract: the outside service failed, possibly after a billed call. Don't retry them automatically; show the existing message.
- **Client retry is not the fix.** Retrying hides the busy 503s without removing their cause (Q2, Q3).

---

## Recommendation for this project

Ranked by value for production in about 4 months. Effort figures are estimates, not measurements.

### 1. Move scene generation off the request: queued job, `202`, status endpoint (Reverb push optional)

**What changes:**

- **Endpoint.** `POST …/scene/customer-edit` validates the request, applies the limiter, stores the upload and a `pending` record (a status column on `customer_scene_edits`, or a small jobs table), dispatches the job with `afterCommit()`, and returns `202` with `Location` and `Retry-After`.
- **Status endpoint.** `GET …/scene/customer-edit/{id}` returns `pending`, `succeeded` with the image URL, or `failed` with the same Arabic error.
- **Job.**
  - Runs on a dedicated `scene` connection, as `queue:work scene --timeout=200 --tries=1`.
  - `retry_after` is about 240; Supervisor `stopwaitsecs` is at least 240.
  - Uses `#[FailOnTimeout]`; its `failed()` marks the record failed.
- **Staff paths.** Repeat the same for the two staff generation routes.
- **Frontends.** All three (customer-guest, Admin-panel, store-manager-dashboard) poll the status URL; ADR 0015 keeps REST authoritative.
- **Reverb (optional).** A `SceneEditFinished` event on the existing grant-scoped user channel.
- **Docs and tooling.**
  - Update `docs/api.md`.
  - Add a new ADR and amend ADR 0026.
  - The dev launcher's worker (`tools/dev/parts.mjs`) listens only on the default connection. A `scene` connection needs its own worker part or changed arguments, and its `--timeout=0` must become a real timeout.
  - **The E2E stacks need a queue worker**; they have none today.

**What it fixes:**

- The long transaction.
- The single-worker hang: status polls take milliseconds, so dev can stay at 1 worker.
- PHP-FPM pool exhaustion.
- The nginx 60 s and Octane 30 s cut-offs.
- Orphaned or double-billed images after a rollback.

**Effort, risk and decision:**

- **Effort:** about 4 to 6 days. The customer path first, about 2 to 3 days including frontend and E2E; the staff paths about 2 to 3 more.
- **Risk:** medium. It adds new async state, three UIs, and a worker in E2E.
- **Owner decision:** yes. It changes the UX (a progress state; the user can leave the page) and the API contract.
- **Timing:** **needed before production.**

### 2. Stopgap now: never keep a DB transaction open during an outbound call

**What the three routes do today (verified):**

- Before the Gemini call, each route only reads and bumps the throttle counter.
- The customer edit then stores the file and inserts one `CustomerSceneEdit` row.
- The staff marketing route then inserts one `MarketingSceneDraft` row.
- The store-manager route already writes inside its own short `DB::transaction`, which re-locks the product request with `lockForUpdate` (`ProductRequestService::generateRequestScene`).

**What changes:**

- Add the three scene-generation routes to the existing `BootstrapPortalSession::COMMITS_ITSELF` list, so they run outside the wrapping transaction.
- Follow the pattern that commit `e23ea0fa` set for exempt routes. Each route's final write goes in a short `DB::transaction` that first calls `EnsurePortalGrant::insideTransaction($request)`, as `saveMarketingDraft` does. That call re-checks the user's `session_version` and the session grant under lock, which keeps ADR 0014's revocation guarantee (#91) for the write.
  - The store-manager route adds the call to its existing transaction.
  - The other two routes need a new short transaction around their insert.
- The throttle counter then commits immediately. That is the right meaning for a billed attempt.
- Add a test (or a review rule) that no portal route calls `Http::` inside the transaction.

**What it gives up:**

- Automatic rollback when the route returns a 5xx. Each route's own short transaction takes its place.
- A session save that fails after the domain action is logged, not thrown; the existing code already handles that case.

**What it does not fix:**

- The worker is still busy for the whole call.
- The production proxy timeouts still apply.
- The parallel short-request 503s from Q3 remain.

**Effort, risk and decision:**

- **Effort:** about half a day to 1 day, including tests modelled on `ProductRequestMarketingSceneTest` (revocation during the call, throttle counted, no row on failure).
- **Risk:** low to medium. Review must confirm the revocation guarantee holds for all three routes.
- **Owner decision:** no new decision; it follows the existing exemption pattern. Mention it in the PR.
- **Timing:** **this branch.** Option 1 supersedes it, but keeping it does no harm.

### What this branch should do with `DEV_BACKEND_WORKERS = 4`

Option 2 alone relieves neither measured symptom:

- With 1 worker, the worker is still busy for the whole call, so the session check still hangs.
- With 4 workers, the long write lock goes away, but parallel short requests still hit the deferred-upgrade 503s (Q3 experiment).

So pick one:

- **(a) Options 2 and 3 together, with 4 workers.** Fixes both symptoms in dev now. It needs option 3's measurement step before merging.
- **(b) Option 2, with dev back to 1 worker until option 1 lands.** No SQLite change, but the session-check hang stays during scene generation.

Do not merge the 4-worker default without option 3 (or the extended writer admission); on DEFERRED it trades the hang for 503s. This choice is the owner's, because (a) changes the SQLite settings that #153 will later remove.

### 3. SQLite settings for multi-worker dev and E2E, until PostgreSQL lands

**What changes:**

- `journal_mode` `wal`.
- `busy_timeout` in the low seconds (the practitioner sources use 5 to 10 s).
- Write-first transactions. Either `transaction_mode` `IMMEDIATE` (PHP ≥ 8.4, true locally and in CI), or extend the existing "writer admission" to session-renewal writes.

**Caveats:**

- IMMEDIATE plus "every request is a transaction" serializes all portal requests, reads included. Measure before choosing it.
- WAL adds `-wal` and `-shm` files next to each database, including the E2E fixtures, and does not work on network filesystems.
- `PortalSqliteConcurrencyTest` and each app's `test:reverb-lifecycle` must still pass.
- #153 removes the SQLite branches, so this has a limited lifetime.

**Effort, risk and decision:**

- **Effort:** about half a day to 1 day including the concurrency tests.
- **Risk:** low to medium.
- **Owner decision:** yes, as part of the branch choice above. After option 1 lands, 1 dev worker is enough and this can be skipped.
- **Timing:** **needed on this branch only if it keeps 4 workers** (choice (a)). Otherwise it can wait.

### 4. PostgreSQL as the only engine (already decided: #152, #153)

**What changes:**

- The engine, with the per-row and `SKIP LOCKED` behaviour from Q4.
- Run under a real production server (Q5) with Supervisor-managed `queue:work`.

**Limits:**

- It does not replace options 1 and 2. A transaction open during the call would still pin connections and row locks.

**Effort, risk and decision:**

- **Effort:** days to weeks, per #152.
- **Risk:** per #170's audit.
- **Owner decision:** already made. The timing is gated behind #130, #131, #132 and #134.
- **Timing:** **needed before production.**

### Before production vs. can wait

| Before production | Can wait |
| --- | --- |
| Option 1 (async scene generation) | Option 3 (SQLite tuning; dev and E2E only, temporary), unless this branch keeps 4 workers |
| Option 4 (PostgreSQL, already decided and sequenced) | Client auto-retry of the session-busy 503 for GETs only, with `Retry-After` and jitter (hours) |
| A production server per #207 (FPM or FrankenPHP, not `artisan serve`), with Supervisor for `queue:work` and Reverb, `stopwaitsecs` above the job timeout, and `queue:restart`/`reload` on deploy | Reverb push for scene results (polling is enough) |
| Option 2 lands first, on this branch | Redis for cache, session or queue (not required by anything above) |

## Not verified

- That the 4-worker dashboard 503s come from the deferred-upgrade rule (Q3). The mechanism was reproduced in isolation (Q3 experiment); the real app under 4 workers was not re-run.
- How IMMEDIATE affects the full backend and E2E suites, and how much it slows parallel requests. Not measured.
- The timing values in Q1 and the effort figures. They come from the documented rules, not from tests.
- Option 2 was checked by reading the code (three handlers, commit `e23ea0fa`). It has not been implemented or tested.
- Whether a future managed PostgreSQL host sets `idle_in_transaction_session_timeout`. No host has been chosen (#207).
- The FrankenPHP ZTS point rests on its compile docs (`--enable-zts`). Its prebuilt binaries and Docker images were not inspected.
- Gemini latency figures (36 to 130 s) are the brief's measurements, not re-measured here.
