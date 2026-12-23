<?php

namespace Tests\Concerns;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\Process;

/**
 * The store in a real SQLite file, where another request can hold the only write lock (ADR 0054). The
 * in-memory database of the other tests has no second connection.
 */
trait UsesSqliteFile
{
    /** Holds the database and the file cache, and is deleted after the test. */
    private string $folder;

    protected function setUp(): void
    {
        parent::setUp();
        $this->folder = sys_get_temp_dir().'/damascene-sqlite-'.bin2hex(random_bytes(6));
        mkdir($this->folder);
        touch($this->folder.'/store.sqlite');
        config([
            'database.default' => 'sqlite',
            'database.connections.sqlite.database' => $this->folder.'/store.sqlite',
            // Long enough for a slow machine. SQLite ignores it when it refuses a lock at once.
            'database.connections.sqlite.busy_timeout' => 5000,
            'session.connection' => null,
            'queue.default' => 'database',
            'cache.stores.file' => ['driver' => 'file', 'path' => $this->folder.'/cache'],
        ]);
        DB::purge('sqlite');
        Artisan::call('migrate', ['--force' => true]);
    }

    protected function tearDown(): void
    {
        DB::purge('sqlite');
        exec('rm -rf '.escapeshellarg($this->folder));
        parent::tearDown();
    }

    /** Another process takes the write lock before this returns, and gives it back by itself. */
    private function holdWriteLockFor(int $milliseconds): Process
    {
        $writer = new Process([PHP_BINARY, '-r', <<<'PHP'
            $database = new PDO('sqlite:'.$argv[1]);
            $database->exec('BEGIN IMMEDIATE');
            echo 'locked';
            usleep($argv[2] * 1000);
            $database->exec('ROLLBACK');
            PHP, $this->folder.'/store.sqlite', (string) $milliseconds]);
        $writer->start();
        $writer->waitUntil(fn (string $type, string $output): bool => $output === 'locked');

        return $writer;
    }
}
