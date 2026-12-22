<?php

namespace Tests\Feature\customers;

use App\Models\Cart;
use App\Models\Coupon;
use App\Models\User;
use App\Services\customers\CartPricingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * The demo orders CustomerActivitySeeder writes read like a real checkout of today's
 * catalog (#253): each line is its count times the product's catalog price, the coupon
 * takes off what checkout's rule takes off, orders are cash on delivery with standard
 * shipping (#193), and a received order carries its delivery date.
 */
class SeededCustomerOrdersTest extends TestCase
{
    use RefreshDatabase;

    public function test_seeded_orders_match_checkout_records(): void
    {
        Storage::fake('public');
        $this->seed();

        $carts = Cart::query()->with(['productCarts.product', 'shipping'])->whereNotNull('coupon_name')->get();
        $this->assertCount(3, $carts);
        $pricing = app(CartPricingService::class);

        foreach ($carts as $cart) {
            $label = (string) $cart->coupon_name;
            foreach ($cart->productCarts as $line) {
                $catalogPrice = (float) $line->product->new_price;
                $this->assertEqualsWithDelta(round($catalogPrice * $line->count, 2), (float) $line->sum_price, 0.001, $label);
                if ($line->product_snapshot !== null) {
                    $this->assertEqualsWithDelta($catalogPrice, (float) $line->product_snapshot['price'], 0.001, $label);
                }
            }
            $coupon = Coupon::query()->where('code', $cart->coupon_name)->firstOrFail();
            $this->assertEqualsWithDelta(
                $pricing->calculateDiscountedTotalFromCoupon((float) $cart->total_price_before_coupon, $coupon),
                (float) $cart->total_price_after_coupon,
                0.001,
                $label,
            );
            $this->assertEqualsWithDelta((float) $cart->total_price_before_coupon, (float) $cart->productCarts->sum('sum_price'), 0.001, $label);
            $this->assertSame('cash_on_delivery', $cart->payment_method, $label);
            $this->assertSame('standard', $cart->shipping?->shipping_type, $label);
            if ($cart->status === 'completed') {
                $this->assertNotNull($cart->completed_at, $label);
            }
        }
    }

    public function test_seeded_delivered_order_page_adds_up_and_dates_its_last_step(): void
    {
        Storage::fake('public');
        $this->seed();

        $user = User::query()->where('email', 'customer1@example.com')->firstOrFail();
        $user->forceFill(['password' => Hash::make('password123')])->save();
        $cart = Cart::query()->where('customer_id', $user->customer->id)->where('status', 'completed')->firstOrFail();

        $this->signInPortal($user);
        $order = $this->getJson("/api/customers/orders/{$cart->id}")->assertOk()->json('data.order');

        $lines = array_sum(array_map(fn (array $line): float => (float) $line['sum_price'], $order['product_carts']));
        $this->assertEqualsWithDelta((float) $order['subtotal'], $lines, 0.001);
        $this->assertEqualsWithDelta((float) $order['subtotal'] - (float) $order['discount'], (float) $order['total_price_after_coupon'], 0.001);
        $this->assertSame('cash_on_delivery', $order['payment_method']);
        $this->assertSame('standard', $order['shipping']['shipping_type']);

        $delivered = collect($order['tracking_steps'])->firstWhere('key', 'completed');
        $this->assertNotNull($delivered['date'] ?? null);
    }
}
