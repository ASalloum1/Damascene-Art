<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** A restoration request: a custom order, marked, with pictures of its own (#415, ADR 0061). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('special_orders', function (Blueprint $table): void {
            $table->boolean('is_restoration')->default(false);
            // The customer's restoration it was sent from: one request each. Without a foreign key, because the
            // customer may delete the restoration and the request stays; ids are never given out twice.
            $table->unsignedBigInteger('restoration_id')->nullable()->unique();
            // One per filled-in form that has no restoration behind it, so that pressing twice sends it once.
            $table->uuid('request_key')->nullable();
            // On the private disk: which of its pictures exist, in a folder of its own (RestorationRequestPictures).
            $table->uuid('pictures_folder')->nullable()->unique();
            $table->json('pictures')->nullable();
            $table->unique(['customer_id', 'request_key']);
        });
    }

    public function down(): void
    {
        Schema::table('special_orders', function (Blueprint $table): void {
            $table->dropUnique(['customer_id', 'request_key']);
            $table->dropUnique(['pictures_folder']);
            $table->dropUnique(['restoration_id']);
            $table->dropColumn(['is_restoration', 'restoration_id', 'request_key', 'pictures_folder', 'pictures']);
        });
    }
};
