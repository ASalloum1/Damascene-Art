<?php

namespace App\Jobs;

use App\Services\shared\ProductNameTranslator;
use Illuminate\Contracts\Queue\ShouldBeUniqueUntilProcessing;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/**
 * Translates a product's Arabic name into English in the background (ADR 0038).
 * A failure keeps nothing: the next save of the name, or `products:translate-names`
 * (hourly), queues it again. The lock ends when the job starts, so a rename during a
 * translation queues the new name instead of being dropped.
 */
class TranslateProductName implements ShouldBeUniqueUntilProcessing, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    /** Above ProductNameTranslator::TIMEOUT, so the worker does not stop a waiting call. */
    public int $timeout = 120;

    /**
     * Without a worker the job waits; a day keeps the hourly run from queueing it again. It
     * translates the name the product has when it runs.
     */
    public int $uniqueFor = 86400;

    public function __construct(
        public readonly int $productId,
    ) {}

    public function uniqueId(): string
    {
        return (string) $this->productId;
    }

    public function handle(ProductNameTranslator $translator): void
    {
        $translator->translate($this->productId);
    }
}
