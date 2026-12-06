<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Add windows (#131) generate a marketing scene before the card or request exists. Such a draft
 * has no product until a direct addition or product request references it.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('marketing_scene_drafts', function (Blueprint $table): void {
            $table->foreignId('product_id')->nullable()->change();
        });
    }

    public function down(): void
    {
        Schema::table('marketing_scene_drafts', function (Blueprint $table): void {
            $table->foreignId('product_id')->nullable(false)->change();
        });
    }
};
