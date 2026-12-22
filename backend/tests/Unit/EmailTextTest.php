<?php

namespace Tests\Unit;

use App\Support\EmailText;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class EmailTextTest extends TestCase
{
    /** @return array<string, array{string, string}> */
    public static function values(): array
    {
        return [
            'a phone' => ['+963 944 123 456', 'ltr'],
            'a discount' => ['−$118.55', 'ltr'],
            'an order number' => ['ORD-20261223-0004', 'ltr'],
            'a Latin name with Arabic in it' => ['Rana الخطيب (Khatib)', 'ltr'],
            'an Arabic name with Latin in it' => ['رنا (Khatib)', 'rtl'],
            'an Arabic street that starts with its number' => ['12، شارع القصاع', 'rtl'],
        ];
    }

    #[DataProvider('values')]
    public function test_a_value_carries_the_direction_of_its_first_letter(string $value, string $direction): void
    {
        $this->assertSame("<span dir=\"{$direction}\">{$value}</span>", (string) EmailText::value($value));
    }

    public function test_a_value_is_escaped(): void
    {
        $this->assertSame('<span dir="ltr">Rana &lt;b&gt;</span>', (string) EmailText::value('Rana <b>'));
    }
}
