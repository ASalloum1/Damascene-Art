<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('addresses', 'street')) {
            Schema::table('addresses', function (Blueprint $table) {
                $table->string('street')->nullable()->after('country');
            });
        }

        if (! Schema::hasColumn('carts', 'total_price_before_coupon')) {
            Schema::table('carts', function (Blueprint $table) {
                $table->decimal('total_price_before_coupon', 12, 2)->nullable()->after('total_price_after_coupon');
            });
        }

        if (! Schema::hasColumn('product_carts', 'product_id')) {
            Schema::table('product_carts', function (Blueprint $table) {
                $table->foreignId('product_id')->nullable()->after('sum_price')->constrained('products')->nullOnDelete();
            });
        }

        if (! Schema::hasColumn('shippings', 'street')) {
            Schema::table('shippings', function (Blueprint $table) {
                $table->string('street')->nullable()->after('country');
            });
        }

        if (! Schema::hasColumn('wish_lists', 'products_id')) {
            Schema::table('wish_lists', function (Blueprint $table) {
                $table->foreignId('products_id')->nullable()->after('customer_id')->constrained('products')->nullOnDelete();
            });
        }

        if (! Schema::hasColumn('rate_feedback_products', 'rate')) {
            Schema::table('rate_feedback_products', function (Blueprint $table) {
                $table->smallInteger('rate')->nullable()->after('feedback');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('rate_feedback_products', 'rate')) {
            Schema::table('rate_feedback_products', function (Blueprint $table) {
                $table->dropColumn('rate');
            });
        }

        if (Schema::hasColumn('wish_lists', 'products_id')) {
            Schema::table('wish_lists', function (Blueprint $table) {
                $table->dropConstrainedForeignId('products_id');
            });
        }

        if (Schema::hasColumn('shippings', 'street')) {
            Schema::table('shippings', function (Blueprint $table) {
                $table->dropColumn('street');
            });
        }

        if (Schema::hasColumn('product_carts', 'product_id')) {
            Schema::table('product_carts', function (Blueprint $table) {
                $table->dropConstrainedForeignId('product_id');
            });
        }

        if (Schema::hasColumn('carts', 'total_price_before_coupon')) {
            Schema::table('carts', function (Blueprint $table) {
                $table->dropColumn('total_price_before_coupon');
            });
        }

        if (Schema::hasColumn('addresses', 'street')) {
            Schema::table('addresses', function (Blueprint $table) {
                $table->dropColumn('street');
            });
        }
    }
};
