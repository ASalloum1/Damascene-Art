<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('product_image_visual_search_outbox', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('product_image_id')->unique();
            $table->unsignedInteger('revision');
            $table->string('action', 12);
            $table->timestamps();
            $table->index(['action', 'id'], 'product_image_visual_search_pending_index');
        });

        DB::table('product_images')->select('id')->orderBy('id')->chunkById(500, function ($images): void {
            $now = now();
            DB::table('product_image_visual_search_outbox')->insertOrIgnore(
                $images->map(fn (object $image): array => [
                    'product_image_id' => $image->id,
                    'revision' => 1,
                    'action' => 'upsert',
                    'created_at' => $now,
                    'updated_at' => $now,
                ])->all(),
            );
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('product_image_visual_search_outbox');
    }
};
