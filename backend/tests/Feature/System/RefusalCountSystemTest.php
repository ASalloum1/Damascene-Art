<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\OrderItemAllocation;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #303: the admin and the online manager see how many of the customer's orders were refused at
 * delivery without a defect («مرات الرفض بلا عيب»). A refusal with a defect does not count.
 */
class RefusalCountSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private User $onlineManager;

    private User $admin;

    private Store $onlineStore;

    private Store $branch;

    protected function setUp(): void
    {
        parent::setUp();
        $this->onlineManager = $this->createOnlineManager();
        $this->admin = $this->createAdmin();
        $this->onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        [, , $this->branch] = $this->createStoreManagerWithStore('branch@example.com', 'Bab Touma');
    }

    public function test_the_online_and_admin_order_payloads_count_only_the_customers_refusals_without_defect(): void
    {
        [, $repeat] = $this->createCustomer('repeat@example.com');
        [, $other] = $this->createCustomer('other@example.com');
        [, $clean] = $this->createCustomer('clean@example.com');
        $first = $this->refusedOrder($repeat, 'no_defect');
        $this->refusedOrder($repeat, 'no_defect');
        $this->refusedOrder($repeat, 'defect');
        $this->refusedOrder($other, 'no_defect');
        $cleanOrder = $this->shippedOrder($clean);

        $online = collect($this->signInPortal($this->onlineManager)->getJson('/api/online-manager/orders')->assertOk()->json('data.orders'))
            ->mapWithKeys(fn (array $order): array => [$order['id'] => $order['customer_no_defect_refusals']]);
        $this->assertSame(2, $online[$first->id]);
        $this->assertSame(0, $online[$cleanOrder->id]);
        $this->assertSame([2, 2, 2, 1, 0], $online->sortKeys()->values()->all());

        $this->signInPortal($this->onlineManager)->getJson('/api/online-manager/orders/'.$first->id)
            ->assertOk()->assertJsonPath('data.order.customer_no_defect_refusals', 2);

        $admin = collect($this->signInPortal($this->admin)->getJson('/api/admin/orders')->assertOk()->json('data.orders'))
            ->mapWithKeys(fn (array $order): array => [$order['id'] => $order['customer_no_defect_refusals']]);
        $this->assertSame([2, 2, 2, 1, 0], $admin->sortKeys()->values()->all());
        $this->signInPortal($this->admin)->getJson('/api/admin/orders/'.$cleanOrder->id)
            ->assertOk()->assertJsonPath('data.order.customer_no_defect_refusals', 0);
    }

    public function test_international_delivery_cannot_be_refused_or_raise_the_counter(): void
    {
        [, $customer] = $this->createCustomer('abroad@example.com');
        $this->refusedOrder($customer, 'no_defect');
        $order = $this->shippedOrder($customer);
        $path = '/api/online-manager/orders/'.$order->id;

        $this->signInPortal($this->onlineManager);
        foreach (['DE', 'Lebanon', '🇱🇧', '🇹🇷', '...'] as $country) {
            $order->shipping()->update(['country' => $country, 'city' => 'Beirut']);
            $this->postJson($path.'/refuse', [
                'reason' => 'no_defect',
                'destination_store_id' => $this->branch->id,
            ])->assertUnprocessable()->assertJsonValidationErrors('international_order');
        }
        $this->assertDatabaseMissing('order_refusals', ['cart_id' => $order->id]);
        $this->getJson($path)->assertOk()
            ->assertJsonPath('data.order.is_domestic', false)
            ->assertJsonPath('data.order.can_refuse', false)
            ->assertJsonPath('data.order.can_deliver', true)
            ->assertJsonPath('data.order.customer_no_defect_refusals', 1);
        $this->signInPortal($this->admin)->getJson('/api/admin/orders/'.$order->id)->assertOk()
            ->assertJsonPath('data.order.is_domestic', false)
            ->assertJsonPath('data.order.can_deliver', true);
        $this->signInPortal($this->onlineManager)->postJson($path.'/deliver')->assertOk()->assertJsonPath('data.order.status', 'completed');
    }

    public function test_domestic_country_spellings_and_missing_values_keep_both_delivery_actions(): void
    {
        [, $customer] = $this->createCustomer('domestic@example.com');
        $order = $this->shippedOrder($customer);
        $this->signInPortal($this->onlineManager);
        foreach (['SY', null, ' ', 'سوريا', 'سورية', 'سـوريا', 'ســورية', 'الجمهورية العربية السورية', ' Syria ', 'sY', 'SYR', 'syrian  Arab Republic', 'سوريه', 'الجمهوريه العربيه السوريه', 'سُورِيا', 'سوريا - دمشق', 'Syria, Damascus'] as $country) {
            $order->shipping()->update(['country' => $country]);
            $this->getJson('/api/online-manager/orders/'.$order->id)->assertOk()
                ->assertJsonPath('data.order.is_domestic', true)
                ->assertJsonPath('data.order.can_refuse', true)
                ->assertJsonPath('data.order.can_deliver', true);
        }
    }

    public function test_the_refuse_response_already_counts_the_refusal_it_records(): void
    {
        [, $customer] = $this->createCustomer('repeat@example.com');
        $this->refusedOrder($customer, 'no_defect');
        $order = $this->shippedOrder($customer);

        $this->signInPortal($this->onlineManager)->postJson('/api/online-manager/orders/'.$order->id.'/refuse', [
            'reason' => 'no_defect',
            'destination_store_id' => $this->branch->id,
        ])->assertOk()->assertJsonPath('data.order.customer_no_defect_refusals', 2);
    }

    public function test_the_admin_user_list_and_profile_show_the_count_for_customers_only(): void
    {
        [$repeatUser, $repeat] = $this->createCustomer('repeat@example.com');
        [$cleanUser] = $this->createCustomer('clean@example.com');
        $this->refusedOrder($repeat, 'no_defect');
        $this->refusedOrder($repeat, 'defect');

        $users = collect($this->signInPortal($this->admin)->getJson('/api/admin/users')->assertOk()->json('data.users'))
            ->keyBy('email');
        $this->assertSame(1, $users['repeat@example.com']['no_defect_refusals']);
        $this->assertSame(0, $users['clean@example.com']['no_defect_refusals']);
        $this->assertNull($users['admin@example.com']['no_defect_refusals']);
        $this->assertNull($users['online@example.com']['no_defect_refusals']);

        $this->signInPortal($this->admin)->getJson('/api/admin/users/'.$repeatUser->id)
            ->assertOk()->assertJsonPath('data.user.no_defect_refusals', 1);
        $this->signInPortal($this->admin)->getJson('/api/admin/users/'.$cleanUser->id)
            ->assertOk()->assertJsonPath('data.user.no_defect_refusals', 0);

        // A repeat refuser is disabled with the existing «تعطيل» action (#194); the count stays.
        $this->signInPortal($this->admin)->postJson('/api/admin/users/'.$repeatUser->id.'/status', ['status' => 'disabled'])
            ->assertOk()
            ->assertJsonPath('data.user.status', 'disabled')
            ->assertJsonPath('data.user.no_defect_refusals', 1);
    }

    public function test_the_online_return_request_cards_carry_the_customers_count(): void
    {
        [$customerUser, $customer] = $this->createCustomer('repeat@example.com');
        $this->refusedOrder($customer, 'no_defect');
        $delivered = $this->shippedOrder($customer);
        $this->signInPortal($this->onlineManager)->postJson('/api/online-manager/orders/'.$delivered->id.'/deliver')->assertOk();
        $line = $delivered->productCarts()->sole();
        $this->signInPortal($customerUser)->postJson('/api/customers/orders/'.$delivered->id.'/return-requests', [
            'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'reason' => 'customer_preference']],
        ])->assertCreated();

        $this->signInPortal($this->onlineManager)->getJson('/api/online-manager/return-requests')
            ->assertOk()
            ->assertJsonPath('data.requests.0.customer.email', 'repeat@example.com')
            ->assertJsonPath('data.requests.0.customer.no_defect_refusals', 1);
    }

    public function test_the_lists_count_with_one_query_whatever_the_number_of_customers(): void
    {
        [, $first] = $this->createCustomer('first@example.com');
        $this->refusedOrder($first, 'no_defect');
        $few = $this->listQueryCounts();

        foreach (['second@example.com', 'third@example.com', 'fourth@example.com'] as $email) {
            [, $customer] = $this->createCustomer($email);
            $this->refusedOrder($customer, 'no_defect');
        }

        $this->assertSame($few, $this->listQueryCounts());
    }

    /** @return array<string, int> queries per list endpoint */
    private function listQueryCounts(): array
    {
        $counts = [];
        foreach ([
            'online orders' => [$this->onlineManager, '/api/online-manager/orders'],
            'admin orders' => [$this->admin, '/api/admin/orders'],
            'admin users' => [$this->admin, '/api/admin/users'],
        ] as $name => [$actor, $url]) {
            $client = $this->signInPortal($actor);
            DB::flushQueryLog();
            DB::enableQueryLog();
            $client->getJson($url)->assertOk();
            DB::disableQueryLog();
            $counts[$name] = collect(DB::getQueryLog())->filter(fn (array $query): bool => str_contains($query['query'], 'order_refusals'))->count();
        }

        return $counts;
    }

    private function refusedOrder(Customer $customer, string $reason): Cart
    {
        $order = $this->shippedOrder($customer);
        $this->signInPortal($this->onlineManager)->postJson('/api/online-manager/orders/'.$order->id.'/refuse', [
            'reason' => $reason,
            'destination_store_id' => $this->onlineStore->id,
        ])->assertOk();

        return $order->fresh();
    }

    private function shippedOrder(Customer $customer): Cart
    {
        $order = $this->createOrder($customer);
        $this->signInPortal($this->onlineManager)
            ->postJson('/api/online-manager/orders/'.$order->id.'/ship', ['agreed_shipping_price' => 12.50])
            ->assertOk()
            ->assertJsonPath('data.order.status', 'shipped');

        return $order->fresh();
    }

    /** One line of 2 units sourced from the online store's own stock, ready to ship. */
    private function createOrder(Customer $customer): Cart
    {
        $product = $this->createLegacyProduct($this->branch, 'Refusal Vase', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $this->onlineStore->id, 'quantity' => 5]);
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'new',
            'order_number' => 'DA-303-'.(Cart::query()->count() + 1),
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'total_price_before_coupon' => 200,
            'total_price_after_coupon' => 200,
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
        $line = ProductCart::query()->create([
            'cart_id' => $order->id,
            'product_id' => $product->id,
            'count' => 2,
            'sum_price' => 200,
            'product_snapshot' => ['name' => $product->name, 'store' => ['id' => $this->onlineStore->id, 'name' => $this->onlineStore->name]],
        ]);
        OrderItemAllocation::query()->create([
            'product_cart_id' => $line->id,
            'store_id' => $this->onlineStore->id,
            'quantity' => 2,
            'stock_type' => 'location',
            'fulfillment_status' => 'received',
        ]);

        return $order;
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
