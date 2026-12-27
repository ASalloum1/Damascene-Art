<?php

namespace App\Services\shared;

use App\Jobs\SyncProductSearch;
use App\Models\Product;

/**
 * Translates a product's Arabic name into English through the chatbot service's
 * `POST /translate/product-name` (ADR 0038). Runs on the queue only (TranslateProductName);
 * the request and its failure rules are ArabicNameTranslator's.
 */
class ProductNameTranslator
{
    /** The naming rule's length (#264): an English name is at most 70 characters. */
    public const MAX_LENGTH = 70;

    public function __construct(
        private readonly ArabicNameTranslator $names,
    ) {}

    public function translate(int $productId): void
    {
        $product = Product::query()->find($productId);
        if (! $product || ! $product->needsTranslation()) {
            return;
        }

        $this->names->translate($product, '/translate/product-name', self::MAX_LENGTH, 'ProductNameTranslator::request', 'product');
        // The name is written past the model's events, so the search is told here (ADR 0062).
        SyncProductSearch::whenConfigured();
    }

    /**
     * The rules of the staff's English name: optional, within the length rule, in Latin
     * letters with digits 0-9 (ADR 0037).
     *
     * @return array<int, mixed>
     */
    public static function englishNameRules(): array
    {
        return ['nullable', 'string', 'max:'.self::MAX_LENGTH, /** Latin letters, digits 0-9 and simple punctuation only. */ function (string $attribute, mixed $value, \Closure $fail): void {
            if (is_string($value) && trim($value) !== '' && ! ArabicNameTranslator::latinName($value)) {
                $fail('The English name takes Latin letters, digits 0-9 and simple punctuation only.');
            }
        }];
    }
}
