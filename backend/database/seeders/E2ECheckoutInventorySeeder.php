<?php

namespace Database\Seeders;

use App\Models\Address;
use App\Models\Cart;
use App\Models\Category;
use App\Models\Customer;
use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Provides an isolated over-requested cart for the customer checkout E2E flow.
 * This seeder is invoked only by the customer E2E stack.
 */
class E2ECheckoutInventorySeeder extends Seeder
{
    public function run(): void
    {
        // The shipping fee was accepted at checkout before the price was agreed at dispatch.
        Shipping::query()
            ->whereHas('cart', fn ($cart) => $cart->where('status', 'completed')
                ->whereHas('customer.user', fn ($user) => $user->where('email', 'customer1@example.com')))
            ->update(['shipping_fee' => 12.50, 'agreed_shipping_price' => 8.25, 'wrapping_type' => 'gift']);

        $store = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        // A catalog-wide category; the balance rows below place the product (ADR 0043).
        $category = Category::query()->firstOrCreate(['name' => 'منتجات اختبار الدفع'], ['name_en' => 'Checkout E2E Fixtures']);
        $product = Product::query()->updateOrCreate([
            'category_id' => $category->id,
            'name' => 'Limited Quantity Bowl',
        ], [
            'old_price' => 120,
            'new_price' => 95,
            'amount' => 0,
            'image' => '/storage/mosaic-mirror.jpg',
            'status' => 'active',
            'average_rate' => 4.5,
        ]);

        $user = User::query()->updateOrCreate([
            'email' => 'checkout-stock@example.com',
        ], [
            'first_name' => 'Stock',
            'last_name' => 'Checkout',
            'phone' => '0999555555',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
            'status' => 'active',
        ]);
        $customer = Customer::query()->firstOrCreate(['user_id' => $user->id]);
        Address::query()->updateOrCreate([
            'customer_id' => $customer->id,
        ], [
            'country' => 'Syria',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'zip_code' => '10011',
        ]);

        $cart = Cart::query()->updateOrCreate([
            'customer_id' => $customer->id,
        ], [
            'status' => 'in-progres',
            'coupon_name' => null,
            'total_price_before_coupon' => 475,
            'total_price_after_coupon' => 475,
            'last_items_changed_at' => now(),
            'pricing_revision' => 0,
        ]);
        ProductCart::query()->updateOrCreate([
            'cart_id' => $cart->id,
            'product_id' => $product->id,
        ], [
            'count' => 5,
            'sum_price' => 475,
            'product_snapshot' => null,
        ]);

        OnlineSourcePreference::query()->updateOrCreate(
            ['store_id' => $store->id],
            ['enabled' => true],
        );
        OnlineProductSourcePreference::query()->updateOrCreate(
            ['product_id' => $product->id, 'store_id' => $store->id],
            ['visible' => true],
        );
        // Checkout requests five and buys two. Leave one available so the
        // shared shop catalog still spans two pages after that purchase.
        StoreStockBalance::query()->updateOrCreate(
            ['product_id' => $product->id, 'store_id' => $store->id],
            ['quantity' => 3],
        );
    }
}
