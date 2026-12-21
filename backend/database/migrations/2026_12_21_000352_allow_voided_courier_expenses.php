<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $this->ensureSupportedDriver();

        Schema::table('store_expenses', function (Blueprint $table): void {
            $table->timestamp('voided_at')->nullable();
        });

        DB::statement('CREATE UNIQUE INDEX store_expenses_active_cart_unique ON store_expenses (cart_id) WHERE voided_at IS NULL');

        Schema::table('store_expenses', function (Blueprint $table): void {
            $table->dropUnique(['cart_id']);
        });
    }

    public function down(): void
    {
        $this->ensureSupportedDriver();

        if (DB::table('store_expenses')->whereNotNull('voided_at')->exists()) {
            throw new RuntimeException('Cannot remove the void history of courier expenses.');
        }

        Schema::table('store_expenses', function (Blueprint $table): void {
            $table->unique('cart_id');
        });

        DB::statement('DROP INDEX store_expenses_active_cart_unique');

        Schema::table('store_expenses', function (Blueprint $table): void {
            $table->dropColumn('voided_at');
        });
    }

    private function ensureSupportedDriver(): void
    {
        $driver = DB::getDriverName();
        if (! in_array($driver, ['sqlite', 'pgsql'], true)) {
            throw new RuntimeException("Courier expense uniqueness requires SQLite or PostgreSQL. Unsupported driver: {$driver}.");
        }
    }
};
