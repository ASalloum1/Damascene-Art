<?php

namespace App\Jobs;

use App\Services\customers\ProductShapeRanking;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/**
 * Ranks a product's similar products by shape in the background (ADR 0032).
 * One job per product photo version waits at a time.
 */
class RankSimilarProductsByShape implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    /** Without a worker the job never runs; after this long a page view may queue it again. */
    public int $uniqueFor = 600;

    public function __construct(
        public readonly int $productId,
        public readonly string $imagesVersion,
    ) {}

    public function uniqueId(): string
    {
        return $this->productId.':'.$this->imagesVersion;
    }

    public function handle(ProductShapeRanking $ranking): void
    {
        $ranking->rank($this->productId);
    }
}
