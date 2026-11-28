<?php

namespace Tests\Feature\System;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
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
        ])->assertCreated();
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

        $customerToken = $this->loginToken('customer@example.com');

        $this->withToken($customerToken)->postJson('/api/customers/product-carts', [
            'product_id' => $product->id,
            'count' => 2,
        ])->assertCreated()
            ->assertJsonFragment([
                'message' => 'Product added to cart successfully.',
            ]);

        $this->withToken($customerToken)->getJson('/api/customers/cart-summary')
            ->assertOk()
            ->assertJsonPath('data.items_count', 2)
            ->assertJsonPath('data.products_count', 1);

        $checkoutResponse = $this->withToken($customerToken)->postJson('/api/customers/checkout', [
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'country' => 'Syria',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'zip_code' => '10011',
            'phone' => '0999555555',
            'shipping_type' => 'express',
            'wrapping_type' => 'wooden_box',
            'payment_method' => 'bank_transfer',
            'note' => 'Handle with care',
            'status' => 'completed',
        ]);

        $checkoutResponse
            ->assertCreated()
            ->assertJsonFragment([
                'message' => 'Order placed successfully.',
                'status' => 'new',
                'payment_method' => 'bank_transfer',
            ])
            ->assertJsonPath('data.order.shipping.shipping_type', 'express')
            ->assertJsonPath('data.order.total_price', 325);

        $orderId = (int) $checkoutResponse->json('data.order.id');
        $orderNumber = (string) $checkoutResponse->json('data.order.order_number');
        $latestOrdersNumber = '#'.$orderId;

        $this->withToken($customerToken)->getJson('/api/customers/orders/latest?limit=1')
            ->assertOk()
            ->assertJsonPath('data.orders.0.order_number', $latestOrdersNumber);

        $this->withToken($customerToken)->postJson('/api/customers/contact-us', [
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

        $this->withToken($customerToken)->postJson('/api/customers/special-orders', [
            'category' => 'Furniture',
            'variants' => 'Walnut, dark finish',
            'budget' => 500,
            'description' => 'Custom console table',
            'store_id' => $store->id,
        ])->assertCreated()
            ->assertJsonFragment([
                'store_id' => $store->id,
                'pudget' => 500,
            ]);

        $adminToken = $this->loginToken($admin->email);
        $this->assertNotSame('', $adminToken);

        Sanctum::actingAs($admin);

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
            ->assertJsonFragment([
                'subject' => 'طلب مخصص: Furniture',
            ]);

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

        $storeManagerToken = $this->loginToken($storeManagerUser->email);
        $this->assertNotSame('', $storeManagerToken);

        Sanctum::actingAs($storeManagerUser);

        $this->getJson('/api/store-manager/orders')
            ->assertOk()
            ->assertJsonCount(0, 'data.orders')
            ->assertJsonMissing(['order_number' => $orderNumber]);

        $this->getJson('/api/store-manager/order-fulfillment-tasks')
            ->assertOk()
            ->assertJsonCount(1, 'data.tasks')
            ->assertJsonPath('data.tasks.0.order_number', $orderNumber)
            ->assertJsonPath('data.tasks.0.product_name', 'Mosaic Mirror')
            ->assertJsonPath('data.tasks.0.quantity', 2)
            ->assertJsonMissing(['email' => 'customer@example.com']);

        $this->getJson('/api/store-manager/messages')
            ->assertOk()
            ->assertJsonFragment([
                'subject' => 'Question about my order',
            ])
            ->assertJsonFragment([
                'subject' => 'طلب مخصص: Furniture',
            ]);

        $this->getJson('/api/store-manager/notifications')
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

        $this->assertDatabaseHas('carts', [
            'id' => $orderId,
            'status' => 'new',
            'payment_method' => 'bank_transfer',
        ]);

        $this->assertDatabaseHas('products', [
            'id' => $product->id,
            'amount' => 4,
        ]);

        $this->assertDatabaseHas('system_notifications', [
            'audience' => 'admin',
            'type' => 'order',
            'link' => '/admin/orders/'.$orderId,
        ]);

        $this->assertDatabaseHas('system_notifications', [
            'audience' => 'store-manager',
            'store_id' => $store->id,
            'type' => 'message',
            'link' => '/store/messages',
        ]);
    }

    private function loginToken(string $email): string
    {
        $response = $this->postJson('/api/login', [
            'email' => $email,
            'password' => 'password123',
        ]);

        $response->assertOk();

        return (string) $response->json('data.token');
    }
}
