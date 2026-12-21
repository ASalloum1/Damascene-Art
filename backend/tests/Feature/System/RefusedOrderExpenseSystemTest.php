<?php

namespace Tests\Feature\System;

use App\Models\Cart;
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
            ->postJson($url, $body)->assertUnprocessable()
            ->assertJsonPath('errors.courier_paid.0', 'أدخل المبلغ المدفوع للمندوب، أو 0 إذا لم تدفع شيئاً.');
        foreach ([null, '', -1, '1.001', '1e3', '1000000000000', true] as $amount) {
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

    public function test_an_order_cannot_be_linked_manually_from_the_expense_form(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $order = $this->refusedOnlineOrder($this->createRefusingOnlineManager(), $this->onlineStockProduct($branch, 'Tray'), destination: $branch);
        $this->signInPortal($manager)->postJson('/api/store-manager/expenses', [
            'request_key' => (string) Str::uuid(), 'description' => 'Courier',
            'category' => 'transport', 'amount' => '12.50', 'order_number' => $order->order_number,
        ])->assertUnprocessable()->assertJsonValidationErrors('order_number');
    }
}
