<?php

namespace Tests\Unit;

use App\Models\Category;
use App\Models\Product;
use App\Support\Lettering;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class LetteringTest extends TestCase
{
    /** @return array<string, array{?string, ?string, ?string, ?string, string}> */
    public static function products(): array
    {
        return [
            'a wooden box' => ['صندوق بأغصان الصدف الأبيض', null, 'صناديق صدف', 'Shell inlay boxes', Lettering::ANY],
            'a product that says nothing' => ['بورتيكليه مرساة', 'Keychain', 'بورتيكليه', null, Lettering::ANY],
            'without a category' => ['صندوق', null, null, null, Lettering::ANY],
            'tile by its category' => ['فازة «إذا أحب القلب قلباً»', null, 'فازات قيشاني', null, Lettering::NONE],
            'tile by its name' => ['فنجان من القيشاني', null, 'هدايا', null, Lettering::NONE],
            'tile in English' => ['فازة زرقاء', 'Blue vase', 'فازات', 'Ceramic vases', Lettering::NONE],
            'a reptile is no tile' => ['صندوق', 'Reptile box', 'هدايا', 'Gifts', Lettering::ANY],
            'brass by its category' => ['دلة منقوشة', null, 'مصبات نحاس', 'Brass coffee pots', Lettering::NO_SHELL],
            'copper in English' => ['صينية', 'Copper Tray', 'هدايا', null, Lettering::NO_SHELL],
            'a wooden box with a brass lock' => ['صندوق خشب بقفل نحاس', null, 'هدايا', null, Lettering::ANY],
        ];
    }

    #[DataProvider('products')]
    public function test_the_words_of_a_product_say_what_can_be_written_on_it(?string $name, ?string $english, ?string $category, ?string $categoryEnglish, string $lettering): void
    {
        $product = new Product(['name' => $name, 'name_en' => $english]);
        $product->setRelation('category', $category === null ? null : new Category(['name' => $category, 'name_en' => $categoryEnglish]));

        $this->assertSame($lettering, Lettering::on($product));
    }

    /** @return array<string, array{string, bool}> */
    public static function wishes(): array
    {
        return [
            'a name' => ['اكتب اسم نور على الغطاء', true],
            'to engrave' => ['بدّي ينحفر عليها محمد', true],
            'names' => ['الأسماء: محمد وسارة', true],
            'a logo' => ['انقشوا شعارنا', true],
            'in English' => ['Write Nour on it', true],
            'another colour' => ['بالحجم نفسه، لكن بلون أخضر', false],
            'another pattern' => ['غيّر النقش إلى أزرق', false],
            'none at all' => ['لون أزرق بدون اسم أو كتابة', false],
            'the old one away' => ['احذفوا الكتابة وغيّروا اللون', false],
            'none in English' => ['The same in green, without a name', false],
        ];
    }

    #[DataProvider('wishes')]
    public function test_a_wish_for_words_is_told_from_another_one(string $wish, bool $isForWords): void
    {
        $this->assertSame($isForWords, Lettering::isWishedIn($wish));
    }
}
