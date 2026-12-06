<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Hides a product from the online store only (#86); POS and branches keep selling it. */
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table): void {
            $table->boolean('online_hidden')->default(false)->after('status');
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table): void {
            $table->dropColumn('online_hidden');
        });
    }
};
