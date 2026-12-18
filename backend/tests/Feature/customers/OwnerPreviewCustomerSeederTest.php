<?php

namespace Tests\Feature\customers;

use App\Models\Cart;
use App\Models\Coupon;
use App\Models\Product;
use App\Models\User;
use App\Services\customers\CartPricingService;
use App\Services\customers\ShippingQuoteService;
use App\Support\ApiPresenter;
use Database\Seeders\OwnerPreviewCustomerSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * The owner's preview data (#253): customer1 has an order in every stage, several saved
 * products and several addresses, and every row points at a product and an image file that
 * exist after seeding.
 */
class OwnerPreviewCustomerSeederTest extends TestCase
{
    use RefreshDatabase;

    private const STAGES = ['new', 'processing', 'shipped', 'completed', 'cancelled', 'returned'];

    private function seedPreview(): User
    {
        Storage::fake('public');
        $this->seed();
        $this->seed(OwnerPreviewCustomerSeeder::class);

        return User::query()->where('email', OwnerPreviewCustomerSeeder::CUSTOMER_EMAIL)->firstOrFail();
    }

    private function assertImageExists(?string $image, string $label): void
    {
        $this->assertNotEmpty($image, $label);
        Storage::disk('public')->assertExists(Str::after((string) $image, '/storage/'));
    }

    public function test_customer_has_an_order_in_every_stage_priced_and_dated_like_a_checkout(): void
    {
        $customer = $this->seedPreview()->customer;
        $orders = Cart::query()->where('customer_id', $customer->id)->with(['productCarts.product', 'shipping'])->get();

        $stages = $orders->map(fn (Cart $cart) => ApiPresenter::normalizeOrderStatus($cart->status))->unique()->sort()->values()->all();
        $this->assertSame(collect(self::STAGES)->sort()->values()->all(), $stages);

        $pricing = app(CartPricingService::class);
        $shippingQuotes = app(ShippingQuoteService::class);
        foreach ($orders as $cart) {
            $label = ApiPresenter::orderNumber($cart).' '.$cart->status;
            $this->assertNotEmpty($cart->productCarts, $label);
            foreach ($cart->productCarts as $line) {
                $this->assertNotNull($line->product, $label);
                $price = round((float) $line->product->new_price, 2);
                $this->assertEqualsWithDelta(round($price * $line->count, 2), (float) $line->sum_price, 0.001, $label);
                $this->assertImageExists($line->product->image, $label);
                if ($line->product_snapshot !== null) {
                    $this->assertSame($line->product->id, $line->product_snapshot['product_id'], $label);
                    $this->assertImageExists($line->product_snapshot['image'], $label);
                }
            }

            $this->assertEqualsWithDelta((float) $cart->productCarts->sum('sum_price'), (float) $cart->total_price_before_coupon, 0.001, $label);
            $coupon = $cart->coupon_name ? Coupon::query()->where('code', $cart->coupon_name)->firstOrFail() : null;
            $this->assertEqualsWithDelta(
                $pricing->calculateDiscountedTotalFromCoupon((float) $cart->total_price_before_coupon, $coupon),
                (float) $cart->total_price_after_coupon,
                0.001,
                $label,
            );
            $this->assertSame('cash_on_delivery', $cart->payment_method, $label);
            $this->assertSame('standard', $cart->shipping?->shipping_type, $label);
        }

        foreach (OwnerPreviewCustomerSeeder::ORDERS as $order) {
            $final = array_key_last($order['stages']);
            $cart = $orders->first(fn (Cart $cart) => $cart->status === $final && $cart->productCarts->pluck('product.name')->sort()->values()->all() === collect(array_keys($order['lines']))->sort()->values()->all());
            $this->assertNotNull($cart, "seeded {$final} order");
            if ($final === 'returned') {
                $this->assertEqualsWithDelta(
                    $shippingQuotes->fee('standard', $cart->shipping->country, $cart->shipping->city),
                    (float) $cart->shipping->shipping_fee,
                    0.001,
                );
            } else {
                $this->assertNull($cart->shipping->shipping_fee, $final);
                $this->assertNull($cart->shipping->wrapping_type, $final);
            }
            if ($final === 'shipped') {
                $this->assertSame(12.5, (float) $cart->shipping->agreed_shipping_price);
            } else {
                $this->assertNull($cart->shipping->agreed_shipping_price, $final);
            }

            // The cart opened on the day it was placed, and every stage it reached has a
            // date, each later than the one before.
            $this->assertTrue($cart->created_at->isSameDay($cart->placed_at), "{$final} order: opened the day it was placed");
            $previous = $cart->placed_at;
            foreach (array_slice(array_keys($order['stages']), 1) as $stage) {
                $date = $cart->getAttribute(Cart::STAGE_DATE_COLUMNS[$stage]);
                $this->assertNotNull($date, "{$final} order: {$stage} date");
                $this->assertTrue($date->greaterThan($previous), "{$final} order: {$stage} after the stage before");
                $previous = $date;
            }
        }
    }

    public function test_customer_has_several_addresses_and_saved_products_that_exist(): void
    {
        $customer = $this->seedPreview()->customer;

        $this->assertGreaterThanOrEqual(3, $customer->addresses()->count());
        foreach (OwnerPreviewCustomerSeeder::ADDRESSES as $address) {
            $this->assertDatabaseHas('addresses', ['customer_id' => $customer->id] + $address);
        }

        $saved = $customer->wishLists()->pluck('products_id');
        $this->assertGreaterThanOrEqual(count(OwnerPreviewCustomerSeeder::WISHLIST) + 1, $saved->unique()->count());
        foreach ($saved as $productId) {
            $product = Product::query()->find($productId);
            $this->assertNotNull($product, "saved product {$productId}");
            $this->assertImageExists($product->image, $product->name);
        }
    }

    public function test_customer_order_list_shows_every_stage_with_its_last_step_dated(): void
    {
        $user = $this->seedPreview();
        $user->forceFill(['password' => Hash::make('password123')])->save();
        $this->signInPortal($user);

        $orders = collect($this->getJson('/api/customers/orders')->assertOk()->json('data.orders'));
        $this->assertSame(
            collect(self::STAGES)->sort()->values()->all(),
            $orders->map(fn (array $order) => ApiPresenter::normalizeOrderStatus($order['status']))->unique()->sort()->values()->all(),
        );

        $returned = $orders->first(fn (array $order) => ApiPresenter::normalizeOrderStatus($order['status']) === 'returned');
        $detail = $this->getJson("/api/customers/orders/{$returned['id']}")->assertOk()->json('data.order');
        $this->assertNotNull(collect($detail['tracking_steps'])->firstWhere('key', 'returned')['date'] ?? null);
    }

    /** The order page keeps its summary in view while a long product list scrolls; one order shows it. */
    public function test_one_order_lists_every_catalog_product_for_the_long_order_page(): void
    {
        $user = $this->seedPreview();
        $user->forceFill(['password' => Hash::make('password123')])->save();
        $this->signInPortal($user);

        $catalog = Product::query()->whereIn('name', array_keys(OwnerPreviewCustomerSeeder::LONG_ORDER_LINES))->pluck('name');
        $this->assertGreaterThanOrEqual(8, $catalog->count());

        $long = Cart::query()->where('customer_id', $user->customer->id)->withCount('productCarts')->orderByDesc('product_carts_count')->firstOrFail();
        $this->assertSame($catalog->count(), $long->product_carts_count);

        $lines = $this->getJson("/api/customers/orders/{$long->id}")->assertOk()->json('data.order.product_carts');
        $this->assertCount($catalog->count(), $lines);
    }
}
