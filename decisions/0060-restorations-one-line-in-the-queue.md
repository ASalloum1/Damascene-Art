# 0060. Restorations wait in one line in the queue, and their pictures are private

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** the backend between the customer's page and the restoration service: keeping the pictures, moving them through the engine, limits and deletion (#412, ticket #414). The service itself is [ADR 0059](0059-mosaic-restoration-as-its-own-service.md).
- **Changes:** how the queue worker takes SQLite's lock ([ADR 0054](0054-store-emails-through-gmail.md))

## Context

The engine takes one picture at a time and needs a minute for it, sometimes five. The customer goes on browsing meanwhile, and gets the answer on any page that is open.

The application has one queue worker, and it sends all emails too: `npm run dev` starts `queue:listen --tries=1 --timeout=0`, and an unfinished job is given out again after 90 seconds (`retry_after`). It has no scheduler. The database is one SQLite file with one writer at a time. Every new picture must survive a killed worker, a restarted service and a laptop that is switched off.

The photos show the inside of people's homes. The spec promises that only their owner sees them and that deleting is real.

## Decision

**One job moves the whole line, in short steps.** `AdvanceRestorations` asks the service about the running picture, or sends it the next one, and goes back into the queue for 3 to 10 seconds, longer as the picture gets older. No step waits for the engine, so an email never does either.

- **The job releases itself and never starts its successor.** The database queue puts a released job back in one transaction, and gives a killed worker's job to the next worker. A successor could be lost, or doubled.
- **A token says which job counts.** Every start of the line writes a new token into the one row of `restoration_line`, and a job with an older one ends at its next step. So a start is always allowed, and there is never a second line.
- **A line that stopped starts again** when an owner looks at a waiting picture, or when `restorations:tidy` runs (every five minutes where there is a scheduler, once at each start of `npm run dev`). It counts as stopped after 150 seconds without a step or a start.
- **The states live in `restorations`, not in the job.** Each change is written only while the row is as the step found it. A picture that was deleted or finished meanwhile stays so, and a late proposal is thrown away.
- **A lost picture is sent once more.** A service that was restarted does not know the picture. It goes back to its place in the line one time, and after a second loss it is `failed`. While the service does not answer, a running picture waits one minute. A picture that would only start then fails at once, and its owner can repeat it without a new upload.
- **A pause of the line is no outage of the service.** When everything was off, the worker is back before the service has checked itself. A step that comes more than 15 seconds after the last one, while a picture waits, is the first after such a pause: from there the service has its minute again, for a running picture and for a waiting one. The row keeps the last step apart from the last start, because the customer's page may start the line before the worker takes its first step.

**Limits are kept by the database.** A partial unique index allows one picture in preparation per customer, whatever two requests do at the same moment. The number of new pictures of a day is one counter per customer and business day, raised in the transaction that saves the picture. It is a counter because a customer could otherwise delete pictures to send more.

**Sending is not one transaction.** Turning and shrinking a phone photo takes up to two seconds, and ADR 0054 allows a customer's change 500 ms with the lock. So this one route prepares the pictures first and then saves in a short transaction of its own, like signing in with Google (ADR 0057).

**The pictures are private files.**

- They are on Laravel's private disk, in a folder with a random name per picture. The only way to one is a route that checks the customer's session, and no cache keeps the answer.
- Of the upload only the pixels are kept: turned upright, at most 1600 px (the largest size the engine was measured at), written again as a JPEG. The place, the phone and the original file are gone.
- The damage is a file of its own, never painted into the photo.
- The proposal is kept as JPEG too, a quarter of the size of the engine's PNG.
- Deleting removes the row and the files and tells the engine to stop. `restorations:tidy` removes folders that a crash left without a row.
- The admin's table tool shows no rows of these tables.

**The worker locks SQLite only when nobody else is reading or writing.** When this was decided, a staff request read first and wrote last. SQLite refuses such a write at once while anybody else holds or waits for the write lock, and the staff member got an error. Since 2026-12-27 staff take the lock first too ([ADR 0054](0054-store-emails-through-gmail.md)), and the late write that is left is a page's session renewal. The worker held or waited for the lock about twice per job. `PoliteSqliteConnection` takes the whole file at once or nothing, and tries again a few milliseconds later. Those who come meanwhile wait up to their own `DB_BUSY_TIMEOUT`, and readers now wait too: `IMMEDIATE` let them in until the commit. During a transaction of 400 ms a plain read was refused after 251 ms, with the wait of 250 ms that was usual then (2 seconds since 2026-12-27). The worker's own last 1.6 ms at the median and 9.6 ms at most, and they must stay that short: no call to a service, and no work that could be done before. It applies to the transactions of every queued job, so emails refuse fewer staff writes too.

