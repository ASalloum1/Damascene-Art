<?php

namespace Tests\Feature\customers;

use App\Models\Restoration;
use App\Models\SpecialOrder;
use App\Models\SystemNotification;
use App\Services\restorations\RestorationPictures;
use App\Services\restorations\RestorationRequestPictures;
use Closure;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use PDO;
use PHPUnit\Framework\Attributes\TestWith;
use Symfony\Component\Process\Process;
use Tests\Concerns\SendsRestorations;
use Tests\Concerns\UsesSqliteFile;
use Tests\Fakes\FakeMosaicEngine;
use Tests\TestCase;

/**
 * #415 on a real SQLite file, where only one can write at a time: a restoration request beside other
 * writers, beside itself, and beside the customer who deletes the restoration.
 */
class RestorationRequestOnSqliteTest extends TestCase
{
    use SendsRestorations;
    use UsesSqliteFile {
        setUp as private setUpSqliteFile;
    }

    private FakeMosaicEngine $engine;

    protected function setUp(): void
    {
        $this->setUpSqliteFile();
        Storage::fake('local');
        $this->engine = new FakeMosaicEngine;
    }

    public function test_sending_waits_out_another_request_that_is_writing(): void
    {
        $attempt = $this->finished();
        $writer = null;
        $this->beforePicturesAreStored(function () use (&$writer): void {
            $writer = $this->holdWriteLockFor(300);
        });

        $this->sendToStore($attempt)->assertCreated();

        $this->assertSame(0, $writer->wait(), $writer->getErrorOutput());
        $this->assertSame(1, SystemNotification::query()->count());
    }

    /** Copying the pictures and drawing on one takes part of a second. Nothing is locked meanwhile. */
    public function test_somebody_else_writes_while_the_pictures_are_copied(): void
    {
        $attempt = $this->finished();
        $this->beforePicturesAreStored(fn () => $this->otherRequest()->exec("INSERT INTO cache (key, value, expiration) VALUES ('other', '1', 1)"));

        $this->sendToStore($attempt)->assertCreated();

        $this->assertDatabaseHas('cache', ['key' => 'other']);
    }

    /** A writer refuses our first write, and a reader refuses our commit. */
    #[TestWith(['BEGIN IMMEDIATE'])]
    #[TestWith(['BEGIN; SELECT count(*) FROM users'])]
    public function test_a_store_that_stays_busy_says_so_and_keeps_nothing(string $holds): void
    {
        $attempt = $this->finished();
        DB::statement('PRAGMA busy_timeout = 20');
        $other = $this->otherRequest();
        $held = null;
        $this->beforePicturesAreStored(function () use ($other, $holds, &$held): void {
            foreach (explode('; ', $holds) as $statement) {
                $held = $other->query($statement);
                $held->fetch();
            }
        });

        $this->sendToStore($attempt)->assertStatus(503)->assertHeader('Retry-After', '1')->assertJsonPath('error_code', 'store_busy');

        $held = null;
        $other->exec('ROLLBACK');
        $this->assertNothingWasKept();
        $this->sendToStore($attempt)->assertCreated();
    }

    /** From another tab, while the pictures are copied. */
    public function test_a_restoration_deleted_in_between_is_not_sent(): void
    {
        $attempt = $this->finished();
        $this->beforePicturesAreStored(fn () => $this->otherRequest()->exec("DELETE FROM restorations WHERE id = {$attempt}"));

        $this->sendToStore($attempt)->assertNotFound()->assertJsonPath('error_code', 'not_found');

        $this->assertNothingWasKept();
    }

    /** Its files go right after its row: this request read the row before and finds no photo. */
    #[TestWith(['ready'])]
    #[TestWith(['rejected'])]
    public function test_a_restoration_whose_files_are_already_gone_is_not_sent(string $status): void
    {
        $this->signedInCustomer();
        $attempt = $this->inState($status);
        app(RestorationPictures::class)->delete(Restoration::query()->sole()->folder);

        $this->sendToStore($attempt)->assertNotFound()->assertJsonPath('error_code', 'not_found');

        $this->assertNothingWasKept();
    }

    public function test_a_restoration_put_back_in_the_line_in_between_is_not_sent(): void
    {
        $this->signedInCustomer();
        $attempt = $this->inState('failed');
        $this->beforePicturesAreStored(fn () => $this->otherRequest()->exec("UPDATE restorations SET status = 'queued' WHERE id = {$attempt}"));

        $this->sendToStore($attempt)->assertConflict()->assertJsonPath('error_code', 'restoration_not_finished');

        $this->assertNothingWasKept();
    }

