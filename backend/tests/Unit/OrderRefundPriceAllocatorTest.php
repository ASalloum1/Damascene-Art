<?php

namespace Tests\Unit;

use App\Services\shared\OrderRefundPriceAllocator;
use PHPUnit\Framework\TestCase;

class OrderRefundPriceAllocatorTest extends TestCase
{
    public function test_allocates_discounted_merchandise_in_cents_and_breaks_equal_remainders_by_order_line_id(): void
    {
        $prices = (new OrderRefundPriceAllocator)->allocate([
            ['line_id' => 2, 'quantity' => 1, 'unit_price' => '1.00'],
            ['line_id' => 1, 'quantity' => 1, 'unit_price' => '1.00'],
        ], '1.01');

        $this->assertSame([
            1 => ['0.51'],
            2 => ['0.50'],
        ], $prices);
    }

    public function test_weighted_unit_allocations_sum_to_the_saved_net_merchandise_total(): void
    {
        $prices = (new OrderRefundPriceAllocator)->allocate([
            ['line_id' => 7, 'quantity' => 1, 'unit_price' => '1.00'],
            ['line_id' => 8, 'quantity' => 1, 'unit_price' => '2.00'],
        ], '1.00');

        $this->assertSame([
            7 => ['0.33'],
            8 => ['0.67'],
        ], $prices);
        $this->assertSame(100, array_sum(array_map(
            fn (array $units): int => array_sum(array_map(fn (string $amount): int => (int) round((float) $amount * 100), $units)),
            $prices,
        )));
    }
}
