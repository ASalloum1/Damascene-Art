<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\DamagedInventoryUnit;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** #302: the chosen location receives a refused parcel and inspects every unit once. */
class RefusedParcelReceiptSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private User $onlineManager;

    private Store $onlineStore;

    private User $branchManager;

    private Store $branch;

    private Product $vase;

    private Product $legacyLamp;

    protected function setUp(): void
    {
        parent::setUp();
        $this->onlineManager = $this->createOnlineManager();
        $this->onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        [$this->branchManager, , $this->branch] = $this->createStoreManagerWithStore('branch@example.com', 'Bab Touma');
        $this->vase = $this->createLegacyProduct($this->branch, 'Refusal Vase', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $this->vase->id, 'store_id' => $this->onlineStore->id, 'quantity' => 5]);
        // An ADR 0043 legacy product: its stock is products.amount while it has no balance row.
        $this->legacyLamp = $this->createLegacyProduct($this->branch, 'Legacy Lamp', amount: 4);
    }

    public function test_the_online_manager_receives_a_parcel_sent_to_the_online_store_and_each_unit_takes_effect_once(): void
    {
        $order = $this->refusedOrder($this->onlineStore);
        [$vaseLine, $lampLine] = $order->productCarts()->orderBy('id')->get()->all();

        $this->signInPortal($this->onlineManager)->getJson('/api/online-manager/refused-parcels')
            ->assertOk()
            ->assertJsonCount(1, 'data.parcels')
            ->assertJsonPath('data.parcels.0.order_id', $order->id)
            ->assertJsonPath('data.parcels.0.order_number', $order->order_number)
            ->assertJsonPath('data.parcels.0.reason', 'no_defect')
            ->assertJsonPath('data.parcels.0.destination', ['store_id' => $this->onlineStore->id, 'name' => $this->onlineStore->name, 'kind' => 'online'])
            ->assertJsonPath('data.parcels.0.can_receive', true)
            ->assertJsonPath('data.parcels.0.received_at', null)
            ->assertJsonCount(4, 'data.parcels.0.units')
            ->assertJsonPath('data.parcels.0.units.0', [
                'product_cart_id' => $vaseLine->id,
                'unit_ordinal' => 1,
                'product_id' => $this->vase->id,
                'product_name' => 'Refusal Vase',
                'product_image' => null,
                'condition' => null,
                'note' => null,
            ])
            ->assertJsonPath('data.parcels.0.units.3.product_cart_id', $lampLine->id);

        $units = [
            ['product_cart_id' => $vaseLine->id, 'unit_ordinal' => 1, 'condition' => 'intact'],
            ['product_cart_id' => $vaseLine->id, 'unit_ordinal' => 2, 'condition' => 'damaged'],
            ['product_cart_id' => $vaseLine->id, 'unit_ordinal' => 3, 'condition' => 'missing', 'note' => '  لم تكن في الطرد  '],
            ['product_cart_id' => $lampLine->id, 'unit_ordinal' => 1, 'condition' => 'intact'],
        ];
        $this->travel(1)->hours();
        $this->receive($this->onlineManager, 'online-manager', $order, $units)
            ->assertOk()
            ->assertJsonPath('data.parcel.received_by', ['id' => $this->onlineManager->id, 'name' => 'Online Manager'])
            ->assertJsonPath('data.parcel.can_receive', false)
            ->assertJsonPath('data.parcel.units.0.condition', 'intact')
            ->assertJsonPath('data.parcel.units.1.condition', 'damaged')
            ->assertJsonPath('data.parcel.units.2.condition', 'missing')
            ->assertJsonPath('data.parcel.units.2.note', 'لم تكن في الطرد')
            ->assertJsonPath('data.parcel.units.3.condition', 'intact');

        $this->assertTrue($order->refusal()->first()->received_at->equalTo(now()->startOfSecond()));
        // Intact: +1 at the destination. A legacy product goes back to products.amount, with no new row.
        $this->assertSame(6, $this->balance($this->vase, $this->onlineStore));
        $this->assertSame(5, (int) $this->legacyLamp->fresh()->amount);
        $this->assertFalse(StoreStockBalance::query()->where('product_id', $this->legacyLamp->id)->exists());
        // Damaged: one unit in the receiver's custody at the destination. Missing: nothing.
        $damaged = DamagedInventoryUnit::query()->sole();
        $this->assertSame([
            'product_id' => $this->vase->id,
            'product_cart_id' => $vaseLine->id,
            'product_name' => 'Refusal Vase',
            'unit_amount' => '100.00',
            'classification_reason' => 'refused_delivery',
            'classified_by_user_id' => $this->onlineManager->id,
            'classified_store_id' => $this->onlineStore->id,
            'current_store_id' => $this->onlineStore->id,
            'status' => 'damaged',
        ], [
            'product_id' => (int) $damaged->product_id,
            'product_cart_id' => (int) $damaged->product_cart_id,
            'product_name' => $damaged->product_name,
            'unit_amount' => $damaged->unit_amount,
            'classification_reason' => $damaged->classification_reason,
            'classified_by_user_id' => (int) $damaged->classified_by_user_id,
            'classified_store_id' => (int) $damaged->classified_store_id,
            'current_store_id' => (int) $damaged->current_store_id,
            'status' => $damaged->status,
        ]);
        $this->assertNotNull($damaged->order_refusal_unit_id);

        // A second receipt (another tab, other choices) returns the stored result and changes nothing.
        $this->travel(1)->hours();
        $this->receive($this->onlineManager, 'online-manager', $order, array_map(fn (array $unit): array => ['condition' => 'intact', 'note' => null] + $unit, $units))
            ->assertOk()
            ->assertJsonPath('data.parcel.units.1.condition', 'damaged');
        $this->assertSame(6, $this->balance($this->vase, $this->onlineStore));
        $this->assertSame(5, (int) $this->legacyLamp->fresh()->amount);
        $this->assertSame(1, DamagedInventoryUnit::query()->count());

        // The order shows who received it, when, and each unit's result, for the online manager and the Admin.
        $this->signInPortal($this->onlineManager)->getJson('/api/online-manager/orders/'.$order->id)
            ->assertOk()
            ->assertJsonPath('data.order.refusal.received_by.id', $this->onlineManager->id)
            ->assertJsonPath('data.order.refusal.units.2', [
                'product_cart_id' => $vaseLine->id,
                'unit_ordinal' => 3,
                'product_id' => $this->vase->id,
                'product_name' => 'Refusal Vase',
                'product_image' => null,
                'condition' => 'missing',
                'note' => 'لم تكن في الطرد',
            ]);
        $this->signInPortal($this->createAdmin())->getJson('/api/admin/orders/'.$order->id)
            ->assertOk()
            ->assertJsonPath('data.order.refusal.received_by.name', 'Online Manager')
            ->assertJsonPath('data.order.refusal.units.1.condition', 'damaged')
            ->assertJsonCount(4, 'data.order.refusal.units');
    }

    /** @param list<array<string, mixed>> $units */
    private function receive(User $actor, string $portal, Cart $order, array $units): TestResponse
    {
        return $this->signInPortal($actor)->postJson(
            '/api/'.$portal.'/refused-parcels/'.$order->refusal()->value('id').'/receive',
            ['units' => $units],
        );
    }

    private function balance(Product $product, Store $store): int
    {
        return (int) StoreStockBalance::query()->where('product_id', $product->id)->where('store_id', $store->id)->value('quantity');
    }

    /**
     * A shipped order of 3 vases (online stock) and 1 legacy lamp, refused through the real
     * online-manager API and sent back to $destination.
     */
    private function refusedOrder(Store $destination, string $reason = 'no_defect'): Cart
    {
        [, $customer] = $this->createCustomer('refusal-customer'.Cart::query()->count().'@example.com');
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'new',
            'order_number' => 'DA-302-'.(Cart::query()->count() + 1),
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'total_price_before_coupon' => 350,
            'total_price_after_coupon' => 350,
        ]);
        Shipping::query()->create([
            'cart_id' => $order->id,
            'recipient_name' => 'Rama Ali',
            'recipient_phone' => '0999555555',
            'country' => 'Syria',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'shipping_type' => 'standard',
            'wrapping_type' => 'standard',
            'shipping_fee' => 38.5,
        ]);
        foreach ([[$this->vase, 3, 100, 'location'], [$this->legacyLamp, 1, 50, 'legacy']] as [$product, $count, $price, $stockType]) {
            $line = ProductCart::query()->create([
                'cart_id' => $order->id,
                'product_id' => $product->id,
                'count' => $count,
                'sum_price' => $count * $price,
                'product_snapshot' => ['name' => $product->name, 'price' => $price, 'store' => ['id' => $this->onlineStore->id, 'name' => $this->onlineStore->name]],
            ]);
            OrderItemAllocation::query()->create([
                'product_cart_id' => $line->id,
                'store_id' => $this->onlineStore->id,
                'quantity' => $count,
                'stock_type' => $stockType,
                'fulfillment_status' => 'received',
            ]);
        }

        $this->signInPortal($this->onlineManager)->postJson('/api/online-manager/orders/'.$order->id.'/ship')->assertOk();
        $this->signInPortal($this->onlineManager)->postJson('/api/online-manager/orders/'.$order->id.'/refuse', [
            'reason' => $reason,
            'destination_store_id' => $destination->id,
        ])->assertOk()->assertJsonPath('data.order.status', 'refused');

        return $order->fresh();
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'online@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}
