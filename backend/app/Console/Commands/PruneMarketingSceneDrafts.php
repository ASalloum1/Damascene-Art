<?php

namespace App\Console\Commands;

use App\Models\MarketingSceneDraft;
use App\Services\shared\ProductImageCleanupService;
use Illuminate\Console\Command;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * A scene generated without a product is only downloaded (ADR 0011). Its pending draft stays for
 * a day so an open add window can still attach it, then this removes the row and queues its
 * private image on the product image cleanup outbox.
 */
class PruneMarketingSceneDrafts extends Command
{
    public const RETENTION_HOURS = 24;

    protected $signature = 'marketing-scenes:prune-drafts';

    protected $description = 'Delete pending product-less marketing scene drafts older than a day, with their private images';

    public function handle(ProductImageCleanupService $cleanupService): int
    {
        $cutoff = now()->subHours(self::RETENTION_HOURS);
        $stale = fn (): Builder => MarketingSceneDraft::query()
            ->where('status', 'pending')
            ->whereNull('product_id')
            ->where('created_at', '<', $cutoff);

        $deletedIds = [];
        foreach ($stale()->orderBy('created_at')->pluck('id') as $id) {
            // An add window may attach the draft between the listing and this transaction. The delete
            // repeats all three conditions, so an attached draft is not deleted and only a deleted row
            // frees its image. The row lock adds a guard only on databases that support it; SQLite has
            // none (Laravel's SQLiteGrammar::compileLock() returns an empty clause).
            $deleted = DB::transaction(function () use ($stale, $id, $cleanupService): bool {
                $draft = $stale()->whereKey($id)->lockForUpdate()->first();
                if (! $draft || $stale()->whereKey($id)->delete() !== 1) {
                    return false;
                }
                if (is_string($draft->image_path)) {
                    $cleanupService->queue([$draft->image_path]);
                }

                return true;
            });
            if ($deleted) {
                $deletedIds[] = $id;
            }
        }

        if ($deletedIds !== []) {
            Log::info('PruneMarketingSceneDrafts::handle deleted product-less marketing scene drafts.', [
                'count' => count($deletedIds),
                'marketing_scene_draft_ids' => $deletedIds,
            ]);
        }
        $this->info('Deleted '.count($deletedIds).' product-less marketing scene drafts.');

        return self::SUCCESS;
    }
}
