<?php

namespace App\Services\assistant;

use App\Models\Cart;

/** What a customer can send to the store's team with one press, after reading it (#199). The assistant sends nothing. */
final readonly class MessageToTeam
{
    /** @param  Cart|null  $order  the customer's own order that it is about */
    public function __construct(
        public string $subject,
        public string $message,
        public ?Cart $order = null,
        public ?int $productId = null,
    ) {}
}
