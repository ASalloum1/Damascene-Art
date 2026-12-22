<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const REVIEW_TABLES = ['rate_feedback_products', 'rate_feedbacks'];

    public function up(): void
    {
        foreach (self::REVIEW_TABLES as $tableName) {
            Schema::table($tableName, function (Blueprint $table): void {
                // pending, analysed or no_text (ADR 0033). Only the active emotions are kept, with their probabilities.
                $table->string('analysis_status', 16)->default('pending');
                $table->json('analysis_emotions')->nullable();
                $table->string('analysis_model_id')->nullable();
                $table->string('analysis_model_version')->nullable();
                $table->timestamp('analysed_at')->nullable();
            });

            // Reviews written before analysis: a text waits for the analyser, stars alone have nothing to analyse.
            DB::table($tableName)
                ->where(fn ($blank) => $blank->whereNull('feedback')->orWhereRaw("TRIM(feedback) = ''"))
                ->update(['analysis_status' => 'no_text']);
        }
    }

    public function down(): void
    {
        foreach (self::REVIEW_TABLES as $tableName) {
            Schema::table($tableName, function (Blueprint $table): void {
                $table->dropColumn(['analysis_status', 'analysis_emotions', 'analysis_model_id', 'analysis_model_version', 'analysed_at']);
            });
        }
    }
};
