<?php

namespace App\Queue;

use Illuminate\Database\SQLiteConnection;
use Illuminate\Support\Facades\Log;
use PDOException;

/**
 * The queue worker's connection to SQLite (ADR 0060). While the worker holds or waits for a lock, SQLite
 * refuses the first write of every request that has already read, and staff requests read first and write
 * last. So a transaction here starts in a moment when nobody else reads or writes: it takes the whole
 * file at once or nothing, and tries again a little later. Whoever comes meanwhile waits (`busy_timeout`).
 *
 * The whole file is taken only with a rollback journal, SQLite's default and ours. In WAL mode EXCLUSIVE is the
 * same as IMMEDIATE: readers get in beside it (https://www.sqlite.org/lang_transaction.html).
 */
class PoliteSqliteConnection extends SQLiteConnection
{
    private const SQLITE_BUSY = 5;

    /** Seconds after which an email matters more than somebody else's write: then it waits in line (ADR 0054). */
    private const PATIENCE = 2;

    protected function executeBeginTransactionStatement()
    {
        $busyTimeout = (int) $this->getConfig('busy_timeout');
        $this->getPdo()->exec('PRAGMA busy_timeout = 0');
        try {
            $until = microtime(true) + self::PATIENCE;
            do {
                if ($this->beginAlone()) {
                    return;
                }
                usleep(random_int(3_000, 10_000));
            } while (microtime(true) < $until);
        } finally {
            $this->getPdo()->exec("PRAGMA busy_timeout = {$busyTimeout}");
        }
        Log::info('PoliteSqliteConnection.executeBeginTransactionStatement: others read or wrote without a break, so this transaction waits with the lock in its hand.');
        parent::executeBeginTransactionStatement();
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
