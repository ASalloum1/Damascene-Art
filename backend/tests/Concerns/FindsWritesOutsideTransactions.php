<?php

namespace Tests\Concerns;

use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Support\Facades\DB;

/** In a queued job only a transaction leaves staff requests alone (PoliteSqliteConnection, EmailOnSqliteTest). */
trait FindsWritesOutsideTransactions
{
    /**
     * @param  callable(): mixed  $work
     * @return list<string> the SQL of every write that `$work` made without a transaction of its own
     */
    private function writesOutsideTransactions(callable $work): array
    {
        $outside = DB::transactionLevel();
        $alone = [];
        $watching = true;
        DB::listen(function (QueryExecuted $query) use ($outside, &$alone, &$watching): void {
            if ($watching && ! preg_match('/^(select|savepoint)/i', $query->sql) && $query->connection->transactionLevel() === $outside) {
                $alone[] = $query->sql;
            }
        });
        $work();
        $watching = false;

        return $alone;
    }
}
