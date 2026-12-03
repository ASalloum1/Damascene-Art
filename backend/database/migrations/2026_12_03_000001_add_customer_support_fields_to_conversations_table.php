<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('conversations', function (Blueprint $table): void {
            $table->foreignId('customer_user_id')->nullable()->after('created_by_user_id')->constrained('users')->nullOnDelete();
            $table->string('subject', 255)->nullable()->after('customer_user_id');
            $table->foreignId('claimed_by_user_id')->nullable()->after('subject')->constrained('users')->nullOnDelete();
            $table->timestamp('claimed_at')->nullable()->after('claimed_by_user_id');
            $table->foreignId('closed_by_user_id')->nullable()->after('claimed_at')->constrained('users')->nullOnDelete();
            $table->timestamp('closed_at')->nullable()->after('closed_by_user_id');
            $table->string('linked_type', 32)->nullable()->after('closed_at');
            $table->unsignedBigInteger('linked_id')->nullable()->after('linked_type');
            $table->foreignId('contact_us_id')->nullable()->unique()->after('linked_id')->constrained('contact_us')->nullOnDelete();

            $table->index(['kind', 'last_message_at']);
            $table->index(['customer_user_id', 'kind']);
            $table->index(['linked_type', 'linked_id']);
        });
    }

    public function down(): void
    {
        Schema::table('conversations', function (Blueprint $table): void {
            $table->dropIndex(['kind', 'last_message_at']);
            $table->dropIndex(['customer_user_id', 'kind']);
            $table->dropIndex(['linked_type', 'linked_id']);
            $table->dropConstrainedForeignId('contact_us_id');
            $table->dropColumn(['linked_type', 'linked_id', 'closed_at', 'claimed_at', 'subject']);
            $table->dropConstrainedForeignId('closed_by_user_id');
            $table->dropConstrainedForeignId('claimed_by_user_id');
            $table->dropConstrainedForeignId('customer_user_id');
        });
    }
};
