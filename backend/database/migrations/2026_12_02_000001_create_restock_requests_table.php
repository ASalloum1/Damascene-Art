<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('restock_requests', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('requester_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('requester_name');
            $table->foreignId('store_id')->constrained('stores')->restrictOnDelete();
            $table->timestamps();

            $table->index(['requester_id', 'store_id']);
        });

        Schema::table('product_requests', function (Blueprint $table): void {
            $table->foreignId('restock_request_id')->nullable()->after('type')->constrained()->restrictOnDelete();
            $table->unsignedInteger('quantity')->nullable()->default(null)->change();
        });
    }

    public function down(): void
    {
        Schema::table('product_requests', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('restock_request_id');
            $table->unsignedInteger('quantity')->default(0)->change();
        });

        Schema::dropIfExists('restock_requests');
    }
};