    public function test_the_same_restoration_sent_at_the_same_moment_is_one_request(): void
    {
        $attempt = $this->finished();
        // The other processes keep their pictures on a disk of the test's own.
        foreach (Storage::disk('local')->allFiles('restorations') as $file) {
            $copy = $this->folder.'/storage/app/private/'.$file;
            is_dir(dirname($copy)) || mkdir(dirname($copy), recursive: true);
            copy(Storage::disk('local')->path($file), $copy);
        }

        $this->assertOneRequestOf($this->sendFromProcesses(6, [(string) $attempt]), pictures: 3);
    }

    public function test_the_same_form_sent_at_the_same_moment_is_one_request(): void
    {
        $this->signedInCustomer();
        file_put_contents($this->folder.'/photo.jpg', $this->photo()->getContent());

        $this->assertOneRequestOf($this->sendFromProcesses(6, [(string) Str::uuid(), $this->folder.'/photo.jpg']), pictures: 1);
    }

    /** @param  array<string, int>  $answers */
    private function assertOneRequestOf(array $answers, int $pictures): void
    {
        $id = SpecialOrder::query()->sole()->id;
        $this->assertSame(["again {$id}" => 5, "new {$id}" => 1], $answers);
        $this->assertSame(1, SystemNotification::query()->count());
        $this->assertCount($pictures, glob($this->folder.'/storage/app/private/restoration-requests/*/*'), 'A second copy of the pictures was kept.');
        $this->assertCount(1, glob($this->folder.'/storage/app/private/restoration-requests/*'));
    }

    private function assertNothingWasKept(): void
    {
        $this->assertSame([], Storage::disk('local')->directories('restoration-requests'));
        $this->assertSame(0, SpecialOrder::query()->count());
        $this->assertSame(0, SystemNotification::query()->count());
    }

    /** @return int a restoration with a proposal, of the customer who is signed in */
    private function finished(): int
    {
        $this->signedInCustomer();

        return $this->inState('ready');
    }

    private function sendToStore(int $attempt): TestResponse
    {
        return $this->postJson('/api/customers/restoration-requests', ['restoration_id' => $attempt]);
    }

    /** For one request: the restoration and its pictures are read by then, and nothing is written yet. */
    private function beforePicturesAreStored(Closure $meanwhile): void
    {
        $this->app->instance(RestorationRequestPictures::class, new class($meanwhile) extends RestorationRequestPictures
        {
            public function __construct(private ?Closure $meanwhile)
            {
                parent::__construct(new RestorationPictures);
            }

            public function store(array $pictures): string
            {
                [$meanwhile, $this->meanwhile] = [$this->meanwhile, null];
                $meanwhile === null ?: $meanwhile();

                return parent::store($pictures);
            }
        });
    }

    /**
     * @param  list<string>  $source  what each of them sends (restoration-request-concurrency-worker.php)
     * @return array<string, int> how often each answer was given
     */
    private function sendFromProcesses(int $processes, array $source): array
    {
        $customerId = (string) DB::table('customers')->value('id');
        // Time for all of them to boot.
        $start = (string) (microtime(true) + 1.5);
        $workers = array_map(fn (): Process => new Process(
            [PHP_BINARY, 'tests/Support/restoration-request-concurrency-worker.php', $customerId, $start, ...$source],
            base_path(),
            [
                'APP_KEY' => config('app.key'),
                'DB_DATABASE' => $this->folder.'/store.sqlite',
                'QUEUE_CONNECTION' => 'database',
                'LARAVEL_STORAGE_PATH' => $this->folder.'/storage',
                'LOG_CHANNEL' => 'stderr',
            ],
            timeout: 60,
        ), range(1, $processes));
        array_walk($workers, fn (Process $worker) => $worker->start());
        $answers = [];
        foreach ($workers as $worker) {
            $this->assertSame(0, $worker->wait(), $worker->getErrorOutput());
            $answers[] = trim($worker->getOutput());
        }
        $counts = array_count_values($answers);
        ksort($counts);

        return $counts;
    }

    /** Another connection to the same database, which does not wait. */
    private function otherRequest(): PDO
    {
        return new PDO('sqlite:'.$this->folder.'/store.sqlite', options: [PDO::ATTR_TIMEOUT => 0, PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    }
}
