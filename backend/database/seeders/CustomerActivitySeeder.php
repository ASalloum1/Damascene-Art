<?php

namespace Database\Seeders;

use App\Models\Address;
use App\Models\Cart;
use App\Models\ContactUs;
use App\Models\Coupon;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Models\Shipping;
use App\Models\SpecialOrder;
use App\Models\User;
use App\Models\WishList;
use App\Services\customers\CartPricingService;
use Illuminate\Database\Seeder;

class CustomerActivitySeeder extends Seeder
{
    /**
     * Each order reads like a checkout of today's catalog: a line costs its count times the
     * product's catalog price, and the coupon (CouponSeeder runs first) takes off what the
     * checkout rule takes off.
     */
    public function run(CartPricingService $pricing): void
    {
        $activities = [
            'customer1@example.com' => [
                'address' => ['country' => 'Syria', 'street' => 'Bab Touma Street', 'city' => 'Damascus', 'zip_code' => '10011'],
                'cart' => [
                    'status' => 'completed',
                    'feedback' => 'Smooth checkout and fast delivery.',
                    'rate' => 5,
                    'note' => 'Please call before delivery.',
                    'secondary_phone' => '0999111111',
                    'coupon_name' => 'WELCOME10',
                ],
                'product_name' => 'Mosaic Mirror',
                'product_cart' => ['count' => 3],
                'shipping' => ['country' => 'Syria', 'street' => 'Bab Touma Street', 'city' => 'Damascus', 'zip_code' => '10011', 'shipping_type' => 'standard'],
                'wishlist_product_name' => 'Copper Tray',
                // Rama received her order, so her store rating and her review of what she bought are published.
                'rate_feedback' => ['feedback' => 'Excellent quality and packaging.', 'rate' => 5, 'status' => 'published'],
                'product_review' => [
                    'feedback' => 'المرآة أجمل من الصور، والتغليف محكم ووصلت سليمة.',
                    'rate' => 5,
                    'status' => 'published',
                    'public_reply' => 'سعدنا بأن المرآة وصلتك سليمة، شكراً لثقتك بنا.',
                ],
                'special_order' => ['category' => 'Handmade Decor', 'variants' => 'Blue, Gold', 'pudget' => 250, 'description' => 'Custom handcrafted mirror frame', 'photo' => 'special-order-1.jpg'],
                'contact_us' => ['subject' => 'Delivery Question', 'message' => 'When will my next order arrive?', 'description' => 'Need delivery estimate for a repeat order.'],
            ],
            'customer2@example.com' => [
                'address' => ['country' => 'Syria', 'street' => 'Corniche Street', 'city' => 'Latakia', 'zip_code' => '20021'],
                'cart' => [
                    'status' => 'pending',
                    'feedback' => 'Waiting for confirmation.',
                    'rate' => 4,
                    'note' => 'Gift wrap requested.',
                    'secondary_phone' => '0999222222',
                    'coupon_name' => 'SPRING15',
                ],
                'product_name' => 'Damascus Lantern',
                'product_cart' => ['count' => 2],
                'shipping' => ['country' => 'Syria', 'street' => 'Corniche Street', 'city' => 'Latakia', 'zip_code' => '20021', 'shipping_type' => 'standard'],
                'wishlist_product_name' => 'Gift Basket',
                'rate_feedback' => ['feedback' => 'Nice products, looking for more offers.', 'rate' => 4],
                'special_order' => ['category' => 'Traditional Gifts', 'variants' => 'Silver', 'pudget' => 180, 'description' => 'Custom engraved tray', 'photo' => 'special-order-2.jpg'],
                'contact_us' => ['subject' => 'Custom Order', 'message' => 'Can I customize the engraving text?', 'description' => 'Asking about tray customization.'],
            ],
            'customer3@example.com' => [
                'address' => ['country' => 'Syria', 'street' => 'Port Avenue', 'city' => 'Tartus', 'zip_code' => '30031'],
                'cart' => [
                    'status' => 'processing',
                    'feedback' => 'Order in progress.',
                    'rate' => 4,
                    'note' => 'Deliver after 6 PM.',
                    'secondary_phone' => '0999333333',
                    'coupon_name' => 'COAST5',
                ],
                'product_name' => 'Ceramic Vase',
                'product_cart' => ['count' => 1],
                'shipping' => ['country' => 'Syria', 'street' => 'Port Avenue', 'city' => 'Tartus', 'zip_code' => '30031', 'shipping_type' => 'standard'],
                'wishlist_product_name' => 'Ramadan Candle Set',
                'rate_feedback' => ['feedback' => 'Very nice customer support.', 'rate' => 4],
                'special_order' => ['category' => 'Seasonal Collection', 'variants' => 'Family bundle', 'pudget' => 140, 'description' => 'Holiday gift basket with custom note', 'photo' => 'special-order-3.jpg'],
                'contact_us' => ['subject' => 'Bulk Purchase', 'message' => 'I want a discount for bulk baskets.', 'description' => 'Inquiry about larger order pricing.'],
            ],
        ];

        foreach ($activities as $email => $activity) {
            $customer = Customer::query()
                ->whereHas('user', fn ($query) => $query->where('email', $email))
                ->firstOrFail();

            $product = Product::query()
                ->where('name', $activity['product_name'])
                ->firstOrFail();

            $wishListProduct = Product::query()
                ->where('name', $activity['wishlist_product_name'])
                ->firstOrFail();

            Address::updateOrCreate(
                ['customer_id' => $customer->id],
                $activity['address']
            );

            // The checkout's line rule: the catalog price, to the cent, times the count.
            $quantity = max(1, (int) $activity['product_cart']['count']);
            $unitPrice = round((float) ($product->new_price ?? $product->old_price ?? 0), 2);
            $lineTotal = round($unitPrice * $quantity, 2);
            $coupon = Coupon::query()->where('code', $activity['cart']['coupon_name'])->firstOrFail();

            // #193 policy: online orders are paid in cash on delivery and ship by standard delivery.
            $cartValues = $activity['cart'] + [
                'placed_at' => now(),
                'payment_method' => 'cash_on_delivery',
                'total_price_before_coupon' => $lineTotal,
                'total_price_after_coupon' => $pricing->calculateDiscountedTotalFromCoupon($lineTotal, $coupon),
            ];
            $productCartValues = $activity['product_cart'] + ['sum_price' => $lineTotal, 'product_id' => $product->id];
            if ($activity['cart']['status'] === 'completed') {
                // A received order has a date for each stage, so its last step shows when it was delivered.
                $cartValues['processing_at'] = now();
                $cartValues['shipped_at'] = now();
                $cartValues['completed_at'] = now();
            }
            // A placed order saves its line, with the branch that holds the product:
            // staff read a line's store from this snapshot only (ADR 0043).
            $branch = $product->stockBalances()->whereHas('store', fn ($query) => $query->where('kind', 'physical'))->orderBy('store_id')->first()?->store;
            $productCartValues['product_snapshot'] = [
                'product_id' => $product->id,
                'code' => $product->code,
                'name' => $product->name,
                'image' => $product->image,
                'price' => number_format($unitPrice, 2, '.', ''),
                'category' => $product->category?->name,
                'store' => $branch ? ['id' => $branch->id, 'name' => $branch->name] : null,
                'store_id' => $branch?->id,
            ];

            $cart = Cart::updateOrCreate(['customer_id' => $customer->id], $cartValues);

            ProductCart::updateOrCreate(['cart_id' => $cart->id], $productCartValues);

            Shipping::updateOrCreate(
                ['cart_id' => $cart->id],
                $activity['shipping']
            );

            WishList::updateOrCreate(
                ['customer_id' => $customer->id],
                ['products_id' => $wishListProduct->id]
            );

            $orderReceived = $activity['cart']['status'] === 'completed';
            RateFeedback::updateOrCreate(
                ['customer_id' => $customer->id],
                $activity['rate_feedback'] + ['cart_id' => $orderReceived ? $cart->id : null, 'submitted_at' => now()]
            );

            if (isset($activity['product_review'])) {
                $hasReply = isset($activity['product_review']['public_reply']);
                RateFeedbackProduct::updateOrCreate(
                    ['customer_id' => $customer->id, 'product_id' => $product->id],
                    $activity['product_review'] + [
                        'submitted_at' => now(),
                        'public_reply_at' => $hasReply ? now() : null,
                        'public_reply_by' => $hasReply ? User::query()->where('type', 'admin')->value('id') : null,
                    ]
                );
            }

            SpecialOrder::updateOrCreate(
                ['customer_id' => $customer->id],
                $activity['special_order']
            );

            ContactUs::updateOrCreate(
                ['customer_id' => $customer->id],
                $activity['contact_us']
            );
        }
    }
}
