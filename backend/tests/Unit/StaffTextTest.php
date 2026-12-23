<?php

namespace Tests\Unit;

use App\Support\StaffText;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class StaffTextTest extends TestCase
{
    /** @return array<string, array{int|float|string, string, string}> */
    public static function amounts(): array
    {
        return [
            'whole' => ['65.00', '$65', '+$65'],
            'thousands with cents' => [1234.5, '$1,234.50', '+$1,234.50'],
            'negative' => ['-12.50', '−$12.50', '−$12.50'],
            'large negative' => ['-384251.79', '−$384,251.79', '−$384,251.79'],
            'cents only' => ['0.05', '$0.05', '+$0.05'],
            'zero' => [0, '$0', '$0'],
        ];
    }

    /** The staff screens' form (ADR 0037): frontend/shared/staffCurrency.mjs. */
    #[DataProvider('amounts')]
    public function test_money_reads_as_on_the_staff_screens(int|float|string $amount, string $plain, string $signed): void
    {
        $this->assertSame($plain, StaffText::money($amount));
        $this->assertSame($signed, StaffText::money($amount, explicitSign: true));
    }

    /** @return array<string, array{string, int, string, string}> */
    public static function counts(): array
    {
        return [
            'no pieces' => ['piece', 0, '0 قطعة', '0 pieces'],
            'one piece' => ['piece', 1, 'قطعة واحدة', '1 piece'],
            'two pieces' => ['piece', 2, 'قطعتان', '2 pieces'],
            'three pieces' => ['piece', 3, '3 قطع', '3 pieces'],
            'ten pieces' => ['piece', 10, '10 قطع', '10 pieces'],
            'eleven pieces' => ['piece', 11, '11 قطعة', '11 pieces'],
            'one product' => ['product', 1, 'منتج واحد', '1 product'],
            'two products' => ['product', 2, 'منتجان', '2 products'],
            'five products' => ['product', 5, '5 منتجات', '5 products'],
            'eleven products' => ['product', 11, '11 منتجاً', '11 products'],
            'a hundred products' => ['product', 100, '100 منتج', '100 products'],
            'a hundred and two products' => ['product', 102, '102 منتج', '102 products'],
            'a hundred and three products' => ['product', 103, '103 منتجات', '103 products'],
            'over a thousand pieces' => ['piece', 1250, '1,250 قطعة', '1,250 pieces'],
            'a hundred and eleven products' => ['product', 111, '111 منتجاً', '111 products'],
        ];
    }

    #[DataProvider('counts')]
    public function test_a_count_takes_the_right_word(string $kind, int $count, string $arabic, string $english): void
    {
        $this->assertSame($arabic, StaffText::count($kind, $count));
        $this->assertSame($english, StaffText::count($kind, $count, 'en'));
    }

    public function test_only_the_dual_changes_after_a_preposition(): void
    {
        $this->assertSame('قطعتين', StaffText::count('piece', 2, afterPreposition: true));
        $this->assertSame('منتجين', StaffText::count('product', 2, afterPreposition: true));
        $this->assertSame('قطعة واحدة', StaffText::count('piece', 1, afterPreposition: true));
        $this->assertSame('3 قطع', StaffText::count('piece', 3, afterPreposition: true));
        $this->assertSame('2 pieces', StaffText::count('piece', 2, 'en', afterPreposition: true));
    }

    /** @return array<string, array{string, string, string}> */
    public static function times(): array
    {
        return [
            'just after midnight' => ['00:05', '12:05 ص', '12:05 AM'],
            'morning' => ['09:30', '09:30 ص', '09:30 AM'],
            'noon' => ['12:00', '12:00 م', '12:00 PM'],
            'night' => ['23:20', '11:20 م', '11:20 PM'],
        ];
    }

    #[DataProvider('times')]
    public function test_a_time_reads_on_the_twelve_hour_clock(string $time, string $arabic, string $english): void
    {
        $this->assertSame($arabic, StaffText::clock($time));
        $this->assertSame($english, StaffText::clock($time, 'en'));
    }

    public function test_a_name_and_a_code_sit_in_their_own_isolates(): void
    {
        $this->assertSame("\u{2068}نحاسيات Lantern\u{2069}", StaffText::name('نحاسيات Lantern'));
        $this->assertSame("\u{2066}TR-0001\u{2069}", StaffText::code('TR-0001'));
    }
}
