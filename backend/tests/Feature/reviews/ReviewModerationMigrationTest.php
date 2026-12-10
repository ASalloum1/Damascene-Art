<?php

namespace Tests\Feature\reviews;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class ReviewModerationMigrationTest extends TestCase
{
    /**
     * The owner's rule (ADR 0031): a review still waiting when moderation arrives
     * starts its window then, so none publishes itself before staff had the
     * full window to see it. Decided reviews keep the date they were written.
     */
    public function test_reviews_still_waiting_start_their_window_when_moderation_arrives(): void
    {
        $connectionName = 'review_moderation_legacy_probe';
        $previousConnection = DB::getDefaultConnection();
        $databasePath = tempnam(sys_get_temp_dir(), 'review-moderation-migration-');
        $sqliteConfig = config('database.connections.sqlite');
        $sqliteConfig['database'] = $databasePath;
        config(["database.connections.{$connectionName}" => $sqliteConfig]);
        DB::purge($connectionName);
        DB::setDefaultConnection($connectionName);

        try {
            Schema::create('users', function (Blueprint $table): void {
                $table->id();
                $table->timestamps();
            });
            Schema::create('carts', function (Blueprint $table): void {
                $table->id();
                $table->timestamps();
            });
            foreach (['rate_feedback_products', 'rate_feedbacks'] as $tableName) {
                Schema::create($tableName, function (Blueprint $table): void {
                    $table->id();
                    $table->string('status')->nullable();
                    $table->timestamps();
                });
            }

            $written = Carbon::parse('2026-11-01 09:00:00');
            $migratedAt = Carbon::parse('2026-12-10 12:00:00');
            foreach (['rate_feedback_products', 'rate_feedbacks'] as $tableName) {
                foreach (['pending', ' Pending ', 'بانتظار', null, 'published', 'approved', 'rejected', 'مرفوض'] as $status) {
                    DB::table($tableName)->insert(['status' => $status, 'created_at' => $written, 'updated_at' => $written]);
                }
            }

            Carbon::setTestNow($migratedAt);
            $migration = require database_path('migrations/2026_12_10_000001_add_review_moderation_columns.php');
            $migration->up();

            foreach (['rate_feedback_products', 'rate_feedbacks'] as $tableName) {
                $submitted = DB::table($tableName)->orderBy('id')->get()
                    ->map(fn (object $row): array => [$row->status, Carbon::parse($row->submitted_at)->toDateTimeString()])
                    ->all();

                $this->assertSame([
                    ['pending', $migratedAt->toDateTimeString()],
                    [' Pending ', $migratedAt->toDateTimeString()],
                    ['بانتظار', $migratedAt->toDateTimeString()],
                    [null, $migratedAt->toDateTimeString()],
                    ['published', $written->toDateTimeString()],
                    ['approved', $written->toDateTimeString()],
                    ['rejected', $written->toDateTimeString()],
                    ['مرفوض', $written->toDateTimeString()],
                ], $submitted, $tableName);
            }
        } finally {
            Carbon::setTestNow();
            DB::setDefaultConnection($previousConnection);
            DB::purge($connectionName);
            @unlink($databasePath);
        }
    }
}
