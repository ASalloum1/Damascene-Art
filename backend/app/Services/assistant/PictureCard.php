<?php

namespace App\Services\assistant;

use App\Models\Product;

/**
 * What a customer wants to see a picture of (#199): a product with a name on it, changed, or in their own room. The
 * window shows it with a button, and only a press of the customer makes the picture.
 */
final readonly class PictureCard
{
    /** With words on it, with something else about it changed, or in the customer's own place. */
    public const KINDS = ['writing', 'change', 'room'];

    /** The Arabic letters: Naskh, Ruqaa or Kufic. */
    public const HANDS = ['naskh', 'ruqaa', 'kufi'];

    /** Mother-of-pearl, or engraved by laser. */
    public const CRAFTS = ['shell', 'laser'];

    public const LONGEST_TEXT = 60;

    /** What the picture's prompt takes (StoreCustomerSceneEditRequest). */
    public const LONGEST_WISH = 1000;

    /**
     * @param  Product|null  $product  null when the customer has to choose among the products of the answer first
     * @param  string  $text  the words on the product, letter for letter as the customer wrote them, or empty
     * @param  string|null  $hand  one of HANDS, or null when the customer named none
     * @param  string|null  $craft  one of CRAFTS, or null when the customer named none
     * @param  string  $wish  everything else, in the customer's own words, a line for each time they asked
     * @param  bool  $ready  nothing is left to ask: the button is enough
     */
    public function __construct(
        public string $kind,
        public ?Product $product,
        public string $text,
        public ?string $hand,
        public ?string $craft,
        public string $wish,
        public bool $ready,
    ) {}
}
