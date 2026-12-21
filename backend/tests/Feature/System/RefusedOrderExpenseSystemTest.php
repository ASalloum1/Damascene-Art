<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\StoreExpense;
use App\Models\TreasuryMovement;
use App\Services\online\RefusedParcelService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\CreatesShippedOnlineOrders;
use Tests\TestCase;

class RefusedOrderExpenseSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use CreatesShippedOnlineOrders;
    use RefreshDatabase;

    private function units(Cart $order): array
    {
        $line = $order->productCarts()->sole();

        return array_map(fn ($ordinal) => [
            'product_cart_id' => $line->id, 'unit_ordinal' => $ordinal, 'condition' => 'intact',
        ], [1, 2]);
    }

    public function test_receipt_requires_a_nonnegative_payment_in_whole_cents_even_when_it_is_zero(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $order = $this->refusedOnlineOrder($this->createRefusingOnlineManager(), $this->onlineStockProduct($branch, 'Tray'), destination: $branch);
        $url = '/api/store-manager/refused-parcels/'.$order->refusal->id.'/receive';
        $body = ['units' => $this->units($order)];
        $this->signInPortal($manager)->withHeader('Accept-Language', 'ar')
            ->post($url, $body)->assertUnprocessable()->assertJsonPath('message', 'Validation failed.')
            ->assertJsonPath('errors.courier_paid.0', 'Enter the amount paid to the courier, or 0 if you paid nothing.');
        $this->withHeader('Accept-Language', 'en')->postJson($url, $body)->assertUnprocessable()
            ->assertJsonPath('errors.courier_paid.0', 'Enter the amount paid to the courier, or 0 if you paid nothing.');
        $maximum = $this->getJson('/api/store-manager/refused-parcels')->assertOk()
            ->assertJsonStructure(['data' => ['parcels' => [['courier_paid_max']]]])->json('data.parcels.0.courier_paid_max');
        foreach ([null, '', -1, '1.001', '1e3', (string) ((int) $maximum + 1), true] as $amount) {
            $this->postJson($url, $body + ['courier_paid' => $amount])
                ->assertUnprocessable()->assertJsonValidationErrors('courier_paid');
        }
        $this->getJson('/api/store-manager/refused-parcels')->assertOk()
            ->assertJsonPath('data.parcels.0.agreed_shipping_price', '12.50')
            ->assertJsonPath('data.parcels.0.can_receive', true);
        $this->postJson($url, $body + ['courier_paid' => 0])->assertOk()
            ->assertJsonPath('data.parcel.courier_paid', '0.00');
        $this->postJson($url, $body + ['courier_paid' => '5.00'])->assertOk()
            ->assertJsonPath('data.parcel.courier_paid', '0.00');
        $this->getJson('/api/store-manager/expenses-vendors')->assertOk()
            ->assertJsonPath('data.expenses', [])->assertJsonPath('data.treasury_movements', []);
    }

    public function test_the_advertised_courier_payment_limit_can_be_recorded_in_full(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $order = $this->refusedOnlineOrder($this->createRefusingOnlineManager(), $this->onlineStockProduct($branch, 'Tray'), destination: $branch);
        $maximum = $this->signInPortal($manager)->getJson('/api/store-manager/refused-parcels')
            ->assertOk()->assertJsonStructure(['data' => ['parcels' => [['courier_paid_max']]]])->json('data.parcels.0.courier_paid_max');
        $this->postJson('/api/store-manager/refused-parcels/'.$order->refusal->id.'/receive', [
            'units' => $this->units($order), 'courier_paid' => $maximum,
        ])->assertOk()->assertJsonPath('data.parcel.courier_paid', $maximum);
    }

    public function test_a_paid_receipt_debits_the_receiving_store_once_and_tracks_the_corrected_amount(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $online = $this->createRefusingOnlineManager();
        $order = $this->refusedOnlineOrder($online, $this->onlineStockProduct($branch, 'Tray'), destination: $branch);
        $url = '/api/store-manager/refused-parcels/'.$order->refusal->id.'/receive';
        $body = ['units' => $this->units($order)];
        $this->signInPortal($manager)->postJson($url, $body + ['courier_paid' => '10.05'])
            ->assertOk()->assertJsonPath('data.parcel.courier_paid', '10.05');
        $this->postJson($url, $body + ['courier_paid' => '12.50'])
            ->assertOk()->assertJsonPath('data.parcel.courier_paid', '10.05');
        $expense = $this->getJson('/api/store-manager/expenses-vendors')->assertOk()
            ->assertJsonCount(1, 'data.expenses')->assertJsonCount(1, 'data.treasury_movements')
            ->assertJsonPath('data.expenses.0.order_number', $order->order_number)
            ->assertJsonPath('data.expenses.0.amount', 10.05)->json('data.expenses.0.id');
        $this->getJson('/api/store-manager/reports/financial')->assertOk()
            ->assertJsonPath('data.expenses.items.0.id', $expense)
            ->assertJsonPath('data.expenses.items.0.order_number', $order->order_number);
        $this->assertDatabaseHas('treasury_movements', [
            'movement_type' => 'store_expense', 'store_id' => $branch->id, 'source_id' => $expense, 'signed_amount' => -10.05,
        ]);
        $this->signInPortal($online)->getJson('/api/online-manager/refused-parcels')
            ->assertOk()->assertJsonPath('data.parcels.0.courier_paid', null);

        $this->travel(1)->day();
        $correction = '/api/admin/expenses-vendors/expenses/'.$expense.'/correction';
        $data = ['description' => 'Adjusted fee', 'reason' => 'Receipt', 'amount' => '9.99'];
        $this->signInPortal($this->createAdmin())->withHeader('Accept-Language', 'ar')->patchJson($correction, $data + ['category' => 'misc'])
            ->assertUnprocessable()->assertJsonValidationErrors('category')
            ->assertJsonPath('errors.category.0', 'A courier fee linked to a refused order must stay in Transport.');
        $this->patchJson($correction, $data + ['category' => 'transport'])->assertOk();
        $this->travelBack();
        $this->signInPortal($manager)->getJson('/api/store-manager/daily-log')->assertOk()
            ->assertJsonCount(2, 'data.entries')->assertJsonPath('data.entries.0.amount', '9.99')
            ->assertJsonPath('data.entries.0.order_number', $order->order_number)
            ->assertJsonPath('data.entries.1.courier_paid', '9.99')->assertJsonMissingPath('data.entries.1.amount');
        $this->getJson('/api/store-manager/refused-parcels')->assertOk()->assertJsonPath('data.parcels.0.courier_paid', '9.99');
    }

    public function test_a_legacy_receipt_has_no_recorded_courier_answer(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $order = $this->refusedOnlineOrder($this->createRefusingOnlineManager(), $this->onlineStockProduct($branch, 'Tray'), destination: $branch);
        $order->refusal->forceFill(['received_at' => now(), 'received_by_user_id' => $manager->id, 'courier_payment_recorded' => false])->save();
        $this->signInPortal($manager)->getJson('/api/store-manager/refused-parcels')->assertOk()
            ->assertJsonPath('data.parcels.0.can_receive', false)->assertJsonPath('data.parcels.0.courier_paid', null);
        $this->getJson('/api/store-manager/daily-log')->assertOk()
            ->assertJsonPath('data.entries.0.type', 'refused_parcel')->assertJsonPath('data.entries.0.courier_paid', null);
    }

    public function test_a_treasury_insert_failure_rolls_back_damage_stock_payment_and_receipt(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->onlineStockProduct($branch, 'Tray');
        $order = $this->refusedOnlineOrder($this->createRefusingOnlineManager(), $product, destination: $branch);
        $units = $this->units($order);
        $units[1]['condition'] = 'damaged';
        TreasuryMovement::creating(function () {
            throw new \RuntimeException('Simulated treasury insert failure');
        });
        // Exercise the receipt transaction independently of the portal session transaction.
        try {
            app(RefusedParcelService::class)->receive($branch, $manager, $order->refusal->id, $units, '0.01');
            $this->fail('The failed treasury insert must abort receipt.');
        } catch (\RuntimeException $error) {
            $this->assertSame('Simulated treasury insert failure', $error->getMessage());
        }
        $this->assertDatabaseHas('order_refusals', ['id' => $order->refusal->id, 'courier_payment_recorded' => false]);
        $this->assertNull($order->refusal->fresh()->received_at);
        $this->assertDatabaseCount('order_refusal_units', 0);
        $this->assertDatabaseCount('damaged_inventory_units', 0);
        $this->assertDatabaseCount('store_expenses', 0);
        $this->assertDatabaseCount('treasury_movements', 0);
        $this->assertDatabaseMissing('store_stock_balances', ['product_id' => $product->id, 'store_id' => $branch->id]);
    }

    public function test_an_expense_failure_rolls_back_the_inspection_and_stock(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->onlineStockProduct($branch, 'Tray');
        $order = $this->refusedOnlineOrder($this->createRefusingOnlineManager(), $product, destination: $branch);
        StoreExpense::creating(function () {
            throw new \RuntimeException('Simulated expense write failure');
        });
        $this->signInPortal($manager)->postJson('/api/store-manager/refused-parcels/'.$order->refusal->id.'/receive', [
            'units' => $this->units($order), 'courier_paid' => '0.01',
        ])->assertServerError();
        $this->assertNull($order->refusal->fresh()->received_at);
        $this->assertDatabaseCount('order_refusal_units', 0);
        $this->assertDatabaseMissing('store_stock_balances', ['product_id' => $product->id, 'store_id' => $branch->id]);
    }

    public function test_an_order_cannot_be_linked_manually_from_the_expense_form(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $order = $this->refusedOnlineOrder($this->createRefusingOnlineManager(), $this->onlineStockProduct($branch, 'Tray'), destination: $branch);
        $data = [
            'request_key' => (string) Str::uuid(), 'description' => 'Courier',
            'category' => 'transport', 'amount' => '12.50', 'order_number' => $order->order_number,
        ];
        $id = $this->signInPortal($manager)->postJson('/api/store-manager/expenses', $data)
            ->assertCreated()->assertJsonPath('data.expense.order_number', null)->json('data.expense.id');
        $this->signInPortal($this->createAdmin())->patchJson("/api/admin/expenses-vendors/expenses/$id/correction",
            ['amount' => '10.00', 'reason' => 'Invoice'] + $data)
            ->assertOk()->assertJsonPath('data.expense.order_number', null);
    }
}
