<?php

namespace App\Services\assistant;

use App\Models\Product;

/** What the customer reads, and the products on the cards under it (#199). */
final readonly class Answer
{
    /**
     * @param  list<Product>  $products  as the shop has them now, each with the `reason` it was chosen for
     * @param  bool  $asked  it ends in a question to the customer
     * @param  string  $also  the answer to another part of the question, under the cards
     */
    public function __construct(
        public string $text,
        public array $products = [],
        public bool $asked = false,
        public string $also = '',
    ) {}
}
