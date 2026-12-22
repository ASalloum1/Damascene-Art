<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\OrderRefusal;
use App\Models\Product;
use App\Models\Store;
use Illuminate\Database\Seeder;

/**
 * One received refused parcel on its own business day (2024-06-05), for the daily-log photo column:
 * a short line name and one that wraps on a phone, both with gallery photos (E2EProductGallerySeeder),
 * one intact and one damaged. Admin stack only, so the manager stack's parcel lists keep their rows.
 * The rows are history written directly, as in E2EDailyLogSalesSeeder: no stock, damaged unit,
 * expense or notification comes with them. Runs after E2ERefusedParcelsSeeder, whose customer it reuses.
 */
class E2EDailyLogPhotoParcelSeeder extends Seeder
{
    public function run(): void
    {
        $branch = Store::where('name', 'Damascene Art Downtown')->firstOrFail();
        $customer = Customer::whereRelation('user', 'email', 'refused-parcels@example.com')->firstOrFail();
        $order = Cart::make([
            'customer_id' => $customer->id, 'status' => 'refused', 'order_number' => 'DA-348-PARCEL',
            'placed_at' => '2024-06-02 09:00:00', 'shipped_at' => '2024-06-03 09:00:00', 'refused_at' => '2024-06-04 09:00:00',
            'payment_method' => 'cash_on_delivery',
            'total_price_before_coupon' => '190.00', 'total_price_after_coupon' => '190.00',
        ]);
        $order->created_at = $order->placed_at;
        $order->save();
        $refusal = OrderRefusal::create([
            'cart_id' => $order->id, 'reason' => 'defect', 'destination_store_id' => $branch->id,
            'refused_by_user_id' => $branch->manager->user_id, 'refused_at' => $order->refused_at,
            'received_by_user_id' => $branch->manager->user_id, 'received_at' => '2024-06-05 09:00:00',
        ]);
        foreach ([
            [E2EProductGallerySeeder::PRODUCT_NAME, E2EProductGallerySeeder::PRODUCT_NAME, 125, 'intact'],
            ['Copper Tray', 'صينية نحاس دمشقية منقوشة يدوياً بزخارف نباتية وكتابات كوفية', 65, 'damaged'],
        ] as [$product, $soldAs, $price, $condition]) {
            $line = $order->productCarts()->create([
                'product_id' => Product::where('name', $product)->firstOrFail()->id,
                'count' => 1, 'sum_price' => $price, 'product_snapshot' => ['name' => $soldAs],
            ]);
            $refusal->units()->create(['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'condition' => $condition]);
        }
    }
}
