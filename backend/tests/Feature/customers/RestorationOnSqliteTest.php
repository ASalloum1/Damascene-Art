<?php

namespace Tests\Feature\customers;

use App\Models\Restoration;
use App\Services\restorations\DamageMask;
use App\Services\restorations\RestorationPictures;
use App\Services\restorations\UprightPhoto;
use Closure;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use PDO;
use PHPUnit\Framework\Attributes\TestWith;
use Symfony\Component\Process\Process;
use Tests\Concerns\SendsRestorations;
use Tests\Concerns\UsesSqliteFile;
use Tests\TestCase;

/**
 * #414 on a real SQLite file, where only one can write at a time: sending a picture beside other writers
 * and beside itself. The other restoration requests have their cases in CustomerWritesOnSqliteTest.
 */
class RestorationOnSqliteTest extends TestCase
{
    use SendsRestorations;
    use UsesSqliteFile {
        setUp as private setUpSqliteFile;
    }

    protected function setUp(): void
    {
        $this->setUpSqliteFile();
        Storage::fake('local');
    }

    public function test_sending_a_picture_waits_out_another_request_that_is_writing(): void
    {
        $this->signedInCustomer();
        $writer = null;
        $this->beforePicturesAreStored(function () use (&$writer): void {
            $writer = $this->holdWriteLockFor(300);
        });

        $this->send()->assertStatus(202);

        $this->assertSame(0, $writer->wait(), $writer->getErrorOutput());
        $this->assertSame(1, DB::table('jobs')->count());
    }

    /** Opening a phone photo takes a second. Nothing is locked meanwhile, not even against a commit. */
    public function test_somebody_else_writes_while_a_picture_is_prepared(): void
    {
        $this->signedInCustomer();
        $this->beforePicturesAreStored(fn () => $this->otherRequest()->exec("INSERT INTO cache (key, value, expiration) VALUES ('other', '1', 1)"));

        $this->send()->assertStatus(202);

        $this->assertDatabaseHas('cache', ['key' => 'other']);
    }

    /** A writer refuses our first write, and a reader refuses our commit. */
    #[TestWith(['BEGIN IMMEDIATE'])]
    #[TestWith(['BEGIN; SELECT count(*) FROM users'])]
    public function test_a_store_that_stays_busy_says_so_and_keeps_nothing_of_the_picture(string $holds): void
    {
        $this->signedInCustomer();
        DB::statement('PRAGMA busy_timeout = 20');
        $other = $this->otherRequest();
        $held = null;
        $this->beforePicturesAreStored(function () use ($other, $holds, &$held): void {
            foreach (explode('; ', $holds) as $statement) {
                $held = $other->query($statement);
                $held->fetch();
            }
        });

        $this->withHeader('Accept-Language', 'en')->send()->assertStatus(503)
            ->assertHeader('Retry-After', '1')
            ->assertExactJson(['error_code' => 'store_busy', 'message' => 'The store is busy right now. Try again in a moment.']);

        $held = null;
        $other->exec('ROLLBACK');
        $this->assertSame([], Storage::disk('local')->allFiles());
        $this->assertSame(0, Restoration::query()->count());
        $this->getJson('/api/customers/restorations')->assertJsonPath('data.limits.left_today', config('services.mosaic.per_day'));
        $this->send()->assertStatus(202);
    }

    /** The list may start a stopped line, which writes. Somebody else's write must not cost the customer the list. */
    public function test_the_list_is_shown_while_somebody_else_writes_and_the_line_has_stopped(): void
    {
        $this->signedInCustomer();
        $this->send()->assertStatus(202);
        DB::table('jobs')->delete();
        $this->travel(151)->seconds();
        DB::statement('PRAGMA busy_timeout = 20');
        $other = $this->otherRequest();
        $other->exec('BEGIN IMMEDIATE');
        $list = fn () => $this->getJson('/api/customers/restorations', ['X-Portal-Activity' => 'passive'])->assertOk()->assertJsonPath('data.restorations.0.status', 'queued');

        $list();
        $this->assertSame(0, DB::table('jobs')->count());
        $other->exec('ROLLBACK');
        $list();

        $this->assertSame(1, DB::table('jobs')->count());
    }

