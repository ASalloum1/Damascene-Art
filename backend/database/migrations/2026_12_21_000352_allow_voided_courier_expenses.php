<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('store_expenses', function (Blueprint $table): void {
            $table->timestamp('voided_at')->nullable();
            // Keep each historical order link, but only one active expense per order.
            $table->boolean('active')->nullable()->virtualAs('CASE WHEN voided_at IS NULL THEN 1 END');
            $table->unique(['cart_id', 'active']);
            $table->dropUnique(['cart_id']);
        });
    }

    public function down(): void
    {
        if (DB::table('store_expenses')->whereNotNull('voided_at')->exists()) {
            throw new RuntimeException('Cannot remove the void history of courier expenses.');
        }

        Schema::table('store_expenses', function (Blueprint $table): void {
            $table->unique('cart_id');
            $table->dropUnique(['cart_id', 'active']);
            $table->dropColumn('active');
            $table->dropColumn('voided_at');
        });
    }
};
