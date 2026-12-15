<?php

namespace App\Console\Commands;

use App\Jobs\TranslateProductName;
use App\Models\Product;
use App\Services\shared\ProductNameTranslator;
use Illuminate\Console\Command;

/**
 * Queues a translation for every product whose Arabic name still has no English one:
 * products saved while the chatbot service was down or unconfigured (ADR 0038).
 */
class TranslateProductNames extends Command
{
    protected $signature = 'products:translate-names';

    protected $description = 'Queue the English translation of every Arabic product name that has none';

    public function handle(): int
    {
        if (! ProductNameTranslator::enabled()) {
            $this->error('The chatbot service is not configured (CHATBOT_URL), so product names cannot be translated.');

            return self::FAILURE;
        }

        $queued = 0;
        Product::query()
            ->where(fn ($query) => $query->whereNull('name_en')->orWhere('name_en', ''))
            ->orderBy('id')
            ->each(function (Product $product) use (&$queued): void {
                if ($product->needsTranslation()) {
                    TranslateProductName::dispatch($product->id);
                    $queued++;
                }
            });

        $this->info("Queued {$queued} product name translations.");

        return self::SUCCESS;
    }
}
