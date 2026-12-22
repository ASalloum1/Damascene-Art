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
use App\Services\online\OnlineInventoryService;
use App\Services\online\RefusedParcelService;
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
                'unit_price' => '100.00',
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
                'unit_price' => '100.00',
                'condition' => 'missing',
                'note' => 'لم تكن في الطرد',
            ]);
        $this->signInPortal($this->createAdmin())->getJson('/api/admin/orders/'.$order->id)
            ->assertOk()
            ->assertJsonPath('data.order.refusal.received_by.name', 'Online Manager')
            ->assertJsonPath('data.order.refusal.units.1.condition', 'damaged')
            ->assertJsonCount(4, 'data.order.refusal.units');
    }

    public function test_online_receipt_sees_a_branch_migration_when_it_obtains_the_product(): void
    {
        $online = $this->refusedOrder($this->onlineStore);
        $branch = $this->refusedOrder($this->branch);
        $received = false;
        // Simulate the other receipt finishing while the online receipt waits for the lamp.
        Product::retrieved(function (Product $product) use ($branch, &$received): void {
            if ($received || ! $product->is($this->legacyLamp)) {
                return;
            }
            $received = true;
            app(RefusedParcelService::class)->receive(
                $this->branch, $this->branchManager, $branch->refusal->id, $this->allUnits($branch, 'intact'), '0',
            );
        });

        $this->receive($this->onlineManager, 'online-manager', $online, $this->allUnits($online, 'intact'))->assertOk();

        $this->assertSame(1, $this->balance($this->legacyLamp, $this->branch));
        $this->assertSame(5, $this->shopStock($this->legacyLamp));
        $this->assertSame(0, (int) $this->legacyLamp->fresh()->amount);
    }

    public function test_only_the_branch_chosen_as_destination_lists_and_receives_its_parcel(): void
    {
        [$otherManager, , $otherBranch] = $this->createStoreManagerWithStore('other@example.com', 'Midan');
        $toBranch = $this->refusedOrder($this->branch, 'defect');
        $toOnline = $this->refusedOrder($this->onlineStore);
        $units = $this->allUnits($toBranch, 'intact');
        $units[1]['condition'] = 'damaged';

        // The online manager sees every parcel but can act only on its own.
        $this->signInPortal($this->onlineManager)->getJson('/api/online-manager/refused-parcels')
            ->assertOk()
            ->assertJsonCount(2, 'data.parcels')
            ->assertJsonPath('data.parcels.0.order_id', $toOnline->id)
            ->assertJsonPath('data.parcels.0.can_receive', true)
            ->assertJsonPath('data.parcels.1.order_id', $toBranch->id)
            ->assertJsonPath('data.parcels.1.can_receive', false);
        $this->signInPortal($this->branchManager)->getJson('/api/store-manager/refused-parcels')
            ->assertOk()
            ->assertJsonCount(1, 'data.parcels')
            ->assertJsonPath('data.parcels.0.order_id', $toBranch->id)
            ->assertJsonPath('data.parcels.0.reason', 'defect')
            ->assertJsonPath('data.parcels.0.can_receive', true);
        $this->signInPortal($otherManager)->getJson('/api/store-manager/refused-parcels')
            ->assertOk()
            ->assertJsonCount(0, 'data.parcels');

        // Another location gets 404 and nothing changes.
        $this->receive($this->onlineManager, 'online-manager', $toBranch, $units)->assertNotFound();
        $this->receive($otherManager, 'store-manager', $toBranch, $units)->assertNotFound();
        $this->receive($this->branchManager, 'store-manager', $toOnline, $this->allUnits($toOnline, 'intact'))->assertNotFound();
        $this->assertNull($toBranch->refusal()->value('received_at'));
        $this->assertFalse(StoreStockBalance::query()->where('store_id', $this->branch->id)->exists());

        $this->assertSame(4, $this->shopStock($this->legacyLamp));

        $this->receive($this->branchManager, 'store-manager', $toBranch, $units)
            ->assertOk()
            ->assertJsonPath('data.parcel.received_by.id', $this->branchManager->id);
        $this->assertSame(2, $this->balance($this->vase, $this->branch));
        $this->assertSame(5, $this->balance($this->vase, $this->onlineStore));
        // #302: the intact legacy lamp lands at the branch that received it. Its legacy amount moves
        // once into an online-store row, so the shop keeps selling the same 4 and nothing counts twice.
        $this->assertSame(1, $this->balance($this->legacyLamp, $this->branch));
        $this->assertSame(4, $this->balance($this->legacyLamp, $this->onlineStore));
        $this->assertSame(0, (int) $this->legacyLamp->fresh()->amount);
        $this->assertSame(4, $this->shopStock($this->legacyLamp));
        $damaged = DamagedInventoryUnit::query()->sole();
        $this->assertSame([$this->branch->id, $this->branch->id, $this->branchManager->id, 'refused_delivery'], [
            (int) $damaged->current_store_id, (int) $damaged->classified_store_id, (int) $damaged->classified_by_user_id, $damaged->classification_reason,
        ]);

        // Received parcels follow the pending ones.
        $this->signInPortal($this->onlineManager)->getJson('/api/online-manager/refused-parcels')
            ->assertJsonPath('data.parcels.0.order_id', $toOnline->id)
            ->assertJsonPath('data.parcels.1.order_id', $toBranch->id)
            ->assertJsonPath('data.parcels.1.units.1.condition', 'damaged');
    }

    public function test_every_unit_is_inspected_exactly_once_and_a_missing_unit_needs_a_note(): void
    {
        $order = $this->refusedOrder($this->onlineStore);
        $units = $this->allUnits($order, 'intact');
        $wrongOrdinal = $units;
        $wrongOrdinal[0]['unit_ordinal'] = 4;
        $duplicated = $units;
        $duplicated[1] = $duplicated[0];
        $missingNote = $units;
        $missingNote[2] = ['condition' => 'missing', 'note' => '   '] + $missingNote[2];
        $unknownCondition = $units;
        $unknownCondition[0]['condition'] = 'sound';

        $this->receive($this->onlineManager, 'online-manager', $order, array_slice($units, 0, 3))->assertUnprocessable()->assertJsonValidationErrors('units');
        $this->receive($this->onlineManager, 'online-manager', $order, $wrongOrdinal)->assertUnprocessable()->assertJsonValidationErrors('units');
        $this->receive($this->onlineManager, 'online-manager', $order, $duplicated)->assertUnprocessable()->assertJsonValidationErrors('units');
        $this->receive($this->onlineManager, 'online-manager', $order, $missingNote)->assertUnprocessable()->assertJsonValidationErrors('units.2.note');
        $this->receive($this->onlineManager, 'online-manager', $order, $unknownCondition)->assertUnprocessable()->assertJsonValidationErrors('units.0.condition');

        $this->assertNull($order->refusal()->value('received_at'));
        $this->assertSame(5, $this->balance($this->vase, $this->onlineStore));
        $this->assertSame(4, (int) $this->legacyLamp->fresh()->amount);
    }

    public function test_a_parcel_is_received_only_while_its_order_is_refused(): void
    {
        $order = $this->refusedOrder($this->onlineStore);
        Cart::query()->whereKey($order->id)->update(['status' => 'cancelled']);

        $this->receive($this->onlineManager, 'online-manager', $order, $this->allUnits($order, 'intact'))->assertStatus(409);
        $this->assertNull($order->refusal()->value('received_at'));
        $this->assertSame(5, $this->balance($this->vase, $this->onlineStore));
    }

    public function test_a_piece_whose_product_card_is_gone_can_only_be_recorded_missing(): void
    {
        $order = $this->refusedOrder($this->onlineStore);
        ProductCart::query()->where('cart_id', $order->id)->where('product_id', $this->vase->id)->update(['product_id' => null]);

        $this->receive($this->onlineManager, 'online-manager', $order, $this->allUnits($order, 'intact'))->assertStatus(409);
        $this->assertNull($order->refusal()->value('received_at'));
        $this->assertSame(4, (int) $this->legacyLamp->fresh()->amount);

        $missing = array_map(fn (array $unit): array => ['condition' => 'missing', 'note' => 'لم تصل'] + $unit, $this->allUnits($order, 'missing'));
        $this->receive($this->onlineManager, 'online-manager', $order, $missing)
            ->assertOk()
            ->assertJsonPath('data.parcel.units.0.product_id', null)
            ->assertJsonPath('data.parcel.units.0.condition', 'missing');
        $this->assertSame(5, $this->balance($this->vase, $this->onlineStore));
        $this->assertSame(0, DamagedInventoryUnit::query()->count());
    }

    public function test_intact_units_appear_in_the_receivers_daily_log_on_the_day_of_receipt(): void
    {
        $order = $this->refusedOrder($this->onlineStore);
        $toBranch = $this->refusedOrder($this->branch);
        $units = $this->allUnits($order, 'intact');
        $units[1]['condition'] = 'damaged';
        $units[2] = ['condition' => 'missing', 'note' => 'ضائعة'] + $units[2];
        $this->travelTo(now()->addDay()->setTime(9, 0));
        $this->receive($this->onlineManager, 'online-manager', $order, $units)->assertOk();
        $this->receive($this->branchManager, 'store-manager', $toBranch, $this->allUnits($toBranch, 'intact'))->assertOk();

        $restocks = fn (string $portal, User $actor, ?string $date = null): array => collect(
            $this->signInPortal($actor)->getJson('/api/'.$portal.'/daily-log'.($date ? '?date='.$date : ''))->assertOk()->json('data.movements')
        )->where('type', 'refusal_restock')->values()->all();

        $online = $restocks('online-manager', $this->onlineManager);
        $this->assertCount(2, $online);
        $this->assertSame([[1, 'in', $this->onlineStore->id, $order->order_number], [1, 'in', $this->onlineStore->id, $order->order_number]], array_map(
            fn (array $row): array => [$row['quantity_delta'], $row['direction'], $row['store_id'], $row['reference']],
            $online,
        ));
        $this->assertEqualsCanonicalizing([$this->vase->id, $this->legacyLamp->id], array_column($online, 'product_id'));
        $this->assertCount(4, $restocks('store-manager', $this->branchManager));
        $this->assertSame([], $restocks('online-manager', $this->onlineManager, now()->subDay()->format('Y-m-d')));
    }

    /** @return list<array<string, mixed>> */
    private function allUnits(Cart $order, string $condition): array
    {
        return $order->productCarts()->orderBy('id')->get()
            ->flatMap(fn (ProductCart $line): array => array_map(
                fn (int $ordinal): array => ['product_cart_id' => $line->id, 'unit_ordinal' => $ordinal, 'condition' => $condition],
                range(1, (int) $line->count),
            ))->values()->all();
    }

    /** @param list<array<string, mixed>> $units */
    private function receive(User $actor, string $portal, Cart $order, array $units): TestResponse
    {
        return $this->signInPortal($actor)->postJson(
            '/api/'.$portal.'/refused-parcels/'.$order->refusal()->value('id').'/receive',
            ['units' => $units, 'courier_paid' => 0],
        );
    }

    /** What the shop offers a customer of $product. */
    private function shopStock(Product $product): int
    {
        // Customers never receive the stock count (D14), so read the online balance on the server.
        $this->postJson('/api/customers/products/details', ['product_id' => $product->id])->assertOk()->assertJsonMissingPath('data.product.amount');

        return app(OnlineInventoryService::class)->customerAvailability([$product->fresh()])[$product->id];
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

        $this->signInPortal($this->onlineManager)->postJson('/api/online-manager/orders/'.$order->id.'/ship', ['agreed_shipping_price' => 12.50])->assertOk();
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
