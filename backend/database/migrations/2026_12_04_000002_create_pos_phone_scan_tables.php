<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pos_drafts', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('store_id')->unique()->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('session_id');
            $table->unsignedBigInteger('auth_version');
            $table->uuid('tab_id');
            $table->unsignedBigInteger('generation')->default(1);
            $table->unsignedBigInteger('revision')->default(0);
            $table->string('state')->default('editing');
            $table->boolean('phone_ready')->default(false);
            $table->uuid('confirmation_key')->nullable();
            $table->timestamp('lease_expires_at');
            $table->json('lines');
            $table->timestamps();
        });
        Schema::create('pos_phone_scans', function (Blueprint $table): void {
            $table->id();
            $table->uuid('request_id');
            $table->foreignId('device_id')->constrained('pos_phone_devices')->cascadeOnDelete();
            $table->foreignId('draft_id')->constrained('pos_drafts')->cascadeOnDelete();
            $table->unsignedBigInteger('generation');
            $table->string('code', 100);
            $table->string('status')->default('pending');
            $table->json('result')->nullable();
            $table->timestamp('expires_at');
            $table->timestamps();
            $table->unique(['device_id', 'request_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pos_phone_scans');
        Schema::dropIfExists('pos_drafts');
    }
};
