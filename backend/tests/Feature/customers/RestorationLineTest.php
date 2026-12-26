<?php

namespace Tests\Feature\customers;

use App\Mail\AccountExistsMail;
use App\Models\Restoration;
use App\Models\User;
use App\Services\restorations\RestorationLine;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use RuntimeException;
use Tests\Concerns\SendsRestorations;
use Tests\Fakes\FakeMosaicEngine;
use Tests\TestCase;

/**
 * #414: the queue moves the pictures through the engine one after another, in short steps. The engine
 * is a fake with the service's answers; the worker is the one of `npm run dev`, one job at a time.
 */
class RestorationLineTest extends TestCase
{
    use RefreshDatabase;
    use SendsRestorations;

    private FakeMosaicEngine $engine;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        config(['queue.default' => 'database']);
        $this->engine = new FakeMosaicEngine;
        $this->freezeSecond();
    }

    public function test_a_picture_goes_through_the_engine_to_its_owner(): void
    {
        $this->signedInCustomer();
        $id = $this->send()->assertStatus(202)->json('data.restoration.id');
        $this->assertSame([], $this->engine->received);

        $this->step(0);
        $this->assertSame('processing', $this->restoration($id)['status']);
        $this->assertSame('red green / blue yellow', $this->seenIn(imagecreatefromstring($this->engine->received[0]['photo'])));
        $this->assertSame('white', $this->colourAt(imagecreatefromstring($this->engine->received[0]['mask']), 200, 150));
        $this->assertNull($this->engine->received[0]['corners']);

        $this->step();
        $this->assertSame('processing', $this->restoration($id)['status']);

        $this->engine->finish('ready', ['damage_share' => 0.21, 'coverage' => 1.0], $this->restored());
        $this->step();
        $ready = $this->restoration($id);
        $this->assertSame('ready', $ready['status']);
        $this->assertSame(0.21, $ready['damage_share']);
        $this->assertNotNull($ready['finished_at']);
        $this->assertSame('yellow yellow / yellow yellow', $this->seenIn($this->picture($ready['proposal_url'])));
        $this->assertSame('red green / blue yellow', $this->seenIn($this->picture($ready['photo_url'])));

        // The engine keeps nothing of it, and the line stops by itself.
        $this->assertSame(['job-1'], $this->engine->forgotten);
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(0, DB::table('failed_jobs')->count());
    }

    /**
     * The engine's codes, and what the customer gets. The share of the lid explains a refusal.
     *
     * @param  array<string, mixed>  $more
     */
    #[TestWith(['corners_not_found', [], 'needs_corners', null, null])]
    #[TestWith(['damage_too_large', ['damage_share' => 0.47], 'rejected', 'damage_too_large', 0.47])]
    #[TestWith(['image_unsuitable', ['damage_share' => 0.05], 'rejected', 'image_unsuitable', 0.05])]
    #[TestWith(['image_unsuitable', [], 'rejected', 'image_unsuitable', null])]
    #[TestWith(['error', [], 'failed', null, null])]
    #[TestWith(['a_code_of_tomorrow', [], 'failed', null, null])]
    public function test_every_end_of_the_engines_work_reaches_the_customer(string $code, array $more, string $status, ?string $reason, ?float $share): void
    {
        $id = $this->signInAndStart();
        $this->engine->finish($code, $more);

        $this->step();

        $end = $this->restoration($id);
        $this->assertSame([$status, $reason, $share, null], [$end['status'], $end['reason'], $end['damage_share'], $end['proposal_url']]);
        $this->assertSame(['job-1'], $this->engine->forgotten);
        $this->assertSame(0, DB::table('jobs')->count(), 'The line goes on without a picture.');
    }

    /** A refusal of the photo is the photo's; an error is ours, and the customer can repeat it. */
    #[TestWith(['image_unsuitable', 'rejected', 'image_unsuitable'])]
    #[TestWith(['damage_too_large', 'rejected', 'damage_too_large'])]
    #[TestWith(['error', 'failed', null])]
    public function test_a_picture_that_the_engine_refuses_at_once_ends_too(string $code, string $status, ?string $reason): void
    {
        $this->signedInCustomer();
        $id = $this->send()->json('data.restoration.id');
        $this->engine->refusal = ['code' => $code, 'detail' => 'test'];

        $this->step(0);

        $end = $this->restoration($id);
        $this->assertSame([$status, $reason], [$end['status'], $end['reason']]);
        $this->assertNotNull($end['finished_at']);
        $this->assertSame(0, DB::table('jobs')->count());
    }

    public function test_a_busy_engine_never_fails_a_picture(): void
    {
        $this->signedInCustomer();
        $id = $this->send()->json('data.restoration.id');
        $this->engine->busy = true;
        foreach (range(1, 100) as $step) {
            $this->step();
        }
        $this->assertSame('queued', $this->restoration($id)['status']);

        $this->engine->busy = false;
        $this->step();

        $this->assertSame('processing', $this->restoration($id)['status']);
    }

    public function test_a_picture_sent_while_the_engine_is_down_is_kept_and_failed(): void
    {
        $this->signedInCustomer();
        $this->engine->down = true;
        $sent = $this->send()->assertStatus(202)->json('data.restoration');

        $this->step(0);

        $this->assertSame(['failed', null], [$this->restoration($sent['id'])['status'], $this->restoration($sent['id'])['reason']]);
        $this->assertSame('red green / blue yellow', $this->seenIn($this->picture($sent['photo_url'])));
        $this->assertSame(0, DB::table('jobs')->count());
    }

    #[TestWith(['services.mosaic.api_key'])]
    #[TestWith(['services.mosaic.url'])]
    public function test_without_a_key_or_an_address_nothing_is_sent(string $setting): void
    {
        config([$setting => ' ']);
        $this->signedInCustomer();
        $id = $this->send()->json('data.restoration.id');

        $this->step(0);

        $this->assertSame('failed', $this->restoration($id)['status']);
        Http::assertNothingSent();
    }

    public function test_an_engine_that_comes_back_within_a_minute_goes_on_with_the_picture(): void
    {
        $id = $this->signInAndStart();
        foreach (range(1, 2) as $outage) {
            $this->engine->down = true;
            foreach (range(1, 5) as $step) {
                $this->step();
            }
            $this->engine->down = false;
            $this->step();
            $this->assertSame('processing', $this->restoration($id)['status']);
        }

        $this->engine->finish('ready', picture: $this->restored());
        $this->step();

        $this->assertSame('ready', $this->restoration($id)['status']);
        $this->assertCount(1, $this->engine->received);
    }

    public function test_an_engine_that_stays_away_fails_the_picture_after_a_minute(): void
    {
        $id = $this->signInAndStart();
        $this->engine->down = true;
        foreach (range(1, 6) as $step) {
            $this->step();
            $this->assertSame('processing', $this->restoration($id)['status']);
        }

        $this->step();

        $this->assertSame('failed', $this->restoration($id)['status']);
        $this->assertSame(0, DB::table('jobs')->count());
    }

    /** It is asked for the picture and is gone: the proposal is not lost. */
    public function test_a_proposal_that_could_not_be_fetched_is_fetched_by_the_next_step(): void
    {
        $id = $this->signInAndStart();
        $this->engine->finish('ready', picture: $this->restored());
        $this->engine->meanwhile = fn () => $this->engine->down = true;
        $this->step();
        $this->assertSame('processing', $this->restoration($id)['status']);

        $this->engine->down = false;
        $this->step();

        $this->assertSame('ready', $this->restoration($id)['status']);
    }

    public function test_a_proposal_that_is_no_picture_fails(): void
    {
        $id = $this->signInAndStart();
        $this->engine->finish('ready', picture: 'not a picture');

        $this->step();

        $this->assertSame(['failed', null], [$this->restoration($id)['status'], $this->restoration($id)['proposal_url']]);
    }

    /** Its jobs live in memory, so after a restart it does not know the picture. */
    public function test_a_restarted_engine_gets_the_picture_once_more_and_then_it_fails(): void
    {
        $id = $this->signInAndStart();
        $this->signedInCustomer('second@example.com');
        $this->send()->assertStatus(202);
        $this->signInAgain();

        $this->engine->restart();
        $this->step();
        $this->assertSame('processing', $this->restoration($id)['status']);
        $this->assertCount(2, $this->engine->received);
        $this->assertSame($this->engine->received[0], $this->engine->received[1], 'It lost its place to a later picture.');

        $this->engine->restart();
        $this->step();
        $this->assertSame('failed', $this->restoration($id)['status']);
    }

    public function test_a_picture_that_never_ends_is_given_up_and_the_engine_is_freed(): void
    {
        $id = $this->signInAndStart();
        $this->step(config('services.mosaic.give_up_after'));
        $this->assertSame('processing', $this->restoration($id)['status']);

        $this->step();

        $this->assertSame('failed', $this->restoration($id)['status']);
        $this->assertSame(['job-1'], $this->engine->forgotten);
    }

    /** The worker was off for an hour: an answer that is there counts more than the time that passed. */
    public function test_a_proposal_that_waited_long_is_still_taken(): void
    {
        $id = $this->signInAndStart();
        $this->engine->finish('ready', picture: $this->restored());

        $this->step(3600);

        $this->assertSame('ready', $this->restoration($id)['status']);
    }

    public function test_the_queue_takes_an_email_between_two_steps(): void
    {
        $id = $this->signInAndStart();
        $this->travel(1)->seconds();
        Mail::to('reader@example.com')->send(new AccountExistsMail(null));

        $this->runWorker();

        $this->assertCount(1, $this->emailsTo('reader@example.com'));
        $this->assertSame('processing', $this->restoration($id)['status']);
        $line = DB::table('jobs')->sole();
        $this->assertNull($line->reserved_at, 'The line holds the worker.');
        $this->step();
        $this->engine->finish('ready', picture: $this->restored());
        $this->step();
        $this->assertSame('ready', $this->restoration($id)['status']);
    }

    /** Each step costs the store two writes, so a slow picture is asked about less often. */
    public function test_a_slow_picture_is_asked_about_less_often(): void
    {
        $this->signInAndStart();
        $wait = fn (): int => DB::table('jobs')->value('available_at') - now()->timestamp;

        $this->assertSame(3, $wait());
        $this->step(50);
        $this->assertSame(5, $wait());
        $this->step(300);
        $this->assertSame(10, $wait());
    }

    public function test_the_pictures_of_several_customers_go_one_after_another(): void
    {
        $ids = [];
        foreach (['first', 'second', 'third'] as $name) {
            $this->signedInCustomer($name.'@example.com');
            $ids[$name] = $this->send()->assertStatus(202)->json('data.restoration.id');
            $this->travel(1)->seconds();
        }
        $statuses = fn (): array => Restoration::query()->orderBy('id')->get()->map(fn ($restoration): string => $restoration->status->value)->all();

        $this->step(0);
        $this->assertSame(['processing', 'queued', 'queued'], $statuses());
        $this->engine->finish('ready', picture: $this->restored());
        $this->step();
        $this->assertSame(['ready', 'processing', 'queued'], $statuses());
        $this->engine->finish('image_unsuitable');
        $this->step();
        $this->assertSame(['ready', 'rejected', 'processing'], $statuses());
        $this->engine->finish('ready', picture: $this->restored());
        $this->step();
        $this->assertSame(['ready', 'rejected', 'ready'], $statuses());
        $this->assertCount(3, $this->engine->received);
    }

    /** The queue gives the job to the next worker after `retry_after`. */
    public function test_a_killed_worker_does_not_end_the_line(): void
    {
        $id = $this->signInAndStart();
        $this->travel(3)->seconds();
        $this->assertNotNull(Queue::pop(), 'The worker has the step when it is killed.');
        $this->engine->finish('ready', picture: $this->restored());

        $this->travel(config('queue.connections.database.retry_after') - 1)->seconds();
        $this->runWorker();
        $this->assertSame('processing', $this->restoration($id)['status']);
        $this->travel(1)->seconds();
        $this->runWorker();

        $this->assertSame('ready', $this->restoration($id)['status']);
        $this->assertCount(1, $this->engine->received);
        $this->assertSame(0, DB::table('jobs')->count());
    }

    public function test_however_often_the_line_is_started_one_job_moves_it(): void
    {
        $id = $this->signInAndStart();
        foreach (range(1, 4) as $start) {
            $this->app->make(RestorationLine::class)->start();
        }
        $this->assertSame(5, DB::table('jobs')->count());
        $calls = Http::recorded()->count();

        $this->step();

        $this->assertSame(1, DB::table('jobs')->count());
        $this->assertSame(1, Http::recorded()->count() - $calls, 'The older jobs took a step too.');

        // A new picture comes while a step waits for the engine.
        $this->engine->meanwhile = fn () => $this->app->make(RestorationLine::class)->start();
        $this->step();
        $this->assertNull($this->engine->meanwhile);
        $this->assertSame(1, DB::table('jobs')->count());
        $this->engine->finish('ready', picture: $this->restored());
        $this->step();
        $this->assertSame('ready', $this->restoration($id)['status']);
    }

    /** SQLite refuses a write while another writer keeps it waiting too long. */
    public function test_a_step_that_fails_is_tried_again(): void
    {
        $id = $this->signInAndStart();
        $this->engine->finish('ready', picture: $this->restored());
        $refused = 0;
        DB::beforeExecuting(function (string $query) use (&$refused): void {
            if ($refused === 0 && str_starts_with($query, 'update "restorations"')) {
                $refused++;
                throw new RuntimeException('database is locked');
            }
        });

        $this->step();
        $this->assertSame([1, 'processing'], [$refused, $this->restoration($id)['status']]);
        $this->step();

        $ready = $this->restoration($id);
        $this->assertSame('ready', $ready['status']);
        $this->picture($ready['proposal_url']);
        $this->assertCount(3, Storage::disk('local')->allFiles(), 'The refused step left its proposal behind.');
    }

    /** `npm run dev` runs no scheduler, so the customer's own page starts a line that lost its job. */
    #[TestWith([''])]
    #[TestWith(['/{id}'])]
    public function test_looking_at_a_waiting_picture_starts_a_line_that_stopped(string $page): void
    {
        $id = $this->signInAndStart();
        DB::table('jobs')->delete();
        $page = '/api/customers/restorations'.str_replace('{id}', (string) $id, $page);

        $this->travel(149)->seconds();
        $this->getJson($page)->assertOk();
        $this->assertSame(0, DB::table('jobs')->count(), 'A line that may still go on was started again.');
        $this->travel(2)->seconds();
        $this->getJson($page)->assertOk();
        $this->getJson($page)->assertOk();
        $this->assertSame(1, DB::table('jobs')->count());

        $this->engine->finish('ready', picture: $this->restored());
        $this->step(0);
        $this->assertSame('ready', $this->restoration($id)['status']);
        $this->travel(1)->hours();
        $this->getJson($page)->assertOk();
        $this->assertSame(0, DB::table('jobs')->count(), 'Nobody waits, and the line was started.');
    }

    /**
     * The laptop was switched off while the service had just gone, and the worker starts before the service is
     * ready. The hour in between is no outage, whoever starts the line again first.
     */
    #[DataProvider('whoeverComesFirst')]
    public function test_a_running_picture_goes_on_after_everything_was_off(callable $comesFirst): void
    {
        $id = $this->signInAndStart();
        $this->engine->down = true;
        $this->step();
        $this->engine->restart();
        $this->travel(1)->hours();
        $comesFirst($this);

        $this->step(0);
        foreach (range(1, 5) as $step) {
            $this->step();
        }
        $this->assertSame('processing', $this->restoration($id)['status']);
        $this->engine->down = false;
        $this->step();

        $this->assertSame('processing', $this->restoration($id)['status']);
        $this->assertCount(2, $this->engine->received);
        $this->engine->finish('ready', picture: $this->restored());
        $this->step();
        $this->assertSame('ready', $this->restoration($id)['status']);
    }

    #[DataProvider('whoeverComesFirst')]
    public function test_a_waiting_picture_keeps_its_place_while_everything_starts(callable $comesFirst): void
    {
        $this->signedInCustomer();
        $id = $this->send()->assertStatus(202)->json('data.restoration.id');
        $this->engine->down = true;
        $this->travel(1)->hours();
        $comesFirst($this);

        $this->step(0);
        foreach (range(1, 5) as $step) {
            $this->step();
        }
        $this->assertSame('queued', $this->restoration($id)['status']);
        $this->engine->down = false;
        $this->step();

        $this->assertSame('processing', $this->restoration($id)['status']);
        $this->assertCount(1, $this->engine->received);
    }

    /** @return array<string, array{callable(self): mixed}> */
    public static function whoeverComesFirst(): array
    {
        return [
            'the worker' => [fn () => null],
            'the customer' => [fn (self $test) => $test->getJson('/api/customers/restorations')->assertOk()],
            'the tidying' => [fn (self $test) => $test->artisan('restorations:tidy')->assertSuccessful()->run()],
            'another customer' => [fn (self $test) => $test->app->make(RestorationLine::class)->start()],
        ];
    }

    #[TestWith(['queued'])]
    #[TestWith(['processing'])]
    public function test_a_service_that_does_not_come_back_with_the_rest_fails_the_picture_after_a_minute(string $status): void
    {
        $this->signedInCustomer();
        $id = $this->inState($status);
        $this->engine->down = true;
        $this->travel(1)->hours();

        $this->step(0);
        foreach (range(1, 5) as $step) {
            $this->step();
        }
        $this->assertSame($status, $this->restoration($id)['status']);
        $this->step();

        $this->assertSame('failed', $this->restoration($id)['status']);
        $this->assertSame(0, DB::table('jobs')->count());
    }

    /**
     * The worker lets a scene finish before it writes, for minutes (PoliteSqliteConnection). Nobody asks the
     * service meanwhile, so that wait is no outage of it: neither before the first missing answer is noted nor after.
     */
    #[TestWith([2])]
    #[TestWith([3])]
    public function test_a_wait_for_the_database_is_no_outage_of_the_service(int $waitingTransaction): void
    {
        $id = $this->signInAndStart();
        $this->engine->down = true;
        $transactions = 0;
        $outside = DB::transactionLevel();
        // Of this step: 1 takes the job, 2 notes the missing answer, 3 ends the step.
        DB::connection()->beforeStartingTransaction(function () use (&$transactions, $outside, $waitingTransaction): void {
            if (DB::transactionLevel() === $outside && ++$transactions === $waitingTransaction) {
                $this->travel(100)->seconds();
            }
        });

        $this->step(3);
        $this->assertSame(3, $transactions);
        $this->step();
        $this->assertSame('processing', $this->restoration($id)['status']);

        $this->engine->down = false;
        $this->engine->finish('ready', picture: $this->restored());
        $this->step();
        $this->assertSame('ready', $this->restoration($id)['status']);
    }

    /** An hour without a picture is no pause: only a service that starts together with the line gets time. */
    public function test_a_picture_sent_after_a_quiet_hour_while_the_service_is_off_fails_at_once(): void
    {
        $this->signedInCustomer();
        $this->inState('ready');
        $this->travel(1)->hours();
        $this->engine->down = true;
        $id = $this->send()->assertStatus(202)->json('data.restoration.id');

        $this->step(3);

        $this->assertSame('failed', $this->restoration($id)['status']);
    }

    /** The queue gives up a job that it could not even take, when SQLite was too busy. */
    public function test_a_line_whose_job_the_queue_gave_up_goes_on(): void
    {
        $id = $this->signInAndStart();
        $this->travel(3)->seconds();
        Queue::pop()->fail(new RuntimeException('database is locked'));
        $this->engine->finish('ready', picture: $this->restored());

        $this->step();

        $this->assertSame('ready', $this->restoration($id)['status']);
    }

    /** Only a transaction of the worker leaves staff requests alone (PoliteSqliteConnection, EmailOnSqliteTest). */
    public function test_every_write_of_the_line_is_part_of_a_transaction(): void
    {
        $id = $this->signInAndStart();
        $alone = [];
        $outside = DB::transactionLevel();
        DB::listen(function (QueryExecuted $query) use ($outside, &$alone): void {
            if (! preg_match('/^select/i', $query->sql) && $query->connection->transactionLevel() === $outside) {
                $alone[] = $query->sql;
            }
        });

        $this->engine->down = true;
        $this->step();
        $this->engine->down = false;
        $this->step();
        $this->engine->restart();
        $this->step();
        $this->travel(10)->seconds();
        Queue::pop()->fail(new RuntimeException('database is locked'));
        $this->step();
        $this->engine->finish('ready', picture: $this->restored());
        $this->step();

        $this->assertSame('ready', $this->restoration($id)['status']);
        $this->assertSame([], array_values(array_filter($alone, fn (string $sql): bool => ! str_contains($sql, 'failed_jobs'))));
    }

    private function signInAndStart(): int
    {
        $this->signedInCustomer();

        return $this->sendAndStart();
    }

    private function signInAgain(string $email = 'customer@example.com'): void
    {
        $this->signInPortal(User::query()->where('email', $email)->sole());
    }
}
