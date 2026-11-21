<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('carts', function (Blueprint $table): void {
            $table->timestamp('last_items_changed_at')->nullable();
            $table->unsignedInteger('pricing_revision')->default(0);
        });

        // Older rows only recorded general updates, so retain their latest known activity.
        DB::table('carts')
            ->whereNull('last_items_changed_at')
            ->update(['last_items_changed_at' => DB::raw('COALESCE(updated_at, created_at)')]);
    }

    public function down(): void
    {
        Schema::table('carts', function (Blueprint $table): void {
            $table->dropColumn(['last_items_changed_at', 'pricing_revision']);
        });
    }
};
