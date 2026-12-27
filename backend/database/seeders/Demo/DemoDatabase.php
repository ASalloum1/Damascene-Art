<?php

namespace Database\Seeders\Demo;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use SQLite3;
use SQLite3Exception;
use Throwable;

/**
 * A SQLite file the demo commands made. They replace its whole content, so they refuse every file
 * without their mark, which SQLite keeps for this purpose in the file's header
 * (https://www.sqlite.org/pragma.html#pragma_application_id).
 */
final readonly class DemoDatabase
{
    /** "DAMA" in ASCII. */
    private const APPLICATION_ID = 0x44414D41;

    /** Milliseconds for an application that is writing into the file to finish. */
    private const WAIT_FOR_OTHERS = 2000;

    public function __construct(public string $path) {}

    public function exists(): bool
    {
        // A link to a missing file is a name somebody chose, not a free one.
        return file_exists($this->path) || is_link($this->path);
    }

    /** @throws CannotBuild when the path holds anything these commands did not make */
    public function refuseUnlessOurs(): void
    {
        if ($this->exists() && $this->header('application_id') !== self::APPLICATION_ID) {
            throw new CannotBuild("{$this->path} was not made by demo:build, so it stays as it is. Give --database another path.");
        }
    }

    /** The moment the content was built for: its dates end there. */
    public function builtAt(): ?CarbonImmutable
    {
        $second = $this->exists() ? $this->header('user_version') : 0;

        return $second ? CarbonImmutable::createFromTimestamp($second) : null;
    }

    /** Starts an empty marked file here for a shop whose dates end at this moment, and makes it the application's database. */
    public function create(CarbonImmutable $moment): void
    {
        $this->refuseUnlessOurs();
        $this->delete();
        $file = new SQLite3($this->path);
        $file->enableExceptions(true);
        $file->exec('PRAGMA application_id = '.self::APPLICATION_ID.'; PRAGMA user_version = '.$moment->getTimestamp());
        $file->close();
        $this->connect();
    }

    public function connect(): void
    {
        config(['database.default' => 'sqlite', 'database.connections.sqlite.url' => null, 'database.connections.sqlite.database' => $this->path]);
        DB::purge('sqlite');
    }

    /**
     * Copies this whole database over another one. A server or a queue worker can keep the other file
     * open: SQLite's backup writes into it under its locks, so they see the new content.
     */
    public function copyTo(self $other): void
    {
        $other->refuseUnlessOurs();
        $from = new SQLite3($this->path, SQLITE3_OPEN_READONLY);
        $from->enableExceptions(true);
        $to = new SQLite3($other->path);
        $to->busyTimeout(self::WAIT_FOR_OTHERS);
        try {
            $from->backup($to);
        } catch (SQLite3Exception $exception) {
            throw new CannotBuild("{$other->path} was not replaced and holds what it held before. Try again. SQLite says: {$exception->getMessage()}", previous: $exception);
        } finally {
            $from->close();
            $to->close();
        }
    }

    /** Gives the file another name on the same disk. */
    public function moveTo(self $other): void
    {
        DB::purge('sqlite');
        rename($this->path, $other->path);
    }

    public function delete(): void
    {
        $this->refuseUnlessOurs();
        foreach (['', '-journal', '-wal', '-shm'] as $suffix) {
            if (is_file($this->path.$suffix)) {
                unlink($this->path.$suffix);
            }
        }
    }

    private function header(string $pragma): int
    {
        try {
            $file = new SQLite3($this->path, SQLITE3_OPEN_READONLY);
            $file->enableExceptions(true);
            $value = (int) $file->querySingle('PRAGMA '.$pragma);
            $file->close();

            return $value;
        } catch (Throwable) {
            return 0;
        }
    }
}
