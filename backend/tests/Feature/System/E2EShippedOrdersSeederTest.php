<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\OrderItemAllocation;
use App\Services\online\OnlineOrderFulfillmentService;
use Database\Seeders\E2EOnlineInventorySeeder;
use Database\Seeders\E2EOnlineManagerSeeder;
use Database\Seeders\E2EShippedOrdersSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** The delivery-outcome E2E orders (#297) reach «تم الشحن» through checkout and «شحن». */
class E2EShippedOrdersSeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_seeds_one_shipped_order_per_product_ready_to_deliver_or_refuse(): void
    {
        $this->seed();
        $this->seed([E2EOnlineInventorySeeder::class, E2EOnlineManagerSeeder::class, E2EShippedOrdersSeeder::class]);

        $this->assertSame([], DB::select('PRAGMA foreign_key_check'));
        $fulfillment = app(OnlineOrderFulfillmentService::class);
        foreach (E2EShippedOrdersSeeder::PRODUCTS as $name) {
            $order = Cart::query()
                ->whereHas('productCarts', fn ($query) => $query->where('product_snapshot->name', $name))
                ->sole();
            $payload = $fulfillment->onlineOrder($order->id);
            $this->assertSame('shipped', $payload['status'], $name);
            $this->assertTrue($payload['can_deliver'] && $payload['can_refuse'], $name);
            $this->assertSame('customer3@example.com', $payload['customer']['email']);
            $this->assertSame(['received'], OrderItemAllocation::query()
                ->whereHas('productCart', fn ($query) => $query->where('cart_id', $order->id))
                ->pluck('fulfillment_status')->unique()->values()->all());
            // Placed and shipped long ago, so no stack's figures for today or this year move.
            $this->assertTrue($order->placed_at->lt(now()->subYear()), $name);
        }
        $this->assertFalse(Carbon::hasTestNow(), 'the seeder resets the clock');
    }
}
