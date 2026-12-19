<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('in_store_sale_return_items', function (Blueprint $table): void {
            $table->enum('rejected_condition', ['good', 'damaged'])->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('in_store_sale_return_items', function (Blueprint $table): void {
            $table->dropColumn('rejected_condition');
        });
    }
};
