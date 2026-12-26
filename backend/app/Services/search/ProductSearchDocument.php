<?php

namespace App\Services\search;

use App\Models\Product;

/**
 * What the search knows about a product: the words of its names and of its category's names,
 * and nothing else. Never the supplying branch (ADR 0041), a price, a quantity or a customer.
 * The engine keeps these, and the search without the engine reads the same (ADR 0062).
 */
final class ProductSearchDocument
{
    /** The fields that are searched, the closest first: a name counts before a category. */
    public const FIELDS = ['name', 'english_name', 'name_other_words', 'category', 'category_english', 'category_other_words'];

    /** @return array<int, array<string, int|string>> every product customers may see, by id */
    public static function ofTheShop(): array
    {
        return Product::query()->customerVisible()->with('category')->orderBy('id')->get()
            ->mapWithKeys(fn (Product $product): array => [$product->id => self::of($product)])->all();
    }

    /** @return array{id: int, name: string, english_name: string, name_other_words: string, category: string, category_english: string, category_other_words: string} */
    public static function of(Product $product): array
    {
        $name = (string) $product->name;
        $english = (string) $product->english_name;
        $category = (string) $product->category?->name;
        $categoryEnglish = (string) $product->category?->english_name;

        return [
            'id' => (int) $product->id,
            'name' => implode(' ', SearchText::words($name)),
            'english_name' => implode(' ', SearchText::words($english)),
            'name_other_words' => implode(' ', self::otherWords($name.' '.$english)),
            'category' => implode(' ', SearchText::words($category)),
            'category_english' => implode(' ', SearchText::words($categoryEnglish)),
            'category_other_words' => implode(' ', self::otherWords($category.' '.$categoryEnglish)),
        ];
    }

    /**
     * Other words that find the same names: a word without the و ب ل written onto it («بنجمة»,
     * «ومطعّمة»), a plural as written, for whoever has typed only its beginning, and the words
     * customers use for the same thing.
     *
     * @return list<string>
     */
    private static function otherWords(string $names): array
    {
        $words = SearchText::words($names);
        $more = SearchText::fold($names);
        foreach ($words as $word) {
            if (preg_match('/^[وبل](.{3,})$/u', $word, $rest) === 1) {
                $more[] = $rest[1];
            }
        }
        $same = self::sameWords();
        foreach ([...$words, ...$more] as $word) {
            array_push($more, ...($same[$word] ?? []));
        }

        return array_values(array_diff(array_unique($more), $words));
    }

    /** @return array<string, list<string>> each word of a group to the words of its group */
    private static function sameWords(): array
    {
        return once(function (): array {
            $same = [];
            foreach (config('product_search.same_words') as $group) {
                $words = SearchText::words(implode(' ', $group));
                $same += array_fill_keys($words, $words);
            }

            return $same;
        });
    }
}
