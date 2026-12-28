<?php

namespace App\Services\assistant;

use App\Models\Cart;
use App\Models\Product;

/** What the customer reads, and the products or orders in the rows under it (#199). */
final readonly class Answer
{
    /**
     * @param  list<Product>  $products  as the shop has them now, each with the `reason` it was chosen for
     * @param  bool  $asked  it ends in a question to the customer
     * @param  string  $also  the answer to another part of the question, under the rows
     * @param  list<Cart>  $orders  the customer's own
     * @param  bool  $signIn  it needs the customer to sign in first
     */
    public function __construct(
        public string $text,
        public array $products = [],
        public bool $asked = false,
        public string $also = '',
        public array $orders = [],
        public bool $signIn = false,
    ) {}

    public function withAlso(string $also): self
    {
        return new self($this->text, $this->products, $this->asked, $also, $this->orders, $this->signIn);
    }
}
