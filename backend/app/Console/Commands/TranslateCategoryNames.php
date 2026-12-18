<?php

namespace App\Console\Commands;

use App\Jobs\TranslateCategoryName;
use App\Models\Category;
use App\Services\shared\ProductNameTranslator;
use Illuminate\Console\Command;

/**
 * Queues a translation for every category whose Arabic name still has no English one:
 * categories saved while the chatbot service was down or unconfigured (#327, ADR 0038).
 */
class TranslateCategoryNames extends Command
{
    protected $signature = 'categories:translate-names';

    protected $description = 'Queue the English translation of every Arabic category name that has none';

    public function handle(): int
    {
        if (! ProductNameTranslator::enabled()) {
            $this->error('The chatbot service is not configured (CHATBOT_URL), so category names cannot be translated.');

            return self::FAILURE;
        }

        $queued = 0;
        Category::query()
            ->where(fn ($query) => $query->whereNull('name_en')->orWhere('name_en', ''))
            ->orderBy('id')
            ->each(function (Category $category) use (&$queued): void {
                if ($category->needsTranslation()) {
                    TranslateCategoryName::dispatch($category->id);
                    $queued++;
                }
            });

        $this->info("Queued {$queued} category name translations.");

        return self::SUCCESS;
    }
}
