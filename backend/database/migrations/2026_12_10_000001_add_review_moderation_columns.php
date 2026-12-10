<?php

use App\Support\ApiPresenter;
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
                // The moderation clock starts here; a customer's edit restarts it (ADR 0031).
                $table->timestamp('submitted_at')->nullable();
                $table->string('moderation_reason')->nullable();
                $table->timestamp('moderated_at')->nullable();
                $table->foreignId('moderated_by')->nullable()->constrained('users')->nullOnDelete();
                $table->text('public_reply')->nullable();
                $table->timestamp('public_reply_at')->nullable();
                $table->foreignId('public_reply_by')->nullable()->constrained('users')->nullOnDelete();
            });

            // A review still waiting starts its window now, so none publishes itself
            // before staff had the full window to see it (owner, ADR 0031). Decided
            // reviews keep the date they were written.
            $decided = array_merge(ApiPresenter::reviewStatusAliases('published'), ApiPresenter::reviewStatusAliases('rejected'));
            DB::table($tableName)
                ->whereNull('submitted_at')
                ->where(fn ($waiting) => $waiting
                    ->whereNull('status')
                    ->orWhereRaw('LOWER(TRIM(status)) NOT IN ('.implode(', ', array_fill(0, count($decided), '?')).')', $decided))
                ->update(['submitted_at' => now()]);
            DB::table($tableName)->whereNull('submitted_at')->update(['submitted_at' => DB::raw('created_at')]);
        }

        Schema::table('rate_feedbacks', function (Blueprint $table): void {
            $table->foreignId('cart_id')->nullable()->constrained('carts')->nullOnDelete();
        });

        Schema::create('review_moderation_events', function (Blueprint $table): void {
            $table->id();
            $table->string('review_type', 16);
            $table->unsignedBigInteger('review_id');
            $table->string('action', 32);
            $table->string('reason')->nullable();
            $table->foreignId('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['review_type', 'review_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('review_moderation_events');

        Schema::table('rate_feedbacks', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('cart_id');
        });

        foreach (self::REVIEW_TABLES as $tableName) {
            Schema::table($tableName, function (Blueprint $table): void {
                $table->dropConstrainedForeignId('moderated_by');
                $table->dropConstrainedForeignId('public_reply_by');
                $table->dropColumn(['submitted_at', 'moderation_reason', 'moderated_at', 'public_reply', 'public_reply_at']);
            });
        }
    }
};
