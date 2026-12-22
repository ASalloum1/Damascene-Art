<?php

namespace Tests\Feature\storeManagers;

use App\Models\Product;
use App\Models\StoreStockBalance;
use App\Services\backoffice\ProductRequestService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * On SQLite a direct `ProductRequestService::directAdd()` call waits for another writer instead of failing
 * with «database is locked». This covers the service only: over HTTP the staff session middleware's outer
 * transaction reads first, so the request still fails behind another writer (review B1, logged separately).
 */
class DirectAddSqliteConcurrencyTest extends TestCase
{
    use CreatesPortalFixtures;

    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    private string $database;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
        $this->database = tempnam(sys_get_temp_dir(), 'direct-add-sqlite-');
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => $this->database]);
        DB::purge('sqlite');
        Artisan::call('migrate', ['--force' => true]);
    }

    protected function tearDown(): void
    {
        DB::disconnect('sqlite');
        @unlink($this->database);
        parent::tearDown();
    }

    public function test_new_and_existing_card_additions_wait_for_a_writer_that_commits_within_the_busy_timeout(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $branch = $branch->fresh();
        $existing = $this->createLegacyProduct($branch, amount: 0);
        $admin = $this->createAdmin();
        $service = app(ProductRequestService::class);
        $payloads = [
            'new card' => [['name' => 'Waiting card', 'details' => 'Brass, 18 cm', 'price' => 50, 'quantity' => 2],
                [UploadedFile::fake()->createWithContent('card.png', base64_decode(self::PNG_BASE64))]],
            'existing card' => [['product_id' => $existing->id, 'quantity' => 3], []],
        ];

        foreach ($payloads as $case => [$data, $images]) {
            // Another connection holds the write lock and commits after 120 ms, inside the 250 ms busy timeout.
            [$process, $pipes, $locked] = $this->holdWriter(120000);
            $started = hrtime(true);
            try {
                $request = $service->directAdd($admin, $branch, $data, $images);
            } finally {
                $returned = hrtime(true);
                $committing = $this->finishWriter($process, $pipes);
            }
            $this->assertSame($branch->id, $request['store']['id'], $case);
            // hrtime is the system-wide monotonic clock, so both processes' readings compare. The add began
            // while the writer held the lock and returned only after the writer began to commit: it waited.
            $this->assertGreaterThan($locked, $started, $case.' started before the writer took the lock');
            $this->assertLessThan($committing, $started, $case.' started after the writer committed');
            $this->assertGreaterThan($committing, $returned, $case.' returned before the writer committed');
        }

        $created = Product::query()->where('name', 'Waiting card')->firstOrFail();
        $this->assertSame(2, (int) StoreStockBalance::query()->where('store_id', $branch->id)->where('product_id', $created->id)->value('quantity'));
        $this->assertSame(3, (int) StoreStockBalance::query()->where('store_id', $branch->id)->where('product_id', $existing->id)->value('quantity'));
    }

    private function holdWriter(int $delay): array
    {
        $script = <<<'PHP'
$db = new PDO('sqlite:'.$argv[1]);
$db->exec('BEGIN IMMEDIATE');
fwrite(STDOUT, 'locked '.hrtime(true)."\n");
usleep((int) $argv[2]);
fwrite(STDOUT, 'committing '.hrtime(true)."\n");
$db->exec('COMMIT');
PHP;
        $process = proc_open([PHP_BINARY, '-r', $script, $this->database, (string) $delay], [
            0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w'],
        ], $pipes);
        $this->assertIsResource($process);
        $this->assertSame(1, preg_match('/^locked (\d+)$/', (string) fgets($pipes[1]), $match));

        return [$process, $pipes, (int) $match[1]];
    }

    /** Returns the holder's hrtime reading taken just before its COMMIT. */
    private function finishWriter($process, array $pipes): int
    {
        fclose($pipes[0]);
        // Drain stdout until the holder exits, so its last write never hits a closed pipe.
        $output = stream_get_contents($pipes[1]);
        fclose($pipes[1]);
        $stderr = stream_get_contents($pipes[2]);
        fclose($pipes[2]);
        $this->assertSame(0, proc_close($process), $stderr);
        $this->assertSame(1, preg_match('/^committing (\d+)$/m', $output, $match), $output);

        return (int) $match[1];
    }
}
