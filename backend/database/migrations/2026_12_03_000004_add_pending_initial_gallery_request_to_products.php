<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table): void {
            $table->foreignId('pending_initial_gallery_request_id')
                ->nullable()
                ->unique()
                ->constrained('product_requests')
                ->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table): void {
            $table->dropForeign(['pending_initial_gallery_request_id']);
            $table->dropUnique(['pending_initial_gallery_request_id']);
            $table->dropColumn('pending_initial_gallery_request_id');
        });
    }
};
