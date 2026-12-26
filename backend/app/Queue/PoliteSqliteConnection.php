<?php

namespace App\Queue;

use Illuminate\Database\SQLiteConnection;
use Illuminate\Support\Facades\Log;
use PDOException;

/**
 * The queue worker's connection to SQLite (ADR 0060). While the worker holds or waits for a lock, SQLite
 * refuses the first write of every request that has already read, and staff requests read first and write
 * last. So a transaction here starts in a moment when nobody else reads or writes: it takes the whole
 * file at once or nothing, and tries again a little later. Whoever comes meanwhile waits, readers too, but
 * only for `busy_timeout`: a transaction of the worker has to be short.
 *
 * The whole file is taken only with a rollback journal, SQLite's default and ours. In WAL mode EXCLUSIVE is the
 * same as IMMEDIATE (https://www.sqlite.org/lang_transaction.html): the worker gets in beside a request that
 * has read, and the write of that request is refused.
 */
class PoliteSqliteConnection extends SQLiteConnection
{
    private const SQLITE_BUSY = 5;

    /** Seconds of quick tries. Later ones are rarer: each holds the lock for a moment, and that can refuse a write too. */
    private const QUICK = 2;

    /** Seconds that a scene request takes beside its service: it reads before and saves a picture after. */
    private const ROOM = 20;

    /**
     * Seconds after which the worker's work matters more than somebody else's write. A scene request reads, waits
     * for its service and then saves a picture that was paid for (ADR 0054, "Not covered"). Nobody can commit
     * while it waits, so a worker that insists earlier gains nothing.
     */
    public static function patience(): float
    {
        $set = config('queue.connections.database.patience');

        return is_numeric($set) ? (float) $set : config('services.scene.timeout') + self::ROOM;
    }

    protected function executeBeginTransactionStatement()
    {
        $busyTimeout = (int) $this->getConfig('busy_timeout');
        $patience = self::patience();
        $start = microtime(true);
        $this->getPdo()->exec('PRAGMA busy_timeout = 0');
        try {
            do {
                if ($this->beginAlone()) {
                    return;
                }
                $waited = microtime(true) - $start;
                usleep($waited < self::QUICK ? random_int(3_000, 10_000) : random_int(50_000, 100_000));
            } while ($waited < $patience);
        } finally {
            $this->getPdo()->exec("PRAGMA busy_timeout = {$busyTimeout}");
        }
        Log::info('PoliteSqliteConnection.executeBeginTransactionStatement: others read or wrote without a break, so this transaction waits with the lock in its hand.');
        // A refusal comes here, with nothing held. After IMMEDIATE it would come at COMMIT, and Laravel does not
        // roll back there: the worker would go on with the lock (Illuminate\Database\Concerns\ManagesTransactions).
        $this->getPdo()->exec('BEGIN EXCLUSIVE TRANSACTION');
    }

    private function beginAlone(): bool
    {
        try {
            $this->getPdo()->exec('BEGIN EXCLUSIVE TRANSACTION');

            return true;
        } catch (PDOException $exception) {
            if (($exception->errorInfo[1] ?? null) !== self::SQLITE_BUSY) {
                throw $exception;
            }

            return false;
        }
    }
}
