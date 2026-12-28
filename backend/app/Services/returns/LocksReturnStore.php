<?php

namespace App\Services\returns;

use App\Models\Store;
use Illuminate\Support\Facades\DB;

trait LocksReturnStore
{
    private function lockStore(Store $store): void
    {
        // Acquire the SQLite write lock before a deferred transaction reads any balances.
        if (DB::connection()->getDriverName() === 'sqlite') { // SQLite only
            DB::table('stores')->where('id', $store->id)->update(['id' => DB::raw('id')]);
        }
        Store::lockForUpdate()->findOrFail($store->id);
    }
}
