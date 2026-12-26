<?php

namespace App\Services\shared;

use App\Jobs\SyncProductSearch;
use App\Models\Category;

/**
 * Translates a category's Arabic name into English through the chatbot service's
 * `POST /translate/category-name`, with the key shared for product names (#327, ADR 0038).
 * Runs on the queue only (TranslateCategoryName); the request and its failure rules are
 * ArabicNameTranslator's, so customers see the Arabic name after any failure.
 */
class CategoryNameTranslator
{
    /** A category's English name is at most 100 characters, like the staff field. */
    public const MAX_LENGTH = 100;

    public function __construct(
        private readonly ArabicNameTranslator $names,
    ) {}

    public function translate(int $categoryId): void
    {
        $category = Category::query()->find($categoryId);
        if (! $category || ! $category->needsTranslation()) {
            return;
        }

        $this->names->translate($category, '/translate/category-name', self::MAX_LENGTH, 'CategoryNameTranslator::request', 'category');
        // The name is written past the model's events, so the search is told here (ADR 0062).
        SyncProductSearch::whenConfigured();
    }
}
