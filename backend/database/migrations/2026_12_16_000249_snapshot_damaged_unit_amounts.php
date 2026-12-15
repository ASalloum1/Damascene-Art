<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $orphan = DB::table('damaged_inventory_units')
            ->whereNull('customer_return_visit_item_id')
            ->whereNull('product_id')
            ->value('id');
        if ($orphan !== null) {
            throw new RuntimeException("Cannot recover the price of damaged unit {$orphan} without a visit item or product.");
        }

        Schema::table('damaged_inventory_units', function (Blueprint $table): void {
            $table->decimal('unit_amount', 14, 2)->nullable();
        });

        DB::table('damaged_inventory_units')->update([
            'unit_amount' => DB::raw('COALESCE(
                (SELECT gross_unit_amount FROM customer_return_visit_items
                 WHERE customer_return_visit_items.id = damaged_inventory_units.customer_return_visit_item_id),
                (SELECT COALESCE(new_price, old_price, 0) FROM products
                 WHERE products.id = damaged_inventory_units.product_id)
            )'),
        ]);

        Schema::table('damaged_inventory_units', function (Blueprint $table): void {
            $table->decimal('unit_amount', 14, 2)->nullable(false)->change();
        });
    }

    public function down(): void
    {
        Schema::table('damaged_inventory_units', function (Blueprint $table): void {
            $table->dropColumn('unit_amount');
        });
    }
};
