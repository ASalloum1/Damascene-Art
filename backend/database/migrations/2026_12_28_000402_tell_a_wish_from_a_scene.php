<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * What a customer's picture is for (#402): `scene`, a photo of theirs or a product in their room, or `wish`, a product
 * of the shop with a name on it or another change.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('customer_scene_edits', function (Blueprint $table): void {
            $table->string('purpose')->default('scene');
        });
    }

    public function down(): void
    {
        Schema::table('customer_scene_edits', function (Blueprint $table): void {
            $table->dropColumn('purpose');
        });
    }
};
