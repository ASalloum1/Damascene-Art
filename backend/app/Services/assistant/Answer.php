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
     * @param  list<Cart>|null  $orders  the customer's own, none of them when it is about orders and has none to show, and null when it is about something else
     * @param  bool  $signIn  it needs the customer to sign in first
     * @param  MessageToTeam|null  $person  the offer of a person: a message that is ready to be sent
     * @param  PictureCard|null  $picture  the offer of a picture of a product as the customer wishes it
     * @param  bool  $weak  it did not help. After two of these a person is offered
     * @param  list<string>  $settled  what the owner settled (OwnerFacts) and an agent has taken care of itself
     */
    public function __construct(
        public string $text,
        public array $products = [],
        public bool $asked = false,
        public string $also = '',
        public ?array $orders = null,
        public bool $signIn = false,
        public ?MessageToTeam $person = null,
        public bool $weak = false,
        public ?PictureCard $picture = null,
        public array $settled = [],
    ) {}

    /** @param  array<string, mixed>  $changes  by the name of the property */
    public function with(array $changes): self
    {
        return new self(...[...get_object_vars($this), ...$changes]);
    }
}
