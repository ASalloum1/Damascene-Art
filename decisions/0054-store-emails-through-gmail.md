# 0054. Store emails go through the queue to Gmail

On 2026-12-22 the owner chose the store's own Gmail account with an app password for customer emails ([#196](https://github.com/ASalloum1/Damascene-Art/issues/196#issuecomment-7956587075), spec [#379](https://github.com/ASalloum1/Damascene-Art/issues/379)). [#380](https://github.com/ASalloum1/Damascene-Art/issues/380) builds the one path every email takes. The staff's private answer to a review is the first email on it.

## Decision

- **One base class.** Every email extends `App\Mail\StoreMail` and is sent through Laravel's own `Mail`. The base class owns the queue, the attempts, the default language (Arabic), the check that the email still applies when its turn comes, and what a failure may show. The email itself says its content and which record it is about.
- **An order email knows its recipient and language.** It takes both from the order, so every place that cancels an order writes only `Mail::send(new OrderCancelledMail($order))`. Account emails get both from their caller, `Mail::to(...)->locale(...)->send(...)`, because their language is the one of the request.
- **Saved together with the change.** The email's job is inserted inside the surrounding transaction. The change and its email are both saved or neither is, so a person who gets an error can simply try again. This works only while the queue uses the store's own database: leave `DB_QUEUE_CONNECTION` unset. A failed send never fails the action behind it.
- **An email that is the whole action,** such as the staff's reply, sets `$afterCommit = true` and is inserted after the commit. SQLite refuses the first write of a transaction that has already read as soon as another request is writing, but outside a transaction it waits for a short lock. If the insert still fails, nothing was saved, and the person sees an error and can try again.
- **The queue worker waits for SQLite.** Laravel's database queue (13.4) reads the next job and then updates it, in one transaction. While a request is writing, SQLite refuses that update at once, and Laravel then tries to delete the job and records it in `failed_jobs`. None of the attempts below had started, and the email was lost if the lock was free again by the time of the delete. `AppServiceProvider` therefore gives every `php artisan queue:work` process, which `queue:listen` starts for each job, transactions that take the write lock first (`IMMEDIATE`) and wait up to 5 seconds for it. An option before the command's name (`artisan --env=x queue:work`) hides the command from that check. If the lock takes longer, the job stays in the queue and the worker asks for it again.

  Measured on 2026-12-23 with the settings of `.env.example` and three customers ordering without pauses: 132 orders gave 130 emails and 4 failed jobs before, 138 orders gave 138 emails and no failed job after.

  The worker looks for a job before it opens such a transaction (`App\Queue\PatientDatabaseConnector`). At first it did not, and it took the lock about every 3 seconds even with nothing to send. On 2026-12-23 a customer's new password was refused because of that: SQLite refuses at once the first write of a request that has already read. In a measurement beside a worker with nothing to do, 23 of 22,858 password resets failed before this change and none of 31,469 after it.

- **Every customer request that changes something takes the write lock first,** as sign-in did already. `BootstrapPortalSession` makes a request one transaction that reads its session first, and SQLite refuses the first write after a read at once while the worker or anybody else is writing. With the lock taken before the first read, the request waits its turn (`busy_timeout`, three tries). A first visit (`csrf-cookie`) does the same, because it always writes the session and calls nothing else. So does the staff's sign-in, but no other staff action.

  On 2026-12-23 the owner first approved this for eight requests: sign-up, activation link, activation, password link, new password, email confirmation, add to cart and order. The same day the owner approved it for addresses, the rest of the cart, coupons, the wishlist, the contact form and signing out, and did not want to be asked about each request. So the list became a rule for every short customer change: a customer request whose method can write takes the lock, a new one too. `CustomerWritesOnSqliteTest` fails until a new route has a case there or is named as an exception.

  Measured on 2026-12-23 with a real server and a worker that sent emails without a pause, one request at a time. The first eight: before, 31 of 33 new passwords, 21 of 33 sign-ups, 22 of 429 orders and 24 of 407 additions to the cart were refused. After, none of 42, 42, 626 and 626. The others (cart quantity, wishlist, address, profile, profile photo, contact form, support message and reading it): before, 719 of 2,107 were refused. After, none of 1,968.

  These customer requests do not take it:

  | Request | Why |
  | --- | --- |
  | `checkout/quote`, `password-reset/check`, `broadcasting/auth` | They only read. |
  | `products/details`, `products/by-category` | They only read, and have no session and no transaction. |
  | `google/verify`, `profile/photo/google` | They wait for Google, so they run outside such a transaction and commit their own changes ([ADR 0057](0057-google-sign-in-through-our-own-client.md)). |
  | `scene/customer-edit` | It waits for the scene service, for as long as `SCENE_SERVICE_TIMEOUT` allows. See "Not covered" below. |

  Rejected: a longer list of the requests that take the lock. A request missing from it works in every test and is refused only when somebody else happens to write. Also rejected: taking the lock inside our own services, which has no effect, because the session was read before.
