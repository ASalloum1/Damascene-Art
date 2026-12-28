<?php

namespace Tests\Unit;

use App\Models\Category;
use App\Support\ProductKind;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class ProductKindTest extends TestCase
{
    /** @return array<string, array{?string, ?string}> */
    public static function names(): array
    {
        return [
            'two words' => ['صواني صدف', 'صواني'],
            'the same first word' => ['صواني موزاييك', 'صواني'],
            'one word' => ['بورتيكليه', 'بورتيكليه'],
            'with vowel signs' => ['مَصبّات نحاس', 'مَصبّات'],
            'spaces and signs around the word' => ['  «مرايا»، صدف', 'مرايا'],
            'no word' => ['12', null],
            'empty' => ['', null],
            'without a name' => [null, null],
        ];
    }

    #[DataProvider('names')]
    public function test_the_kind_is_the_first_word_of_the_arabic_name(?string $name, ?string $kind): void
    {
        $this->assertSame($kind, ProductKind::of(new Category(['name' => $name, 'name_en' => 'Boxes'])));
    }

    public function test_a_product_without_a_category_has_no_kind(): void
    {
        $this->assertNull(ProductKind::of(null));
    }
}
