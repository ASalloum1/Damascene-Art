<?php

namespace Tests\Feature\System;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class WholeSystemFlowTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_customer_order_flow_propagates_to_admin_and_store_manager_apis(): void
    {
        $admin = $this->createAdmin();
        [$storeManagerUser, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, amount: 6);

        $this->bootstrapCustomerCsrf();
        $this->postJson('/api/customers/register', [
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'phone' => '0999555555',
            'email' => 'customer@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'address' => 'Bab Touma, Damascus',
        ])->assertStatus(202);
        $email = Mail::mailer()->getSymfonyTransport()->messages()->sole()->getOriginalMessage()->getHtmlBody();
        $this->assertSame(1, preg_match('~/activate#(\w+)"~', $email, $link));
        $this->postJson('/api/customers/activation', ['token' => $link[1]])->assertOk();
        unset($this->unencryptedCookies['damascene_customer_session']);

        $this->getJson('/api/customers/categories')
            ->assertOk()
            ->assertJsonFragment([
                'name' => 'Handmade Decor',
            ]);

        $this->getJson('/api/customers/products')
            ->assertOk()
            ->assertJsonFragment([
                'name' => 'Mosaic Mirror',
            ]);

        $this->postJson('/api/customers/products/details', [
            'product_id' => $product->id,
        ])->assertOk()
            ->assertJsonPath('data.product.name', 'Mosaic Mirror');

        $customer = User::query()->where('email', 'customer@example.com')->firstOrFail();
        $this->signInPortal($customer);

        $this->postJson('/api/customers/product-carts', [
            'product_id' => $product->id,
            'count' => 2,
        ])->assertCreated()
            ->assertJsonFragment([
                'message' => 'Product added to cart successfully.',
            ]);

        $this->getJson('/api/customers/cart-summary')
            ->assertOk()
            ->assertJsonPath('data.items_count', 2)
            ->assertJsonPath('data.products_count', 1);

        $checkoutResponse = $this->postJson('/api/customers/checkout', [
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'country' => 'SY',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'zip_code' => '10011',
            'phone' => '0999555555',
            'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'note' => 'Handle with care',
            'status' => 'completed',
        ]);

        $checkoutResponse
            ->assertCreated()
            ->assertJsonFragment([
                'message' => 'Order placed successfully.',
                'status' => 'new',
                'payment_method' => 'cash_on_delivery',
            ])
            ->assertJsonPath('data.order.shipping.shipping_type', 'standard')
            ->assertJsonPath('data.order.total_price', 240);

        $orderId = (int) $checkoutResponse->json('data.order.id');
        $orderNumber = (string) $checkoutResponse->json('data.order.order_number');

        // The account page's latest orders name and total the order as the checkout did.
        $this->getJson('/api/customers/orders/latest?limit=1')
            ->assertOk()
            ->assertJsonPath('data.orders.0.id', $orderId)
            ->assertJsonPath('data.orders.0.order_number', $orderNumber)
            ->assertJsonPath('data.orders.0.total_price', 240);

        $this->postJson('/api/customers/contact-us', [
            'subject' => 'Question about my order',
            'message' => 'Please confirm the delivery date.',
            'description' => 'Order needs fast delivery.',
            'type' => 'inquiry',
            'store_id' => $store->id,
        ])->assertCreated()
            ->assertJsonFragment([
                'store_id' => $store->id,
                'type' => 'inquiry',
            ]);

        $specialOrderId = $this->postJson('/api/customers/special-orders', [
            'type' => 'custom',
            'lines' => [['product_id' => null, 'quantity' => 1, 'description' => 'Custom console table, walnut, dark finish']],
            'budget' => 500,
        ])->assertCreated()
            ->assertJsonPath('data.special_order.budget', 500)
            ->json('data.special_order.id');

        $this->signInPortal($admin);

        $this->getJson('/api/admin/orders')
            ->assertOk()
            ->assertJsonFragment([
                'order_number' => $orderNumber,
            ]);

        $this->getJson('/api/admin/messages')
            ->assertOk()
            ->assertJsonFragment([
                'subject' => 'Question about my order',
            ])
            ->assertJsonMissing([
                'kind' => 'special-order',
            ]);

        // #258: custom orders live on the admin's board, not in the messages inbox.
        $this->getJson('/api/admin/special-requests')
            ->assertOk()
            ->assertJsonPath('data.requests.0.id', $specialOrderId);

        $this->getJson('/api/admin/notifications')
            ->assertOk()
            ->assertJsonFragment([
                'type' => 'order',
            ])
            ->assertJsonFragment([
                'type' => 'message',
            ])
            ->assertJsonFragment([
                'type' => 'alert',
            ]);

        $this->signInPortal($storeManagerUser);

        $this->getJson('/api/store-manager/orders')
            ->assertOk()
            ->assertJsonCount(0, 'data.orders')
            ->assertJsonMissing(['order_number' => $orderNumber]);

        $taskId = $this->getJson('/api/store-manager/order-fulfillment-tasks')
            ->assertOk()
            ->assertJsonCount(1, 'data.tasks')
            ->assertJsonPath('data.tasks.0.order_number', $orderNumber)
            ->assertJsonPath('data.tasks.0.product_name', 'Mosaic Mirror')
            ->assertJsonPath('data.tasks.0.quantity', 2)
            ->assertJsonMissing(['email' => 'customer@example.com'])
            ->json('data.tasks.0.id');

        // 16.15: the branch hears of the order once, through the task assigned to it.
        $this->assertSame(
            ['/store/fulfillment-tasks?allocation='.$taskId],
            collect($this->getJson('/api/store-manager/notifications')->assertOk()->json('data.notifications'))
                ->where('type', 'order')
                ->pluck('link')
                ->values()
                ->all(),
        );

        $this->getJson('/api/store-manager/messages')
            ->assertForbidden();

        $this->getJson('/api/store-manager/notifications')
            ->assertOk()
            ->assertJsonFragment([
                'type' => 'order',
            ])
            ->assertJsonMissing([
                'type' => 'message',
            ])
            ->assertJsonFragment([
                'type' => 'alert',
            ]);

        $this->assertDatabaseHas('carts', [
            'id' => $orderId,
            'status' => 'new',
            'payment_method' => 'cash_on_delivery',
        ]);

        // The branch row holds the stock (ADR 0043); the order takes 2 of its 6.
        $this->assertDatabaseHas('store_stock_balances', [
            'product_id' => $product->id,
            'store_id' => $store->id,
            'quantity' => 4,
        ]);

        $this->assertDatabaseHas('system_notifications', [
            'audience' => 'admin',
            'type' => 'order',
            'link' => '/admin/orders?tab=all-orders&order='.$orderId,
        ]);

        $this->assertDatabaseMissing('system_notifications', [
            'audience' => 'store-manager',
            'store_id' => $store->id,
            'type' => 'message',
            'link' => '/store/messages',
        ]);
    }
}
