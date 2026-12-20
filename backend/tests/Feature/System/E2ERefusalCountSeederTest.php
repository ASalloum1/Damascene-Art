<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\Product;
use App\Services\online\OnlineOrderFulfillmentService;
use Database\Seeders\E2EOnlineInventorySeeder;
use Database\Seeders\E2EOnlineManagerSeeder;
use Database\Seeders\E2ERefusalCountSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** The «مرات الرفض بلا عيب» E2E customer (#303) refused one parcel without a defect and one with. */
class E2ERefusalCountSeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_seeds_two_real_refusals_of_which_only_the_one_without_defect_counts(): void
    {
        $this->seed();
        $this->seed([E2EOnlineInventorySeeder::class, E2EOnlineManagerSeeder::class, E2ERefusalCountSeeder::class]);

        $this->assertSame([], DB::select('PRAGMA foreign_key_check'));
        $fulfillment = app(OnlineOrderFulfillmentService::class);
        foreach (E2ERefusalCountSeeder::REFUSALS as $name => $reason) {
            $this->assertFalse(Product::query()->customerVisible()->where('name', $name)->exists(), $name);
            $order = Cart::query()
                ->whereHas('productCarts', fn ($query) => $query->where('product_snapshot->name', $name))
                ->sole();
            $payload = $fulfillment->onlineOrder($order->id);
            $this->assertSame('refused', $payload['status'], $name);
            $this->assertSame($reason, $payload['refusal']['reason'], $name);
            $this->assertSame(E2ERefusalCountSeeder::CUSTOMER, $payload['customer']['email']);
            $this->assertSame(1, $payload['customer_no_defect_refusals'], $name);
            // Placed and refused long ago, so no stack's figures for today or this year move.
            $this->assertTrue($order->placed_at->lt(now()->subYear()), $name);
        }
        $this->assertFalse(Carbon::hasTestNow(), 'the seeder resets the clock');
    }
}
