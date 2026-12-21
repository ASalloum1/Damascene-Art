<?php

namespace Tests\Feature\System;

use App\Support\ApiPresenter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\CreatesShippedOnlineOrders;
use Tests\TestCase;

class RefusedOrderExpenseSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use CreatesShippedOnlineOrders;
    use RefreshDatabase;

    public static function invalidLinks(): array
    {
        return [
            'unknown order' => ['unknown', 'ar'],
            'shipped order' => ['shipped', 'en'],
            'another location' => ['foreign', 'ar'],
            'another category' => ['supplies', 'en'],
        ];
    }

    #[DataProvider('invalidLinks')]
    public function test_invalid_links_do_not_disclose_an_order_or_move_cash(string $case, string $language): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $online = $this->createRefusingOnlineManager();
        $product = $this->onlineStockProduct($branch, 'Tray');
        $number = match ($case) {
            'unknown' => 'UNKNOWN-351',
            'shipped' => $this->shippedOnlineOrder($online, $product)->order_number,
            'foreign' => $this->refusedOnlineOrder($online, $product)->order_number,
            'supplies' => $this->refusedOnlineOrder($online, $product, destination: $branch)->order_number,
        };
        $this->signInPortal($manager)->withHeader('Accept-Language', $language)
            ->postJson('/api/store-manager/expenses', [
                'request_key' => (string) Str::uuid(), 'description' => 'Courier',
                'category' => $case === 'supplies' ? 'supplies' : 'transport',
                'amount' => '12.50', 'order_number' => $number,
            ])->assertUnprocessable()->assertJsonPath('errors.order_number.0', $language === 'ar'
                ? 'لربط أجرة المندوب، اختر النقل وأدخل رقم طلب مرفوض عند الاستلام أُرسل طرده إلى هذا المتجر.'
                : 'To link a courier fee, choose Transport and enter a refused order sent back to this store.');
        $this->getJson('/api/store-manager/expenses-vendors')->assertOk()
            ->assertJsonPath('data.expenses', [])->assertJsonPath('data.treasury_movements', []);
    }

    public function test_a_branch_can_record_one_courier_payment_for_a_refused_order_sent_there(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $online = $this->createRefusingOnlineManager();
        $product = $this->onlineStockProduct($branch, 'Tray');
        $order = $this->refusedOnlineOrder($online, $product, destination: $branch);
        $payload = [
            'request_key' => (string) Str::uuid(), 'description' => 'Courier',
            'category' => 'transport', 'amount' => '12.50', 'order_number' => $order->order_number,
        ];

        $this->signInPortal($manager)->postJson('/api/store-manager/expenses', $payload)
            ->assertCreated()->assertJsonPath('data.expense.order_number', $order->order_number);
        $this->postJson('/api/store-manager/expenses', $payload)->assertOk()
            ->assertJsonPath('data.expense.order_number', $order->order_number);
        $this->postJson('/api/store-manager/expenses', array_replace($payload, ['order_number' => null]))
            ->assertConflict();
        $this->getJson('/api/store-manager/expenses-vendors')->assertOk()
            ->assertJsonCount(1, 'data.expenses')
            ->assertJsonPath('data.expenses.0.order_number', $order->order_number)
            ->assertJsonPath('data.totals.expenses_paid', 12.5)
            ->assertJsonCount(1, 'data.treasury_movements')
            ->assertJsonPath('data.treasury_movements.0.signed_amount', -12.5);
    }

    public function test_the_online_store_can_use_the_displayed_number_of_a_legacy_refused_order(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $online = $this->createRefusingOnlineManager();
        $order = $this->refusedOnlineOrder($online, $this->onlineStockProduct($branch, 'Tray'));
        $order->update(['order_number' => null]);
        $number = ApiPresenter::orderNumber($order);
        $payload = [
            'request_key' => (string) Str::uuid(), 'description' => 'Courier',
            'category' => 'transport', 'amount' => '12.50',
        ];
        $this->signInPortal($online)->postJson('/api/online-manager/expenses', $payload + [
            'order_number' => preg_replace('/^ORD-\d{8}/', 'ORD-19990101', $number),
        ])->assertUnprocessable()->assertJsonValidationErrors('order_number');
        $this->postJson('/api/online-manager/expenses', $payload + ['order_number' => $number])
            ->assertCreated()->assertJsonPath('data.expense.order_number', $number);
        $this->assertNull($order->fresh()->order_number);
    }

    public function test_a_correction_preserves_the_original_parcel_and_transport_category(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $online = $this->createRefusingOnlineManager();
        $order = $this->refusedOnlineOrder($online, $this->onlineStockProduct($branch, 'Tray'), destination: $branch);
        $id = $this->signInPortal($manager)->postJson('/api/store-manager/expenses', [
            'request_key' => (string) Str::uuid(), 'description' => 'Courier',
            'category' => 'transport', 'amount' => '12.50', 'order_number' => $order->order_number,
        ])->assertCreated()->json('data.expense.id');

        $this->signInPortal($this->createAdmin());
        $url = "/api/admin/expenses-vendors/expenses/$id/correction";
        $correction = ['description' => 'Courier payment', 'category' => 'transport', 'amount' => '10.05', 'reason' => 'Receipt'];
        $this->patchJson($url, $correction + ['order_number' => 'OTHER'])
            ->assertUnprocessable()->assertJsonValidationErrors('order_number');
        $this->patchJson($url, ['category' => 'misc'] + $correction)
            ->assertUnprocessable()->assertJsonValidationErrors('category');
        $this->patchJson($url, $correction)->assertOk()
            ->assertJsonPath('data.expense.order_number', $order->order_number)
            ->assertJsonCount(1, 'data.expense.corrections');
        $this->getJson('/api/admin/expenses-vendors')->assertOk()
            ->assertJsonPath('data.expenses.0.order_number', $order->order_number)
            ->assertJsonPath('data.totals.expenses_paid', 10.05)
            ->assertJsonCount(1, 'data.treasury_movements')
            ->assertJsonPath('data.treasury_movements.0.signed_amount', -10.05);
    }
}
