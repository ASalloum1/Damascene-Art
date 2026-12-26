<?php

namespace Tests\Concerns;

use App\Models\Category;
use App\Models\Product;

/** The small shop of tests/Fixtures/product-search.json (#418), and the search as its customers use it. */
trait SearchesTheShop
{
    /** @return array{about: string, categories: array<string, array<string, string>>, products: list<array<string, mixed>>, queries: list<array{q: string, why: string, first: list<int>, after: list<int>}>} */
    protected static function shopFixture(): array
    {
        return json_decode((string) file_get_contents(__DIR__.'/../Fixtures/product-search.json'), true, flags: JSON_THROW_ON_ERROR);
    }

    protected function openShop(): void
    {
        $fixture = self::shopFixture();
        $categories = array_map(fn (array $names): Category => $this->named(new Category, $names), $fixture['categories']);
        foreach ($fixture['products'] as $product) {
            $this->named(new Product, [
                'id' => $product['id'],
                'category_id' => $categories[$product['category']]->id,
                'old_price' => 100,
                'amount' => 5,
                'status' => 'active',
                ...array_diff_key($product, ['category' => true]),
            ]);
        }
    }

    /**
     * `name_en` is the staff's English name, `name_en_auto` the queued translation of the Arabic one.
     *
     * @template T of Category|Product
     *
     * @param  T  $record
     * @param  array<string, mixed>  $values
     * @return T
     */
    protected function named(Category|Product $record, array $values): Category|Product
    {
        $record->forceFill($values)->save();
        if (isset($values['name_en_auto'])) {
            $record->forceFill(['name_en_auto' => $values['name_en_auto'], 'name_en_auto_source' => $values['name']])->save();
        }

        return $record;
    }

    /** @return list<int> the products a customer sees, in order */
    protected function search(string $words, string $more = ''): array
    {
        return $this->getJson('/api/customers/search?q='.rawurlencode($words).$more)->assertOk()->json('data.products.*.id');
    }

    /**
     * What the answers do wrong, by the words typed.
     *
     * @return array<string, string>
     */
    protected function wrongAnswers(): array
    {
        $wrong = [];
        foreach (self::shopFixture()['queries'] as ['q' => $words, 'first' => $first, 'after' => $after]) {
            $found = $this->search($words);
            $leading = array_slice($found, 0, count($first));
            sort($leading);
            if ($leading !== $first || array_diff(array_slice($found, count($first)), $after) !== []) {
                $wrong[$words] = 'found '.json_encode($found).', expected '.json_encode($first).' and then only '.json_encode($after);
            }
        }

        return $wrong;
    }
}
