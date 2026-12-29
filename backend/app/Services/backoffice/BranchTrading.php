<?php

namespace App\Services\backoffice;

use App\Models\Store;
use Illuminate\Support\Facades\DB;

/** ADR 0071. Always use the branch as it stands under the write lock. */
final class BranchTrading
{
    public static function lock(int $storeId, bool $release = false): void
    {
        // SQLite only. The phone has no portal session to take the write lock for it.
        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::table('stores')->where('id', $storeId)->update(['id' => DB::raw('id')]);
        }
        $store = Store::query()->lockForUpdate()->findOrFail($storeId);
        if (! $release) {
            self::ensureActive($store);
        }
    }

    public static function ensureActive(Store $lockedStore): void
    {
        if (! $lockedStore->isActive()) {
            abort(response()->json([
                'code' => 'branch_disabled',
                'message' => request()->getPreferredLanguage(['ar', 'en']) === 'en'
                    ? 'This branch is disabled. Contact the Stores Manager.'
                    : 'هذا الفرع معطّل. تواصل مع مدير المتاجر.',
            ], 409)->header('Cache-Control', 'no-store'));
        }
    }
}
