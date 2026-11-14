<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table): void {
            $table->text('details')->nullable()->after('name');
            $table->foreignId('category_id')->nullable()->change();
        });
    }

    public function down(): void
    {
        if (DB::table('products')->whereNull('category_id')->exists()) {
            throw new LogicException('Cannot restore required product categories while uncategorized cards exist.');
        }

        Schema::table('products', function (Blueprint $table): void {
            $table->dropColumn('details');
            $table->foreignId('category_id')->nullable(false)->change();
        });
    }
};