- **Such a request must be short.** The limit is 500 ms from the lock to the end of the commit. That is how long a page waits to renew its session (two tries of `busy_timeout`), the shortest wait of the requests that try again. A customer's change waits about 900 ms.

  Measured on 2026-12-23 on the development laptop: a real server, the settings of `.env.example`, 25 rounds, and photos of exactly the size the rules allow (5 MB, for a special order 10 MB with 20 lines). In milliseconds:

  | Request | Median | Longest |
  | --- | --- | --- |
  | New password on the account page | 406 | 477 |
  | Sign-up | 208 | 246 |
  | Sign-in | 204 | 245 |
  | Special order with a photo | 41 | 150 |
  | Contact form with a photo | 30 | 104 |
  | New support conversation with a photo | 26 | 237 |
  | Support message with a photo | 24 | 80 |
  | Order | 24 | 36 |
  | Profile photo | 22 | 87 |
  | Return request | 10 | 126 |
  | Every other one measured | up to 20 | up to 32 |

  The first three compute password hashes. The photos cost little: PHP has received the whole file before the application starts, and the application only copies it. Not measured again: the links and forms opened from an email and the two Google requests that take the lock, one of which can check a password as sign-in does.

  The new password comes close to the limit, but leaving it out would help nobody. A transaction that has only read keeps a read lock, and with SQLite's default journal nobody else can commit until it ends. Measured with one customer changing the password again and again while two others saved a favourite and opened their orders: without the lock, all 109 new passwords, 78 of 721 favourites and 80 of 732 pages were refused. With it, none of 105, none of 628 and 71 of 700.
- **Live announcements go out after the commit,** because Reverb can be slow. Support messages did this already. An order did not: it told the branch about its new task while it held the lock. Measured with a Reverb that accepts the connection and never answers: before, one order kept the lock for 30 seconds and 26 of 27 changes by another customer were refused. After, it kept it for 26 ms and none of 135 were. The customer still waits for the answer: 30 seconds for that order, 90 for a new support conversation, which makes three announcements. `CustomerWritesOnSqliteTest` checks every covered request: none calls another service before its commit. When nothing listens at Reverb's address, nobody waits.
- **A page whose session could not be renewed repeats only the renewal.** Opening a page reads, answers, and then extends the session. That is its first write, so SQLite refuses it at once while the worker is writing, and the finished page was thrown away with a 503. Now the read-only transaction ends, the answer is kept, and the renewal is tried again, up to three tries in all. Nothing is read before it any more, so it waits its turn. It is one `UPDATE` that also checks the user, the session's version and its end, so a session that ended in between answers 401 and is not extended. Still busy after the third try: 503, as before. The owner approved this on 2026-12-23.

  The checkout quote and the sign-in to live messages do the same, although they are sent as `POST`. Beside the busy worker above, 95 of 281 quotes were refused before and none of 246 after.

  Three customers ordering without pauses beside the worker: before, 51 of 774 page reads were refused; after, none of 762, and none of the 508 additions to the cart and orders.

  Rejected: running the whole request again. It would count twice in the request limits and call the scene service twice, it would again read before it writes and so be refused again while the worker writes, and the user and session of the first try would have to be cleared by hand.
- **Not covered, until the move to PostgreSQL:** staff actions other than signing in do not take the lock first. They can still get a 503 or a 500 while an email is being sent or another request writes. So can three staff pages that write while they answer: a product's images (every time; answered 500 in a test), the notifications and the search for an order to return (when they have something to add). No customer page does: on 2026-12-23 each one was opened once, and none wrote anything but its session.

  **A scene being drawn still stops everybody else.** The request keeps its read lock while it waits for the scene service, so nobody else can commit. Measured on 2026-12-23 with a stand-in service that answers after 4 seconds: every change and every page of another signed-in customer was refused with a 503 until the picture arrived. The scene's own last write can be refused too, after the picture has been paid for (one of the two runs that got a picture). This was so before the rule above, and taking the lock would only change who is refused. What ends it is keeping no transaction open during the wait: in the same measurement, with the request on the list of those that commit their own changes, nobody was refused. That is left to [#227](https://github.com/ASalloum1/Damascene-Art/issues/227), because the request must then check again that the session is still valid before it saves ([ADR 0014](0014-scoped-browser-sessions.md)). The two staff requests that draw a scene and the two lists of scene themes wait for the service in the same way and were not measured.
