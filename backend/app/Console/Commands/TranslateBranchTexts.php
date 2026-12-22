<?php

namespace App\Console\Commands;

use App\Jobs\TranslateBranchText;
use App\Models\Store;
use App\Services\shared\ArabicNameTranslator;
use Illuminate\Console\Command;

/**
 * Queues a translation for every branch text that still has no English: branches saved before the
 * translation existed, or while the chatbot service was down or unconfigured (#366, ADR 0038).
 */
class TranslateBranchTexts extends Command
{
    protected $signature = 'branches:translate-texts';

    protected $description = 'Queue the English translation of every Arabic branch name, address and description that has none';

    public function handle(): int
    {
        if (! ArabicNameTranslator::enabled()) {
            $this->error('The chatbot service is not configured (CHATBOT_URL), so branch texts cannot be translated.');

            return self::FAILURE;
        }

        $queued = 0;
        Store::query()->where('kind', 'physical')->orderBy('id')->each(function (Store $store) use (&$queued): void {
            foreach (Store::BRANCH_TEXTS as $field) {
                if ($store->needsTranslation($field)) {
                    TranslateBranchText::dispatch($store->id, $field);
                    $queued++;
                }
            }
        });

        $this->info("Queued {$queued} branch text translations.");

        return self::SUCCESS;
    }
}
