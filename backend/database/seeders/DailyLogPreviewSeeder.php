<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\InStoreSale;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\ProductRequest;
use App\Models\StockTransfer;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Support\BusinessDay;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

class DailyLogPreviewSeeder extends Seeder
{
    public function run(): void
    {
        $path = config('database.connections.sqlite.database');
        abort_unless(app()->isLocal() && config('database.default') === 'sqlite'
            && str_starts_with(basename(dirname($path)), 'daily-log-279-')
            && basename($path) === 'prototype.sqlite', 403);

        $branch = Store::where('name', 'Damascene Art Downtown')->firstOrFail();
        $online = Store::where('system_key', 'online-store')->firstOrFail();
        $warehouse = Store::where('system_key', 'central-warehouse')->firstOrFail();
        $admin = User::where('email', 'admin@example.com')->firstOrFail();
        $manager = User::where('email', 'manager1@example.com')->firstOrFail();
        $web = User::where('email', 'online.manager@example.com')->firstOrFail();
        $customer = Customer::firstOrFail();
        $today = BusinessDay::today()->startUtc();
        $minutes = max(0, (int) $today->diffInMinutes(now()));
        $products = Product::all()->keyBy('name');

        // Two business days with repeated products and paired transfer entries.
        foreach ([$today->subDay(), $today] as $day) {
            $span = $day->equalTo($today) ? $minutes : 1080;
            foreach (['Mosaic Mirror', 'Copper Tray', 'Wooden Box', 'Damascus Lantern', 'Ceramic Vase'] as $i => $name) {
                $product = $products->get($name);
                $source = $i % 2 ? $branch : $online;
                $target = $i % 2 ? $online : $branch;
                $sent = $i + 2;
                $at = fn (int $offset) => $day->addMinutes((int) ($span * ($i * 4 + $offset) / 20));
                foreach ([$branch, $online, $warehouse] as $store) {
                    $balance = StoreStockBalance::firstOrCreate(
                        ['store_id' => $store->id, 'product_id' => $product->id],
                        ['quantity' => 0],
                    );
                    if ($store === $source || $store === $warehouse) {
                        $quantity = 8 + $i;
                        ProductRequest::create([
                            'type' => 'addition', 'status' => 'linked', 'store_id' => $store->id,
                            'requester_id' => $admin->id, 'requester_name' => $admin->first_name,
                            'reviewer_id' => $admin->id, 'reviewed_at' => $at(1),
                            'resolved_product_id' => $product->id, 'quantity' => $quantity,
                            'proposal' => ['name' => $name],
                        ]);
                        $balance->increment('quantity', $quantity);
                    }
                    if ($store !== $warehouse) {
                        $balance->increment('quantity', ($store === $target ? $sent : -$sent) - 1);
                    }
                }

                $transfer = StockTransfer::create([
                    'from_store_id' => $source->id, 'to_store_id' => $target->id,
                    'product_id' => $product->id, 'product_name' => $name,
                    'quantity' => $sent, 'received_quantity' => $sent, 'status' => 'completed',
                    'created_by_user_id' => $admin->id, 'shipped_at' => $at(1), 'completed_at' => $at(2),
                ]);
                $event = $transfer->events()->make([
                    'event_type' => 'receipt', 'quantity' => $sent,
                    'user_id' => $target === $online ? $web->id : $manager->id,
                ]);
                $event->created_at = $at(2);
                $event->save();
                $amount = $product->new_price;
                $sale = InStoreSale::create([
                    'store_id' => $branch->id, 'confirmed_by_user_id' => $manager->id,
                    'confirmation_key' => Str::uuid(), 'request_fingerprint' => hash('sha256', $day.$name),
                    'subtotal' => $amount, 'total' => $amount, 'confirmed_at' => $at(3),
                ]);
                $sale->items()->create([
                    'product_id' => $product->id, 'product_name' => $name, 'quantity' => 1,
                    'catalog_unit_price' => $amount, 'unit_price' => $amount, 'line_total' => $amount,
                ]);
                $cart = Cart::create([
                    'customer_id' => $customer->id, 'status' => 'new', 'payment_method' => 'cash_on_delivery',
                    'order_number' => 'DA-'.$day->setTimezone(BusinessDay::timezone())->format('Ymd').'-'.(100 + $i),
                    'placed_at' => $at(4), 'total_price_before_coupon' => $amount, 'total_price_after_coupon' => $amount,
                ]);
                $line = ProductCart::create(['cart_id' => $cart->id, 'product_id' => $product->id, 'count' => 1, 'sum_price' => $amount]);
                $allocation = new OrderItemAllocation([
                    'product_cart_id' => $line->id, 'store_id' => $online->id,
                    'quantity' => 1, 'stock_type' => 'location', 'fulfillment_status' => 'reserved',
                ]);
                $allocation->created_at = $at(4);
                $allocation->save();
            }
        }
    }
}
