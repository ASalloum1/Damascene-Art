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

    public function test_a_paragraph_runs_and_lines_up_by_its_first_letter(): void
    {
        $this->assertMatchesRegularExpression('~^<p dir="ltr" style="[^"]*text-align:left;">Thank you\.<br />\nشكراً &lt;b&gt;</p>$~u', (string) EmailText::paragraph("Thank you.\nشكراً <b>"));
        $this->assertMatchesRegularExpression('~^<p dir="rtl" style="[^"]*text-align:right;">1\. شكراً</p>$~u', (string) EmailText::paragraph('1. شكراً'));
    }

    public function test_a_number_in_plain_text_is_isolated(): void
    {
        $this->assertSame("\u{2066}ORD-20261223-0004\u{2069}", EmailText::plain('ORD-20261223-0004'));
    }
}
