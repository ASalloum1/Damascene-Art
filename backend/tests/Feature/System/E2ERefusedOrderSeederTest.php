<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\Store;
use App\Models\SystemNotification;
use App\Services\online\OnlineOrderFulfillmentService;
use Database\Seeders\E2ERefusedOrderSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** The refused-order E2E order (#301) reaches «مرفوض عند الاستلام» through the real services. */
class E2ERefusedOrderSeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_seeds_one_order_refused_to_downtown_and_tells_downtown(): void
    {
        $this->seed();
        $this->seed(E2ERefusedOrderSeeder::class);

        $this->assertSame([], DB::select('PRAGMA foreign_key_check'));
        $order = Cart::query()->whereHas('customer.user', fn ($query) => $query->where('email', E2ERefusedOrderSeeder::CUSTOMER))->sole();
        $payload = app(OnlineOrderFulfillmentService::class)->onlineOrder($order->id);
        $this->assertSame('refused', $payload['status']);
        $this->assertSame([E2ERefusedOrderSeeder::PRODUCT], array_column($payload['items'], 'product_name'));
        $this->assertSame(['no_defect', E2ERefusedOrderSeeder::BRANCH], [$payload['refusal']['reason'], $payload['refusal']['destination']['name']]);

        $downtown = Store::query()->where('name', E2ERefusedOrderSeeder::BRANCH)->sole();
        $this->assertSame(
            '/store/returns?section=parcels&open='.$payload['refusal']['id'],
            SystemNotification::query()->where('audience', 'store-manager')->where('store_id', $downtown->id)
                ->where('link', 'like', '/store/returns%')->sole()->link,
        );
    }
}
