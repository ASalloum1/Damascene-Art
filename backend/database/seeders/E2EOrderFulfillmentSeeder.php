<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Category;
use App\Models\Customer;
use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\OnlineWarehouseAllowance;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Adds one isolated online order split across a branch and the warehouse for
 * the manager-panel E2E stacks. Never invoked by the normal DatabaseSeeder.
 */
class E2EOrderFulfillmentSeeder extends Seeder
{
    public function run(): void
    {
        $branch = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        // A catalog-wide category; the balance rows below place the product (ADR 0043).
        $category = Category::query()->firstOrCreate(['name' => 'منتجات اختبار التجهيز'], ['name_en' => 'Order Fulfillment E2E']);
        $product = Product::query()->updateOrCreate([
            'category_id' => $category->id,
            'name' => 'Fulfillment Test Bowl',
        ], [
            'old_price' => 110,
            'new_price' => 95,
            'amount' => 0,
            'image' => '/storage/wooden-box.jpg',
            'status' => 'active',
            'average_rate' => 4.5,
        ]);

        foreach ([$branch, $warehouse] as $source) {
            OnlineSourcePreference::query()->updateOrCreate(
                ['store_id' => $source->id],
                ['enabled' => true],
            );
            OnlineProductSourcePreference::query()->updateOrCreate(
                ['product_id' => $product->id, 'store_id' => $source->id],
                ['visible' => true],
            );
        }

        foreach ([[$branch, 0], [$warehouse, 0], [$onlineStore, 0]] as [$source, $quantity]) {
            StoreStockBalance::query()->updateOrCreate(
                ['product_id' => $product->id, 'store_id' => $source->id],
                ['quantity' => $quantity],
            );
        }
        OnlineWarehouseAllowance::query()->updateOrCreate(
            ['product_id' => $product->id],
            ['granted_quantity' => 1, 'consumed_quantity' => 1],
        );

        $customerUser = User::query()->where('email', 'customer1@example.com')->firstOrFail();
        $customer = Customer::query()->where('user_id', $customerUser->id)->firstOrFail();
        $cart = Cart::query()->updateOrCreate(
            ['order_number' => 'DA-E2E-70-001'],
            [
                'customer_id' => $customer->id,
                'status' => 'new',
                'payment_method' => 'cash_on_delivery',
                'placed_at' => now(),
                'total_price_before_coupon' => 190,
                'total_price_after_coupon' => 190,
            ],
        );
        Shipping::query()->updateOrCreate(
            ['cart_id' => $cart->id],
            [
                'recipient_name' => 'Rama Ali',
                'recipient_phone' => '0999000004',
                'country' => 'Syria',
                'street' => 'Bab Touma Street',
                'city' => 'Damascus',
                'zip_code' => '10011',
                'shipping_type' => 'standard',
                'wrapping_type' => null,
                'shipping_fee' => null,
            ],
        );
        $line = ProductCart::query()->updateOrCreate(
            ['cart_id' => $cart->id, 'product_id' => $product->id],
            [
                'count' => 2,
                'sum_price' => 190,
                'product_snapshot' => [
                    'name' => $product->name,
                    'price' => $product->new_price,
                    'image' => $product->image,
                    'store' => ['id' => $branch->id, 'name' => $branch->name],
                ],
            ],
        );
        $warehouseStatus = env('E2E_FULFILLMENT_WAREHOUSE_STATUS', 'reserved');

        OrderItemAllocation::query()->updateOrCreate(
            ['product_cart_id' => $line->id, 'store_id' => $branch->id],
            ['quantity' => 1, 'stock_type' => 'location', 'fulfillment_status' => 'reserved'],
        );
        OrderItemAllocation::query()->updateOrCreate(
            ['product_cart_id' => $line->id, 'store_id' => $warehouse->id],
            ['quantity' => 1, 'stock_type' => 'location', 'fulfillment_status' => $warehouseStatus],
        );
    }
}