    public function test_of_pictures_sent_at_the_same_moment_one_is_taken(): void
    {
        [, $customer] = $this->createCustomer();

        $answers = $this->sendFromProcesses(6, $customer->id, 'once');

        $this->assertSame(['restoration_in_progress' => 5, 'taken' => 1], $answers);
        $this->assertSame(1, Restoration::query()->count());
        $this->assertSame(1, (int) DB::table('restoration_days')->sum('sent'));
        $this->assertCount(2, $this->filesOfProcesses(), 'A refused picture was kept.');
    }

    /** Each deletes its picture and sends the next one. */
    public function test_however_many_send_at_once_no_more_than_a_days_pictures_are_taken(): void
    {
        [, $customer] = $this->createCustomer();

        $answers = $this->sendFromProcesses(4, $customer->id, 'until the day ends');

        $perDay = config('services.mosaic.per_day');
        $this->assertSame([$perDay, 4], [$answers['taken'], $answers['daily_limit_reached']]);
        $this->assertSame($perDay, (int) DB::table('restoration_days')->sum('sent'));
        $this->assertSame([], $this->filesOfProcesses());
    }

    /** For one picture: its photo and mask are read by then, and nothing is written yet. */
    private function beforePicturesAreStored(Closure $meanwhile): void
    {
        $this->app->instance(RestorationPictures::class, new class($meanwhile) extends RestorationPictures
        {
            public function __construct(private ?Closure $meanwhile) {}

            public function store(UprightPhoto $photo, DamageMask $mask): string
            {
                [$meanwhile, $this->meanwhile] = [$this->meanwhile, null];
                $meanwhile === null ?: $meanwhile();

                return parent::store($photo, $mask);
            }
        });
    }

    /** @return array<string, int> how often each answer was given */
    private function sendFromProcesses(int $processes, int $customerId, string $mode): array
    {
        file_put_contents($this->folder.'/photo.jpg', $this->photo()->getContent());
        file_put_contents($this->folder.'/mask.png', $this->mask()->getContent());
        // Time for all of them to boot.
        $start = microtime(true) + 1.5;
        $workers = array_map(fn (): Process => new Process(
            [PHP_BINARY, 'tests/Support/restoration-concurrency-worker.php', (string) $customerId, $this->folder.'/photo.jpg', $this->folder.'/mask.png', (string) $start, $mode],
            base_path(),
            [
                'APP_KEY' => config('app.key'),
                'DB_DATABASE' => $this->folder.'/store.sqlite',
                'QUEUE_CONNECTION' => 'database',
                'LARAVEL_STORAGE_PATH' => $this->folder.'/storage',
                'LOG_CHANNEL' => 'stderr',
                'MOSAIC_PER_DAY' => (string) config('services.mosaic.per_day'),
            ],
            timeout: 60,
        ), range(1, $processes));
        array_walk($workers, fn (Process $worker) => $worker->start());
        $answers = [];
        foreach ($workers as $worker) {
            $this->assertSame(0, $worker->wait(), $worker->getErrorOutput());
            array_push($answers, ...explode(PHP_EOL, trim($worker->getOutput())));
        }
        $counts = array_count_values($answers);
        ksort($counts);

        return $counts;
    }

    /** @return list<string> */
    private function filesOfProcesses(): array
    {
        return glob($this->folder.'/storage/app/private/restorations/*/*');
    }

    /** Another connection to the same database, which does not wait. */
    private function otherRequest(): PDO
    {
        return new PDO('sqlite:'.$this->folder.'/store.sqlite', options: [PDO::ATTR_TIMEOUT => 0, PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    }
}
