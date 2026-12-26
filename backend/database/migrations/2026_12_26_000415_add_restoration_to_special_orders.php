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
            // What is sent only once: the folder of the customer's restoration, or the key that the page made for a
            // filled-in form without one. Both are random, so they never come back.
            $table->uuid('request_key')->nullable();
            // The restoration's number, only for a page that still shows it after the customer deleted it. It links
            // nothing: SQLite gives a number out again when a later migration builds `restorations` anew.
            $table->unsignedBigInteger('restoration_id')->nullable();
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
            $table->dropColumn(['is_restoration', 'restoration_id', 'request_key', 'pictures_folder', 'pictures']);
        });
    }
};
