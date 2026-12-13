<?php

namespace App\Jobs;

use App\Services\shared\ProductNameTranslator;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/**
 * Translates a product's Arabic name into English in the background (ADR 0038).
 * A failure keeps nothing: the next save of the name, or `products:translate-names`,
 * queues it again.
 */
class TranslateProductName implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    /** Without a worker the job never runs; after this long a save may queue it again. */
    public int $uniqueFor = 600;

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
