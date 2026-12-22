<?php

namespace Tests\Concerns;

use App\Models\Address;
use App\Models\Cart;
use App\Models\Coupon;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\User;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;

/**
 * An online order confirmed through the real checkout. The using class also uses
 * CreatesPortalFixtures and fakes the public disk.
 */
trait PlacesOnlineOrders
{
    /**
     * Two «صندوق صدف» ("Pearl box") at $92.75 with a WebP photo, and one «مرآة» at $1,000.00 with
     * no photo and no English name.
     */
    protected function placeOrder(string $country = 'SY', string $language = 'ar', bool $coupon = false, string $email = 'customer@example.com'): Cart
    {
        [$user, $cart] = $this->fillCart($country, $coupon, $email);
        $this->confirmOrder($user, $cart, $language)->assertCreated();

        return $cart->fresh();
    }

    /**
     * The same order as it was kept before online allocations: only the older status route moves
     * it, and its branch is in its saved product facts.
     */
    protected function placeOlderOrder(string $language = 'ar'): Cart
    {
        $order = $this->placeOrder(language: $language);
        $store = Store::query()->where('name', 'Main Store')->sole();
        foreach ($order->productCarts as $line) {
            $line->allocations()->delete();
            $line->update(['product_snapshot' => [...$line->product_snapshot, 'store' => ['id' => $store->id, 'name' => $store->name]]]);
        }

        return $order->fresh();
    }

    /** @return array{User, Cart} */
    protected function fillCart(string $country = 'SY', bool $coupon = false, string $email = 'customer@example.com'): array
    {
        [$user, $customer] = $this->createCustomer($email);
        [, , $store] = $this->createStoreManagerWithStore();
        $box = $this->createProduct($store, 'صندوق صدف', oldPrice: 92.75, newPrice: 92.75);
        $mirror = $this->createProduct($store, 'مرآة', oldPrice: 1000, newPrice: 1000);
        ob_start();
        imagewebp(imagecreatetruecolor(1600, 900));
        Storage::disk('public')->put('products/box.webp', ob_get_clean());
        $box->forceFill(['name_en' => 'Pearl box', 'image' => Storage::disk('public')->url('products/box.webp')])->save();
        $mirror->forceFill(['image' => null])->save();
        if ($coupon) {
            Coupon::query()->create(['name' => 'Welcome', 'code' => 'WELCOME10', 'type' => 'percentage', 'value' => 10, 'is_active' => true]);
        }
        $cart = Cart::query()->create([
            'customer_id' => $customer->id, 'status' => 'in-progres', 'coupon_name' => $coupon ? 'WELCOME10' : null,
            'total_price_before_coupon' => 1185.50, 'total_price_after_coupon' => 1185.50,
        ]);
        ProductCart::query()->create(['cart_id' => $cart->id, 'product_id' => $box->id, 'count' => 2, 'sum_price' => 185.50]);
        ProductCart::query()->create(['cart_id' => $cart->id, 'product_id' => $mirror->id, 'count' => 1, 'sum_price' => 1000]);
        Address::query()->create([
            'customer_id' => $customer->id, 'country' => $country, 'city' => 'Damascus', 'street' => 'Bab Touma Street',
        ]);

        return [$user, $cart];
    }

    protected function confirmOrder(User $user, Cart $cart, string $language = 'ar'): TestResponse
    {
        return $this->signInPortal($user)->postJson('/api/customers/checkout', [
            'first_name' => 'Rana', 'last_name' => 'Khatib', 'phone' => '0999000111',
            'address_id' => Address::query()->where('customer_id', $cart->customer_id)->value('id'),
            'shipping_type' => 'standard', 'payment_method' => 'cash_on_delivery',
        ], ['Accept-Language' => $language]);
    }
}
