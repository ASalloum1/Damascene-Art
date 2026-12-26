<?php

namespace App\Models\Concerns;

use App\Jobs\SyncProductSearch;

/**
 * A record whose names, or whether customers see it, the product search reads: a product or a
 * category. A change of either brings the search engine's index up to date (ADR 0062).
 */
trait FoundByProductSearch
{
    public static function bootFoundByProductSearch(): void
    {
        static::saved(function (self $record): void {
            if ($record->wasRecentlyCreated || $record->wasChanged([
                'name', 'name_en', 'name_en_auto', 'name_en_auto_source',
                'category_id', 'status', 'online_hidden', 'pending_initial_gallery_request_id',
                'is_active',
            ])) {
                SyncProductSearch::whenConfigured();
            }
        });

        static::deleted(fn () => SyncProductSearch::whenConfigured());
    }
}
