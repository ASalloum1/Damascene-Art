<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Lists look for these rows once for every row of another table: the lines of each order, the reviews of each product.
 * Neither SQLite nor PostgreSQL makes an index for a foreign key, so each search read the whole table (#404).
 */
return new class extends Migration
{
    private const LINKS = [
        'product_carts' => ['cart_id', 'product_id'],
        'product_requests' => ['restock_request_id'],
        'order_fulfillment_messages' => ['order_item_allocation_id'],
        'rate_feedback_products' => ['product_id'],
    ];

    public function up(): void
    {
        foreach (self::LINKS as $name => $columns) {
            Schema::table($name, function (Blueprint $table) use ($columns): void {
                foreach ($columns as $column) {
                    $table->index($column);
                }
            });
        }
    }

    public function down(): void
    {
        foreach (self::LINKS as $name => $columns) {
            Schema::table($name, function (Blueprint $table) use ($columns): void {
                foreach ($columns as $column) {
                    $table->dropIndex([$column]);
                }
            });
        }
    }
};