- **It waits longer than the longest scene.** A customer's scene keeps its read lock while the scene service draws, 36 to 60 seconds and at most `SCENE_SERVICE_TIMEOUT` (ADR 0054). Nobody can commit meanwhile, so a worker that insists gains nothing, but the scene's own save is then refused after the picture was paid for. So the patience is that timeout and 20 seconds more; `DB_QUEUE_PATIENCE` sets another one. After the first 2 seconds it tries only every 50 to 100 ms, because each try holds the lock for a moment. Since 2026-12-27 a scene that is being drawn holds no lock any more (ADR 0054, "A scene being drawn holds nothing"). The long patience stays: it costs nothing, and any other long request is met in the same way.
- **After that it insists, and a refusal leaves nothing behind.** It asks for the whole file (`EXCLUSIVE`) and waits up to 5 seconds with the lock in its hand, because an email must leave in the end. If that is refused too, the job stays in the queue and the worker asks again. With `IMMEDIATE`, as before, the refusal came at the end of the transaction, where Laravel does not roll back, and a worker that keeps running kept the store locked.
- **Only a transaction waits like this,** so a queued job puts even a single write into one. The translations of names and branch texts, the ranking of similar products and the pause of the review analysis did not, and do now. Laravel's own single writes stay as they are: it releases a unique job's lock, records a failed job and deletes an expired cache entry without a transaction, and each of these can still refuse somebody else's write.
- **Such a wait is no outage of the restoration service.** Nobody asks the service meanwhile. The first missing answer is noted with the time after the wait, and a step with the time before it, so a long wait counts as a pause of the line. If it takes more than 150 seconds, the customer's page may start the line again, and one of the two jobs ends.

## Measured

On the development laptop on 2026-12-26, with the worker of `npm run dev` and a stand-in service that takes 60 seconds per picture. The polite worker still insisted after 2 seconds then, and had none of the longer patience above. Three customers were in the line. Each run took 45 seconds, and the staff member wrote either every 100 ms or without a pause.

| Staff writes refused | No restoration | Restoration, worker as in ADR 0054 | Restoration, polite worker |
| --- | --- | --- | --- |
| One every 100 ms | 0 of 450 | 1 of 450 | 0 of 450 |
| Without a pause | 0 of 2,563 | 7 of 2,564 | 0 of 2,572 |

What this can show: only a transaction of the worker refuses a staff write, and it makes two or three in each step of the line, every 3 to 10 seconds. The row without a pause meets the most of them, so 7 against 0 says that the polite worker helps, but not by how much: it is one run each. The row with one write every 100 ms says nothing, 1 against 0 is chance.

What it did not measure: staff actions that also send an email, customers' changes, a scene being drawn beside a restoration (later, with scenes of 9 to 18 seconds: 0 of 10 drawn scenes were saved beside the old worker and 2 of 9 beside this first polite one), and a server that answers several requests at once.

The worker found a free moment every time, also beside the writes without a pause. Three open pages that asked for their pictures every 3 seconds changed nothing. (The laptop's server answered one request at a time then, so there only the worker could be in a staff request's way. Since 2026-12-28 it answers several, [ADR 0029](0029-one-command-dev-launcher.md); requests that write wait for each other, ADR 0054.)

A small chance stays, because each try holds the lock for some microseconds: in a loop made to meet it, 12 of 27,595 writes were refused.

**The worker as it is now.** On commit `6efae58c8`, one run each, against the same code with the worker's connection of ADR 0054. The first five rows are one run of 60 seconds with everything at the same time and a stand-in service that takes 20 seconds per picture; the expenses were written without a pause. The last two are runs of 5.5 and 7 minutes with one scene after another from a stand-in service, while a restoration was in the line.

| | Worker as in ADR 0054 | Polite worker |
| --- | --- | --- |
| Staff writes refused (expenses) | 26 of 2,408 | 0 of 2,431 |
| Staff replies (they send an email) refused | 0 of 72 | 0 of 72 |
| Customers' changes refused | 0 of 450 | 0 of 448 |
| Emails that left, sent twice, delay (median, most) | 72 of 72, 0, 1.8 s, 3.4 s | 72 of 72, 0, 1.8 s, 3.3 s |
| The restoration | ready, sent to the service once | ready, sent to the service once |
| Scenes of 36 to 60 seconds: drawn and saved | 0 of 7 | 7 of 7 |
| Scenes of 100 to 170 seconds: drawn and saved | 1 of 4 | 3 of 3 |

