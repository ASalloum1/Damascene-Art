<?php

namespace Tests\Feature\reviews;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class ReviewAnalysisMigrationTest extends TestCase
{
    /**
     * Reviews stored before analysis (ADR 0033): a text waits for the analyser,
     * stars alone are a rating without text, and nothing is analysed by the migration.
     */
    public function test_reviews_already_stored_wait_for_analysis_when_they_have_text(): void
    {
        $connectionName = 'review_analysis_legacy_probe';
        $previousConnection = DB::getDefaultConnection();
        $databasePath = tempnam(sys_get_temp_dir(), 'review-analysis-migration-');
        $sqliteConfig = config('database.connections.sqlite');
        $sqliteConfig['database'] = $databasePath;
        config(["database.connections.{$connectionName}" => $sqliteConfig]);
        DB::purge($connectionName);
        DB::setDefaultConnection($connectionName);

        try {
            foreach (['rate_feedback_products', 'rate_feedbacks'] as $tableName) {
                Schema::create($tableName, function (Blueprint $table): void {
                    $table->id();
                    $table->text('feedback')->nullable();
                    $table->timestamps();
                });
                foreach (['Lovely tray.', null, '', '   ', ' Slow '] as $feedback) {
                    DB::table($tableName)->insert(['feedback' => $feedback]);
                }
            }

            $migration = require database_path('migrations/2026_12_11_000001_add_emotion_analysis_to_reviews.php');
            $migration->up();

            foreach (['rate_feedback_products', 'rate_feedbacks'] as $tableName) {
                $rows = DB::table($tableName)->orderBy('id')->get();
                $this->assertSame(['pending', 'no_text', 'no_text', 'no_text', 'pending'], $rows->pluck('analysis_status')->all(), $tableName);
                $this->assertSame([null], $rows->pluck('analysis_emotions')->unique()->values()->all());
                $this->assertSame([null], $rows->pluck('analysed_at')->unique()->values()->all());
            }
        } finally {
            DB::setDefaultConnection($previousConnection);
            DB::purge($connectionName);
            @unlink($databasePath);
        }
    }
}
