<?php

namespace App\Queue;

use Illuminate\Queue\Connectors\DatabaseConnector;
use Illuminate\Queue\DatabaseQueue;

/**
 * SQLite only: Laravel's database queue for a worker whose transactions take the write lock first (ADR 0054). It
 * looks for a job before it opens one: a worker that waits for work, day and night, would otherwise
 * take the lock every few seconds, and SQLite refuses a request that is about to write just then.
 */
class PatientDatabaseConnector extends DatabaseConnector
{
    public function connect(array $config)
    {
        return new class($this->connections->connection($config['connection'] ?? null), $config['table'], $config['queue'], $config['retry_after'] ?? 60, $config['after_commit'] ?? null) extends DatabaseQueue
        {
            public function pop($queue = null)
            {
                $waiting = $this->database->table($this->table)
                    ->where('queue', $this->getQueue($queue))
                    ->where(function ($query): void {
                        $this->isAvailable($query);
                        $this->isReservedButExpired($query);
                    })
                    ->exists();

                return $waiting ? parent::pop($queue) : null;
            }
        };
    }
}