In one comparison readers waited no longer beside it than beside the other worker, although a transaction of its own keeps them out for longer. With twenty emails in a row and six parts of the test suite keeping the disk busy, 7 of 759 reads beside the polite worker waited longer than the 250 ms a request allowed then, and 6 of 499 beside the other one. Of the writes after those reads 1 was refused beside the polite worker and 279 beside the other one.

A scene that is drawn and not saved is paid for and lost. While one is drawn, the line of restorations and the emails wait for it.

Everything below was measured with the first version of the polite worker.

- **Emails:** one every 4 seconds left after 1.7 seconds at the median and 2.9 at most without a restoration, 1.8 and 3.4 with one.
- **Worker killed in the middle of a step:** the picture was ready after 102 seconds instead of 45, because the queue waits 90 seconds before it gives the job out again. It was sent to the engine once. An email left 0.2 seconds after the new worker started.
- **Everything killed at once and started again:** sent to the engine a second time, one proposal, counted once.
- **Service killed twice:** `failed` 2 seconds after its second start.
- **The largest phone photo** (48 megapixels, exactly 10 MB, progressive, lying on its side): accepted in 2.3 seconds. The PHP process reached 405 MB. The largest that is accepted at all, 65 megapixels: 2.5 seconds and 511 MB.
- **The real engine, from the API:** that photo was finished 58 seconds after sending. A box that was not found asked for its corners after 6 seconds and was finished 13 seconds after they came. A picture deleted while the engine worked was gone at once, and the engine stopped 2 seconds later.

## Alternatives rejected

- **One job per picture that waits for the engine.** The simplest code, but every email would wait up to five minutes behind each picture, and after 90 seconds the queue would give the same picture out again.
- **A queue and a worker of its own for restorations.** Emails would be free of them without any steps. But it is one more process in `npm run dev`, in the E2E stacks and on a server, and one more writer to SQLite. The engine takes one picture at a time, so a second worker gains no speed.
- **The scheduler asks the service every few seconds.** Nothing runs it on the laptop, where the defense is.
- **The service calls Laravel when it is done.** It needs a route that is open to the service, and a restarted service would forget to call.
- **Fewer steps instead of a polite worker.** It only divides the refused writes and makes every picture come later.
- **The write lock first for every staff request**, as customers' changes do. It ends the refusals for good, but touches every staff route, so it was left out here. It was built after all on 2026-12-27, for every save of the staff (ADR 0054).
- **Pictures on the public disk behind a random name,** as the scene editor does. Whoever gets the address sees the picture, also after its owner has signed out.

## Consequences

- The queue must stay on the store's own database for "saved together" to hold, as in ADR 0054. On another queue the job is sent after the commit, and a line whose job got lost in between starts again as described above.
- The worker's transactions behave differently from everybody else's, only for `php artisan queue:work` and only on SQLite.
- The protection needs SQLite's rollback journal, its default and ours (`journal_mode` in `config/database.php`). In WAL mode the worker gets in beside a request that has read, and SQLite then refuses that request's write ([SQLite on transactions](https://www.sqlite.org/lang_transaction.html)).
- PHP needs `gd` and `exif`.
- An uploaded phone photo needs up to about half a gigabyte for two seconds. Several at the same moment add up: the laptop's server takes as many at once as it has workers ([ADR 0029](0029-one-command-dev-launcher.md)).
- The E2E stacks run no queue worker, so a test there has to run the line's steps itself.

## To remove with PostgreSQL (map #152)

The owner approved the worker's waiting on 2026-12-27, as a rule for SQLite only: an email that leaves a little later is better than a staff member's lost save. On PostgreSQL a writer keeps nobody else from reading, or from writing other rows, so these go:

- `PoliteSqliteConnection` and `PatientDatabaseConnector`, with the block in `AppServiceProvider` that installs them (`letTheQueueWorkerWaitForSqlite`)
- `patience` in `config/queue.php`, with `DB_QUEUE_PATIENCE`
- the rule that every save of customers and staff takes the write lock first (ADR 0054), with `ONLY_READ` and `PAGES_THAT_WRITE` in `BootstrapPortalSession`, the repeated renewal of a page's session, `noticeLateWrites` in `tests/TestCase.php`, `StaffWritesOnSqliteTest` and `CustomerWritesOnSqliteTest`
- the worker's lock tests in `EmailOnSqliteTest`, and the cases about a busy store in `RestorationOnSqliteTest` and `RestorationRequestOnSqliteTest`
- the rule that a queued job puts even a single write into a transaction, with `FindsWritesOutsideTransactions` and its line in `AGENTS.md`

These stay useful there: asking a service before the transaction and never inside it (`QueuedJobWritesTest`), the short transactions, the one job that moves the line with its token, the partial unique index and the day's counter, and the tests that send at the same moment, which must then run on PostgreSQL.
