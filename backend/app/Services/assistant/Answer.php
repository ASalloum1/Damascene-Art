<?php

namespace App\Services\assistant;

use App\Models\Product;

/** What the customer reads, and the products on the cards under it (#199). */
final readonly class Answer
{
    /** @param  list<Product>  $products  as the shop has them now, each with the `reason` it was chosen for */
    public function __construct(
        public string $text,
        public array $products = [],
    ) {}
}
