<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('users', 'status')) {
            Schema::table('users', function (Blueprint $table) {
                $table->string('status')->nullable()->default('active')->after('type');
            });
        }

        if (! Schema::hasColumn('users', 'last_active_at')) {
            Schema::table('users', function (Blueprint $table) {
                $table->timestamp('last_active_at')->nullable()->after('status');
            });
        }

        if (! Schema::hasColumn('stores', 'description')) {
            Schema::table('stores', function (Blueprint $table) {
                $table->text('description')->nullable()->after('name');
            });
        }

        if (! Schema::hasColumn('stores', 'email')) {
            Schema::table('stores', function (Blueprint $table) {
                $table->string('email')->nullable()->after('description');
            });
        }

        if (! Schema::hasColumn('stores', 'phone')) {
            Schema::table('stores', function (Blueprint $table) {
                $table->string('phone')->nullable()->after('email');
            });
        }

        if (! Schema::hasColumn('carts', 'order_number')) {
            Schema::table('carts', function (Blueprint $table) {
                $table->string('order_number')->nullable()->after('status');
            });
        }

        if (! Schema::hasColumn('carts', 'payment_method')) {
            Schema::table('carts', function (Blueprint $table) {
                $table->string('payment_method')->nullable()->after('order_number');
            });
        }

        if (! Schema::hasColumn('carts', 'placed_at')) {
            Schema::table('carts', function (Blueprint $table) {
                $table->timestamp('placed_at')->nullable()->after('payment_method');
            });
        }

        if (! Schema::hasColumn('shippings', 'recipient_name')) {
            Schema::table('shippings', function (Blueprint $table) {
                $table->string('recipient_name')->nullable()->after('cart_id');
            });
        }

        if (! Schema::hasColumn('shippings', 'recipient_phone')) {
            Schema::table('shippings', function (Blueprint $table) {
                $table->string('recipient_phone')->nullable()->after('recipient_name');
            });
        }

        if (! Schema::hasColumn('shippings', 'wrapping_type')) {
            Schema::table('shippings', function (Blueprint $table) {
                $table->string('wrapping_type')->nullable()->after('shipping_type');
            });
        }

        if (! Schema::hasColumn('contact_us', 'store_id')) {
            Schema::table('contact_us', function (Blueprint $table) {
                $table->foreignId('store_id')->nullable()->after('customer_id')->constrained('stores')->nullOnDelete();
            });
        }

        if (! Schema::hasColumn('contact_us', 'type')) {
            Schema::table('contact_us', function (Blueprint $table) {
                $table->string('type')->nullable()->default('inquiry')->after('description');
            });
        }

        if (! Schema::hasColumn('contact_us', 'status')) {
            Schema::table('contact_us', function (Blueprint $table) {
                $table->string('status')->nullable()->default('new')->after('type');
            });
        }

        if (! Schema::hasColumn('contact_us', 'is_read')) {
            Schema::table('contact_us', function (Blueprint $table) {
                $table->boolean('is_read')->default(false)->after('status');
            });
        }

        if (! Schema::hasColumn('contact_us', 'reply')) {
            Schema::table('contact_us', function (Blueprint $table) {
                $table->text('reply')->nullable()->after('is_read');
            });
        }

        if (! Schema::hasColumn('special_orders', 'store_id')) {
            Schema::table('special_orders', function (Blueprint $table) {
                $table->foreignId('store_id')->nullable()->after('customer_id')->constrained('stores')->nullOnDelete();
            });
        }

        if (! Schema::hasColumn('special_orders', 'status')) {
            Schema::table('special_orders', function (Blueprint $table) {
                $table->string('status')->nullable()->default('new')->after('photo');
            });
        }

        if (! Schema::hasColumn('special_orders', 'is_read')) {
            Schema::table('special_orders', function (Blueprint $table) {
                $table->boolean('is_read')->default(false)->after('status');
            });
        }

        if (! Schema::hasColumn('special_orders', 'reply')) {
            Schema::table('special_orders', function (Blueprint $table) {
                $table->text('reply')->nullable()->after('is_read');
            });
        }

        if (! Schema::hasColumn('rate_feedbacks', 'status')) {
            Schema::table('rate_feedbacks', function (Blueprint $table) {
                $table->string('status')->nullable()->default('pending')->after('rate');
            });
        }

        if (! Schema::hasColumn('rate_feedback_products', 'customer_id')) {
            Schema::table('rate_feedback_products', function (Blueprint $table) {
                $table->foreignId('customer_id')->nullable()->after('product_id')->constrained('customers')->nullOnDelete();
            });
        }

        if (! Schema::hasColumn('rate_feedback_products', 'status')) {
            Schema::table('rate_feedback_products', function (Blueprint $table) {
                $table->string('status')->nullable()->default('pending')->after('rate');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('rate_feedback_products', 'status')) {
            Schema::table('rate_feedback_products', function (Blueprint $table) {
                $table->dropColumn('status');
            });
        }

        if (Schema::hasColumn('rate_feedback_products', 'customer_id')) {
            Schema::table('rate_feedback_products', function (Blueprint $table) {
                $table->dropConstrainedForeignId('customer_id');
            });
        }

        if (Schema::hasColumn('rate_feedbacks', 'status')) {
            Schema::table('rate_feedbacks', function (Blueprint $table) {
                $table->dropColumn('status');
            });
        }

        if (Schema::hasColumn('special_orders', 'reply')) {
            Schema::table('special_orders', function (Blueprint $table) {
                $table->dropColumn('reply');
            });
        }

        if (Schema::hasColumn('special_orders', 'is_read')) {
            Schema::table('special_orders', function (Blueprint $table) {
                $table->dropColumn('is_read');
            });
        }

        if (Schema::hasColumn('special_orders', 'status')) {
            Schema::table('special_orders', function (Blueprint $table) {
                $table->dropColumn('status');
            });
        }

        if (Schema::hasColumn('special_orders', 'store_id')) {
            Schema::table('special_orders', function (Blueprint $table) {
                $table->dropConstrainedForeignId('store_id');
            });
        }

        if (Schema::hasColumn('contact_us', 'reply')) {
            Schema::table('contact_us', function (Blueprint $table) {
                $table->dropColumn('reply');
            });
        }

        if (Schema::hasColumn('contact_us', 'is_read')) {
            Schema::table('contact_us', function (Blueprint $table) {
                $table->dropColumn('is_read');
            });
        }

        if (Schema::hasColumn('contact_us', 'status')) {
            Schema::table('contact_us', function (Blueprint $table) {
                $table->dropColumn('status');
            });
        }

        if (Schema::hasColumn('contact_us', 'type')) {
            Schema::table('contact_us', function (Blueprint $table) {
                $table->dropColumn('type');
            });
        }

        if (Schema::hasColumn('contact_us', 'store_id')) {
            Schema::table('contact_us', function (Blueprint $table) {
                $table->dropConstrainedForeignId('store_id');
            });
        }

        if (Schema::hasColumn('shippings', 'wrapping_type')) {
            Schema::table('shippings', function (Blueprint $table) {
                $table->dropColumn('wrapping_type');
            });
        }

        if (Schema::hasColumn('shippings', 'recipient_phone')) {
            Schema::table('shippings', function (Blueprint $table) {
                $table->dropColumn('recipient_phone');
            });
        }

        if (Schema::hasColumn('shippings', 'recipient_name')) {
            Schema::table('shippings', function (Blueprint $table) {
                $table->dropColumn('recipient_name');
            });
        }

        if (Schema::hasColumn('carts', 'placed_at')) {
            Schema::table('carts', function (Blueprint $table) {
                $table->dropColumn('placed_at');
            });
        }

        if (Schema::hasColumn('carts', 'payment_method')) {
            Schema::table('carts', function (Blueprint $table) {
                $table->dropColumn('payment_method');
            });
        }

        if (Schema::hasColumn('carts', 'order_number')) {
            Schema::table('carts', function (Blueprint $table) {
                $table->dropColumn('order_number');
            });
        }

        if (Schema::hasColumn('stores', 'phone')) {
            Schema::table('stores', function (Blueprint $table) {
                $table->dropColumn('phone');
            });
        }

        if (Schema::hasColumn('stores', 'email')) {
            Schema::table('stores', function (Blueprint $table) {
                $table->dropColumn('email');
            });
        }

        if (Schema::hasColumn('stores', 'description')) {
            Schema::table('stores', function (Blueprint $table) {
                $table->dropColumn('description');
            });
        }

        if (Schema::hasColumn('users', 'last_active_at')) {
            Schema::table('users', function (Blueprint $table) {
                $table->dropColumn('last_active_at');
            });
        }

        if (Schema::hasColumn('users', 'status')) {
            Schema::table('users', function (Blueprint $table) {
                $table->dropColumn('status');
            });
        }
    }
};
