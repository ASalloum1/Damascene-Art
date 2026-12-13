<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('coupons', function (Blueprint $table): void {
            $table->timestamp('pos_starts_at')->nullable();
            $table->timestamp('pos_ends_at')->nullable();
            $table->unsignedInteger('pos_usage_limit')->nullable();
            $table->unsignedInteger('pos_usage_count')->default(0);
        });
        Schema::table('pos_drafts', function (Blueprint $table): void {
            $table->json('coupon')->nullable();
        });
        Schema::table('in_store_sales', function (Blueprint $table): void {
            // Historical identity and code survive edits or deletion of the offer.
            $table->unsignedBigInteger('coupon_id')->nullable();
            $table->string('coupon_code', 20)->nullable();
            $table->decimal('coupon_discount', 14, 2)->default(0);
        });
    }

    public function down(): void
    {
        Schema::table('in_store_sales', function (Blueprint $table): void {
            $table->dropColumn(['coupon_id', 'coupon_code', 'coupon_discount']);
        });
        Schema::table('pos_drafts', function (Blueprint $table): void {
            $table->dropColumn('coupon');
        });
        Schema::table('coupons', function (Blueprint $table): void {
            $table->dropColumn(['pos_starts_at', 'pos_ends_at', 'pos_usage_limit', 'pos_usage_count']);
        });
    }
};
