<?php

namespace Database\Seeders;

use App\Models\Address;
use App\Models\Cart;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\WishList;
use Illuminate\Database\Seeder;

/**
 * PROTOTYPE ONLY (#250, branch prototype/250-customer-account): gives the demo customer
 * customer1@example.com more addresses, wishlist products and orders in several statuses,
 * so the account screen variants show real lists. The prototype run command and the
 * capture run call it after the usual seeders when PROTOTYPE_250_SEED=1; nothing else does.
 * Remove it with the prototype.
 */
class Prototype250Seeder extends Seeder
{
    public function run(): void
    {
        $customer = Customer::query()
            ->whereHas('user', fn ($query) => $query->where('email', 'customer1@example.com'))
            ->firstOrFail();

        foreach ([
            ['country' => 'Syria', 'street' => 'Al Hamra Street, Building 12', 'city' => 'Damascus', 'zip_code' => '10012'],
            ['country' => 'Syria', 'street' => 'Baron Street', 'city' => 'Aleppo', 'zip_code' => '21000'],
        ] as $address) {
            Address::query()->firstOrCreate(['customer_id' => $customer->id, 'street' => $address['street']], $address);
        }

        $products = Product::query()->orderBy('id')->take(8)->get();
        foreach ($products->slice(1, 4) as $product) {
            WishList::query()->firstOrCreate(['customer_id' => $customer->id, 'products_id' => $product->id]);
        }

        $orders = [
            ['status' => 'shipped', 'days_ago' => 3, 'lines' => [[5, 1], [6, 2]], 'shipping_type' => 'express'],
            ['status' => 'processing', 'days_ago' => 9, 'lines' => [[7, 1]], 'shipping_type' => 'standard'],
            ['status' => 'pending', 'days_ago' => 1, 'lines' => [[1, 1], [2, 1], [4, 1]], 'shipping_type' => 'standard'],
            ['status' => 'cancelled', 'days_ago' => 40, 'lines' => [[0, 1]], 'shipping_type' => 'economy'],
            // Delivered with no store rating, so «طلباتي» shows the approved rating action (#96, D-C).
            ['status' => 'completed', 'days_ago' => 20, 'lines' => [[3, 1]], 'shipping_type' => 'standard'],
        ];

        foreach ($orders as $index => $order) {
            $placedAt = now()->subDays($order['days_ago']);
            $lines = collect($order['lines'])
                ->map(fn ($line) => ['product' => $products[$line[0]], 'count' => $line[1]]);
            $total = $lines->sum(fn ($line) => (float) ($line['product']->new_price ?? $line['product']->old_price ?? 50) * $line['count']);

            $cart = Cart::query()->create([
                'customer_id' => $customer->id,
                'status' => $order['status'],
                'order_number' => sprintf('PROTO-250-%02d', $index + 1),
                'payment_method' => 'cash_on_delivery',
                'placed_at' => $placedAt,
                'total_price_before_coupon' => $total,
                'total_price_after_coupon' => $total,
                'processing_at' => in_array($order['status'], ['processing', 'shipped', 'completed'], true) ? $placedAt->copy()->addDay() : null,
                'completed_at' => $order['status'] === 'completed' ? $placedAt->copy()->addDays(3) : null,
                'shipped_at' => in_array($order['status'], ['shipped', 'completed'], true) ? $placedAt->copy()->addDays(2) : null,
                'cancelled_at' => $order['status'] === 'cancelled' ? $placedAt->copy()->addDay() : null,
            ]);

            $cart->forceFill(['created_at' => $placedAt])->save();

            foreach ($lines as $line) {
                $product = $line['product'];
                ProductCart::query()->create([
                    'cart_id' => $cart->id,
                    'product_id' => $product->id,
                    'count' => $line['count'],
                    'sum_price' => (float) ($product->new_price ?? $product->old_price ?? 50) * $line['count'],
                    'product_snapshot' => [
                        'product_id' => $product->id,
                        'code' => $product->code,
                        'name' => $product->name,
                        'image' => $product->image,
                        'price' => number_format((float) ($product->new_price ?? $product->old_price ?? 50), 2, '.', ''),
                        'category' => $product->category?->name,
                    ],
                ]);
            }

            Shipping::query()->create([
                'cart_id' => $cart->id,
                'country' => 'Syria',
                'street' => 'Al Hamra Street, Building 12',
                'city' => 'Damascus',
                'zip_code' => '10012',
                'shipping_type' => $order['shipping_type'],
            ]);
        }
    }
}
