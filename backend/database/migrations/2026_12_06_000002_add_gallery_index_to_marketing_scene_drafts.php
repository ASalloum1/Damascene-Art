<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A direct addition (#131) places its add-window scene at an arranged gallery position. When the
 * publication after commit fails, the draft keeps that position so the save route's retry puts the
 * scene back where it was arranged instead of appending it last.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('marketing_scene_drafts', function (Blueprint $table): void {
            $table->unsignedTinyInteger('gallery_index')->nullable()->after('status');
        });
    }

    public function down(): void
    {
        Schema::table('marketing_scene_drafts', function (Blueprint $table): void {
            $table->dropColumn('gallery_index');
        });
    }
};
