<?php

namespace App\Services\restorations;

use App\Exceptions\RestorationRefused;
use Closure;
use Illuminate\Database\ConcurrencyErrorDetector;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * The one transaction of a request that works on pictures first and commits by itself
 * (BootstrapPortalSession::COMMITS_ITSELF). SQLite makes a write wait for another writer, and refuses a write
 * after a read at once: so the changes begin with a write.
 */
class ShortTransaction
{
    /**
     * SQLite only: repeated while it is busy with another writer.
     *
     * @template T
     *
     * @param  Closure(): T  $changes
     * @return T
     */
    public static function run(Closure $changes): mixed
    {
        for ($attempt = 1; ; $attempt++) {
            try {
                return DB::transaction($changes);
            } catch (Throwable $exception) {
                // When SQLite refuses the COMMIT, Laravel counts the transaction as over and rolls nothing back on
                // the last attempt (ManagesTransactions::handleCommitTransactionException). SQLite keeps it open.
                if (DB::transactionLevel() === 0 && DB::getPdo()->inTransaction()) {
                    DB::getPdo()->rollBack();
                }
                if (! (new ConcurrencyErrorDetector)->causedByConcurrencyError($exception)) {
                    throw $exception;
                }
                if ($attempt === 3) {
                    throw new RestorationRefused('store_busy', 503, headers: ['Retry-After' => 1]);
                }
            }
        }
    }
}
