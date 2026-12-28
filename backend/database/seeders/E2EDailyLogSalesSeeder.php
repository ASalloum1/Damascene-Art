<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\InStoreSale;
use App\Models\Product;
use App\Models\Store;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/** Historical sales on either side of Damascus midnight, for the two staff E2E stacks. */
class E2EDailyLogSalesSeeder extends Seeder
{
    public function run(): void
    {
        $branch = Store::where('name', 'Damascene Art Downtown')->firstOrFail();
        // The receipt of a sale prints both; Coast keeps neither.
        $branch->update(['phone' => '0112220404', 'address_en' => 'Straight Street, Old Damascus']);
        $coast = Store::where('name', 'Damascene Art Coast')->firstOrFail();
        $mirror = Product::where('name', 'Mosaic Mirror')->firstOrFail();
        $box = Product::where('name', 'Wooden Box')->firstOrFail();
        $invoice = InStoreSale::create([
            'store_id' => $branch->id, 'confirmed_by_user_id' => $branch->manager->user_id,
            'confirmation_key' => (string) Str::uuid(), 'request_fingerprint' => str_repeat('a', 64),
            'subtotal' => '50.00', 'total' => '50.00', 'confirmed_at' => '2024-06-10 21:00:00',
        ]);
        foreach ([[$mirror, 1, 30], [$box, 2, 10]] as [$product, $quantity, $price]) {
            $invoice->items()->create([
                'product_id' => $product->id, 'product_name' => $product->name, 'quantity' => $quantity,
                'catalog_unit_price' => $price, 'unit_price' => $price, 'line_total' => $price * $quantity,
            ]);
        }

        $customer = Customer::firstOrFail();
        foreach (['DA-349-EARLY' => '20:59:59', 'DA-349-SPLIT' => '21:01:00'] as $number => $time) {
            $placed = '2024-06-10 '.$time;
            $order = Cart::make([
                'customer_id' => $customer->id, 'status' => 'completed', 'order_number' => $number,
                'placed_at' => $placed, 'completed_at' => '2024-06-12 10:00:00', 'payment_method' => 'cash_on_delivery',
                'total_price_before_coupon' => '100.00', 'total_price_after_coupon' => '80.00',
            ]);
            $order->created_at = $placed;
            $order->save();
            $line = $order->productCarts()->create([
                'product_id' => $box->id, 'count' => 2, 'sum_price' => 100, 'product_snapshot' => ['name' => $box->name],
            ]);
            foreach ([$branch, $coast] as $location) {
                $allocation = $line->allocations()->make(['store_id' => $location->id, 'quantity' => 1, 'fulfillment_status' => 'received']);
                $allocation->created_at = $placed;
                $allocation->save();
            }
        }
    }
}
