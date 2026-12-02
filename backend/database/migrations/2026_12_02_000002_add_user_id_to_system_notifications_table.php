<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('system_notifications', function (Blueprint $table): void {
            $table->foreignId('user_id')
                ->nullable()
                ->after('store_id')
                ->constrained('users')
                ->cascadeOnDelete();
            $table->index(['user_id', 'is_read']);
        });
    }

    public function down(): void
    {
        Schema::table('system_notifications', function (Blueprint $table): void {
            $table->dropIndex(['user_id', 'is_read']);
            $table->dropConstrainedForeignId('user_id');
        });
    }
};
