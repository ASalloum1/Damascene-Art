<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** The restoration of a broken mosaic box in the background (#414, ADR 0060). */
return new class extends Migration
{
    public function up(): void
    {
        $driver = DB::getDriverName();
        if (! in_array($driver, ['sqlite', 'pgsql'], true)) {
            throw new RuntimeException("One restoration at a time per customer requires SQLite or PostgreSQL. Unsupported driver: {$driver}.");
        }

        Schema::create('restorations', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->string('status', 20);
            // Why it was rejected: image_unsuitable or damage_too_large.
            $table->string('reason', 40)->nullable();
            // The box's corners that the customer pointed at, as shares 0..1 of the photo.
            $table->json('corners')->nullable();
            // On the private disk: the photo, the painted damage and the proposal (RestorationPictures).
            $table->uuid('folder')->unique();
            $table->unsignedSmallInteger('width');
            $table->unsignedSmallInteger('height');
            $table->string('proposal', 60)->nullable();
            // How much of the box's lid is damaged, 0..1, once the engine has found the lid.
            $table->float('damage_share')->nullable();
            $table->string('engine_job_id', 100)->nullable();
            // How often it went back into the line because the engine lost it.
            $table->unsignedTinyInteger('resumes')->default(0);
            // Its place in the line.
            $table->timestamp('queued_at');
            $table->timestamp('started_at')->nullable();
            // Since when the engine gives no answer about it.
            $table->timestamp('unreachable_since')->nullable();
            $table->timestamp('finished_at')->nullable();
            $table->timestamps();
            $table->index(['status', 'queued_at']);
        });
        DB::statement("CREATE UNIQUE INDEX restorations_one_per_customer ON restorations (customer_id) WHERE status IN ('queued', 'processing')");

        // New pictures per customer and business day. A row of its own, so that deleting a picture gives none back.
        Schema::create('restoration_days', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->date('day');
            $table->unsignedSmallInteger('sent')->default(0);
            $table->unique(['customer_id', 'day']);
        });

        // One row: the job that holds this token moves the line, and any other one ends (RestorationLine).
        Schema::create('restoration_line', function (Blueprint $table): void {
            $table->id();
            $table->uuid('token');
            $table->timestamp('started_at');
            // The last step, and never a start: it tells how long nothing moved the line.
            $table->timestamp('stepped_at')->nullable();
            // The first step after everything had been off.
            $table->timestamp('resumed_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('restoration_line');
        Schema::dropIfExists('restoration_days');
        Schema::dropIfExists('restorations');
    }
};
