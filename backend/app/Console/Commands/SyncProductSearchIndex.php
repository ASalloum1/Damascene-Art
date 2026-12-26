<?php

namespace App\Console\Commands;

use App\Services\search\ProductSearchIndex;
use Illuminate\Console\Command;
use RuntimeException;

/** Brings the search engine's index up to date now, or builds it again from zero (ADR 0062). */
class SyncProductSearchIndex extends Command
{
    protected $signature = 'products:sync-search {--from-scratch : Delete the index and build it again}';

    protected $description = 'Bring the product search index up to date with the shop';

    public function handle(ProductSearchIndex $index): int
    {
        if (! ProductSearchIndex::configured()) {
            $this->error('The search engine is not configured (MEILISEARCH_KEY, at least 16 characters, and MEILISEARCH_URL). The search reads the database.');

            return self::FAILURE;
        }

        try {
            $done = $index->sync((bool) $this->option('from-scratch'));
        } catch (RuntimeException $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }

        $this->info("The search index holds {$done['products']} products: {$done['sent']} sent, {$done['removed']} removed.");

        return self::SUCCESS;
    }
}
