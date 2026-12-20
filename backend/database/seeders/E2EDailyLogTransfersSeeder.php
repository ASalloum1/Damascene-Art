<?php

namespace Database\Seeders;

use App\Models\Product;
use App\Models\ProductRequest;
use App\Models\StockTransfer;
use App\Models\Store;
use App\Models\User;
use Illuminate\Database\Seeder;

/** Historical receipts alongside the online allocations in E2EDailyLogSalesSeeder. */
class E2EDailyLogTransfersSeeder extends Seeder
{
    public function run(): void
    {
        $warehouse = Store::where('system_key', 'central-warehouse')->firstOrFail();
        $branch = Store::where('name', 'Damascene Art Downtown')->firstOrFail();
        $coast = Store::where('name', 'Damascene Art Coast')->firstOrFail();
        $admin = User::where('type', 'admin')->firstOrFail();
        $mirror = Product::where('name', 'Mosaic Mirror')->firstOrFail();
        $box = Product::where('name', 'Wooden Box')->firstOrFail();

        // The transfer predates the catalog rename. Its counts straddle midnight in Damascus.
        $this->transfer($warehouse, $branch, $mirror, 'Inlaid mirror', $admin->id, $branch->manager->user_id, [
            '2024-06-10 20:59:59' => 4, '2024-06-10 21:00:00' => 6,
        ]);
        $this->transfer($coast, $warehouse, $box, 'Wooden Box', $coast->manager->user_id, $admin->id, [
            '2024-06-10 10:05:00' => 3, '2024-06-10 11:10:00' => 7,
        ]);
        ProductRequest::create([
            'type' => 'addition', 'status' => 'approved', 'decision' => 'direct_add',
            'requester_id' => $admin->id, 'requester_name' => 'Admin User',
            'reviewer_id' => $admin->id, 'reviewer_name' => 'Admin User',
            'store_id' => $branch->id, 'product_id' => $box->id, 'resolved_product_id' => $box->id,
            'quantity' => 3, 'created_at' => '2024-06-10 09:00:00', 'reviewed_at' => '2024-06-10 09:00:00',
        ]);
    }

    /** @param  array<string, int>  $counts */
    private function transfer(Store $from, Store $to, Product $product, string $name, int $sender, int $receiver, array $counts): void
    {
        $shipped = '2024-06-10 08:00:00';
        $transfer = StockTransfer::create([
            'from_store_id' => $from->id, 'to_store_id' => $to->id,
            'product_id' => $product->id, 'product_name' => $name,
            'quantity' => 10, 'received_quantity' => 10, 'status' => 'received',
            'created_by_user_id' => $sender, 'shipped_by_user_id' => $sender,
            'created_at' => $shipped, 'shipped_at' => $shipped, 'completed_at' => array_key_last($counts),
        ]);
        $transfer->events()->create([
            'event_type' => 'shipped', 'quantity' => 10, 'created_at' => $shipped, 'user_id' => $sender,
        ]);
        foreach ($counts as $time => $count) {
            $transfer->events()->create([
                'event_type' => 'receipt', 'quantity' => $count, 'created_at' => $time, 'user_id' => $receiver,
            ]);
        }
    }
}