- **The request limits count outside SQLite.** Laravel's database cache also reads a counter and then writes it, before the session code starts or inside its transaction, depending on the route, and was refused in the same way. `config/cache.php` keeps the counters in the file cache when the default store is the SQLite database, and in the default store everywhere else, so PostgreSQL and the tests keep theirs. `CACHE_LIMITER` chooses another one. Files can count slightly too low when several server processes count at the same moment.
- **A finished email is not sent again.** When other requests hold the lock for longer than the worker waits, SQLite refuses to delete the finished job, and the job then runs a second time. Each queued email therefore has an ID, noted in the file cache once the email has left, and an email already noted is skipped. A worker killed between Gmail's acceptance and that note can still send the email twice.
- **Attempts spread over a day** (`StoreMail::RETRY_AFTER`), set on the email because the worker runs with `--tries=1`; Laravel lets the job's own number win. After the last one the job is in `failed_jobs`. How long SMTP waits for a connection or an answer is limited in `config/mail.php`: `queue:listen` applies no job timeout, so that limit alone keeps a silent server from holding the only worker.
- **Nothing readable in the queue, the failed jobs or the log.** The job is encrypted, because it holds the address and later one-time links whose tokens are stored only as hashes. An SMTP answer can quote the address, so a failed attempt is replaced by `EmailNotSent`, which keeps the cause's class, code and place but not its message. The log names the email type and the record.
- **`MAIL_MAILER` alone decides.** `log`, the default, writes emails to the local log. `gmail` sends them. Having the credentials changes nothing. With `gmail` and a credential missing, Laravel refuses to boot, every `php artisan` command included, and `npm run dev` starts nothing; both name the missing setting. Turning Gmail off takes effect after a restart and covers the emails still waiting: they are written to the local log, count as sent, and never reach the customer.
- **Credentials** live in `~/.config/damascene-art/gmail.env`, as the Jev key does in its own file ([ADR 0052](0052-laravel-calls-jev-for-review-emotions.md)). `npm run secrets:sync` copies them into `backend/.env` and never writes `MAIL_MAILER`.
- **Addresses reserved for tests** (RFC 2606 and RFC 6761: `example.com`, `.net` and `.org` with their subdomains, `.test`, `.example`, `.invalid`, `.localhost`) get nothing from Gmail. All demo accounts use `example.com`, and Gmail can stop an account from sending for about a day when many of its emails cannot be delivered ([Google](https://support.google.com/mail/answer/22839)).
- **Links** start with `STOREFRONT_URL`, or `APP_URL` when it is empty, never with the host of the request. `APP_URL` could not serve both: the E2E stacks need it for the backend's own image addresses.
- **Tests never reach Gmail.** `phpunit.xml` forces the in-memory mailer, the E2E stacks force a mailer that writes each email to a folder beside the run's database, and a live round forces `log`. All three also ignore a configuration cached with `php artisan config:cache`, which would win over those settings.

## One look for every email

Added by [#381](https://github.com/ASalloum1/Damascene-Art/issues/381). On 2026-12-23 the owner picked design D of six and asked for one change to it that stands: the delivery as labelled fields (name and phone in one row, the whole address in the next). The store's name is "Damascene Art" alone, in Arabic emails too: in the header, at its left edge in both languages, as the sender, and inside Arabic sentences («فعّل حسابك على Damascene Art»). This replaces the header with both names, which the owner had chosen earlier the same day. A title writes the name's direction on a `<span>`. A subject has no markup and gets no invisible direction characters: it starts in Arabic and ends with the name, so it reads in order without them. This covers the emails; the site's own header is a separate change. After the emails had arrived in the owner's Gmail, the owner approved the look of the invoice, inside Syria and abroad, as `order-invoice.blade.php` built it at the end of that day. That view, not the prototype, is the reference for the invoice: no photos, one small red line between the total and the button, and a last sentence at 13px, short enough for one line on a phone in Arabic.

- **One frame.** `resources/views/components/email/layout.blade.php` holds the document, the header and the contact link, and every email gives it a title. The store's name is text, so it stays when pictures are off; `brand.blade.php` beside the frame is the one place that writes it in the header, and where the real logo will go.
- **Colours** come from `App\Support\EmailColors`, a copy of the light palette ([ADR 0053](0053-one-palette-light-and-dark.md)), because an email cannot read CSS variables. A test beside the palette compares the two. `light only` keeps Gmail's phone apps from turning them over for Google accounts ([Google](https://developers.google.com/workspace/gmail/design/css)); in other accounts the turned colours stay readable.
- **Direction** is written out by `App\Support\EmailText`, as `dir="ltr"` or `dir="rtl"` from the first letter. The `<bdi>` of [ADR 0039](0039-user-text-direction.md) does not work here: [Gmail removes it](https://www.caniemail.com/features/html-bdi/), and an Arabic invoice then showed `+963 944 123 456` as `456 123 944 963+`. Subjects and the line an inbox shows use Unicode isolates.
- **The inlay pattern** is a PNG inside the email, because Gmail removes inline SVG. `resources/email/draw.mjs` draws it from the storefront's own component.
- **Fonts** are those of the device: Gmail drops web fonts. Android has one Arabic face for every name, Noto Naskh Arabic.
- **Few words.** The invoice says how the order is paid in one small red line between the total and the button: «الدفع عند الاستلام» in Syria. Abroad it says that we will contact the customer about shipping and payment, until the order leaves, and nothing in that email promises a payment method. The total bar says in small words beside its title that shipping is not included; on a phone, where the two do not fit beside the amount, they stand under it.

Rejected: designs A, B and C of the first round, which did not look like the store, and E and F of the second, which led with the total or with large photos.

## The order invoice repeats what was accepted

Added by [#381](https://github.com/ASalloum1/Damascene-Art/issues/381). An invoice can be sent long after its order, by a retry or because the customer asks for it again, so it reads only what checkout saved: the product facts of [ADR 0009](0009-persist-accepted-order-facts.md), now with the English name, and the site language in `carts.language` (empty on older orders, which means Arabic).

The invoice shows no product photos. They were built first, as small pictures inside the email, and the owner removed them on 2026-12-23: in the owner's Gmail each row had an empty gap and the photos hung at the end as attachments. Why Gmail did that is not known. The header's pattern is embedded in the same way, and Gmail shows it in its place.

## Emails after the order: cancellation, rating, and the invoice again

Added by [#382](https://github.com/ASalloum1/Damascene-Art/issues/382).

- **Cancellation.** The two services that can cancel an order send it, in the transaction of the change. The older status route now decides everything from the locked row. Before, two clicks at once each returned the stock, and would each have sent an email. An order that was already delivered, refused or returned sends nothing when staff later mark it cancelled.
- **Rating request.** Sent with the first delivery recorded for the order and never again, also when staff correct the status and record the delivery a second time. When it leaves, it asks `CustomerReviewService::canRateStore()`, the rule behind the rating endpoint ([ADR 0031](0031-review-moderation-policy.md)), so it does not leave for an order that is rated or no longer counts as received. Its link, `/orders/{id}?rate=store`, only opens the storefront's rating window: rating still needs the customer's own session.
- **The invoice again.** At most `invoice_resends_per_day` (`config/mail.php`) for each order in one calendar day in site time ([ADR 0040](0040-business-day.md)), so "try again tomorrow" is true. The count sits on the order (`carts.invoice_resent_on` and `invoice_resends`), and one conditional update takes each resend, so simultaneous requests cannot pass the limit. That update leaves `updated_at` alone, because it dates older deliveries for returns and ratings.

The resend is queued after the commit, as every email that is the whole action. Its count is saved with the request, so if storing the job then fails, the customer sees an error and that resend is used up.

Rejected for the limit: Laravel's rate limiter. It counts in the cache, which can be cleared, and its day starts at the first request rather than at midnight.

## The E2E stacks run emails inside the request

`MAIL_QUEUE_CONNECTION=sync` makes the stacks run email jobs, and only those, right after the commit of the request that queued them. Other jobs keep waiting in the database queue as before.

A worker was the alternative. It writes to the same SQLite file twice per email, while a portal request that does not take the write lock first holds its read lock from start to finish and writes last. SQLite refuses that late write at once instead of waiting (measured: `database is locked` after 0.1 ms, against a busy timeout of 250 ms), and the person gets an error (a page repeats its session renewal instead, see above). Emails go out just as the page refetches, so tests would fail at random. `EmailDeliveryTest` covers the database queue with Laravel's real worker instead.

`npm run dev` has the same exposure for all its queued jobs, but only for staff actions and a customer's scene: the worker waits for every request, and only a customer's change, a sign-in and a page's session renewal wait for the worker. PostgreSQL ends it.

## Rejected

- **Queueing every email after the commit,** the first version of #380. When storing the job failed there, the customer got an error for an order that existed, and its email was lost.
- **A paid sending service or our own domain:** out of scope for the project (#379).
- **A local mailbox such as Mailpit:** the owner dropped it in #379.
- **A separate queue for emails:** the default queue has one worker either way, and an environment that forgot the new name would strand its emails.
- **Port 587:** it starts unencrypted and upgrades. Port 465 is encrypted from the first byte.
