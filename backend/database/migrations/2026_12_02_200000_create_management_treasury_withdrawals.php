<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('management_treasuries', function (Blueprint $table): void {
            $table->id();
            $table->string('account_key', 48)->unique();
            $table->string('name');
            $table->timestamps();
        });

        DB::table('management_treasuries')->insert([
            'id' => 1,
            'account_key' => 'management',
            'name' => 'خزينة الإدارة',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Schema::table('treasury_movements', function (Blueprint $table): void {
            $table->unsignedBigInteger('store_id')->nullable()->change();
        });

        Schema::table('treasury_movements', function (Blueprint $table): void {
            $table->foreignId('management_treasury_id')->nullable()
                ->constrained('management_treasuries')->restrictOnDelete();
        });

        if (DB::getDriverName() === 'sqlite') { // SQLite only
            DB::unprepared("CREATE TRIGGER treasury_movements_owner_insert BEFORE INSERT ON treasury_movements
                WHEN (NEW.store_id IS NULL) = (NEW.management_treasury_id IS NULL)
                BEGIN SELECT RAISE(ABORT, 'A treasury movement must have exactly one account owner'); END");
            DB::unprepared("CREATE TRIGGER treasury_movements_owner_update BEFORE UPDATE OF store_id, management_treasury_id ON treasury_movements
                WHEN (NEW.store_id IS NULL) = (NEW.management_treasury_id IS NULL)
                BEGIN SELECT RAISE(ABORT, 'A treasury movement must have exactly one account owner'); END");
        } else {
            DB::statement('ALTER TABLE treasury_movements ADD CONSTRAINT treasury_movements_owner_check CHECK ((store_id IS NOT NULL AND management_treasury_id IS NULL) OR (store_id IS NULL AND management_treasury_id IS NOT NULL))');
        }

        Schema::create('treasury_withdrawals', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('source_store_id')->constrained('stores')->restrictOnDelete();
            $table->foreignId('management_treasury_id')->constrained('management_treasuries')->restrictOnDelete();
            $table->foreignId('withdrawn_by_user_id')->constrained('users')->restrictOnDelete();
            $table->foreignId('treasury_cash_count_id')->nullable()->unique()->constrained('treasury_cash_counts')->restrictOnDelete();
            $table->string('reference', 32)->nullable()->unique();
            $table->string('mode', 16);
            $table->decimal('amount', 14, 2);
            $table->decimal('expected_balance', 14, 2);
            $table->decimal('source_balance_before', 14, 2);
            $table->decimal('source_balance_after', 14, 2);
            $table->decimal('management_balance_before', 14, 2);
            $table->decimal('management_balance_after', 14, 2);
            $table->string('idempotency_key', 120)->unique();
            $table->string('request_fingerprint', 64);
            $table->text('note')->nullable();
            $table->timestamp('posted_at');
            $table->timestamps();

            $table->index(['source_store_id', 'posted_at']);
            $table->index(['management_treasury_id', 'posted_at']);
        });
    }

    public function down(): void
    {
        if (DB::table('treasury_withdrawals')->exists()
            || DB::table('treasury_movements')->whereNotNull('management_treasury_id')->exists()) {
            throw new RuntimeException('Management treasury data exists; export or resolve it before rolling back this migration.');
        }

        Schema::dropIfExists('treasury_withdrawals');
        if (DB::getDriverName() === 'sqlite') { // SQLite only
            DB::unprepared('DROP TRIGGER IF EXISTS treasury_movements_owner_insert');
            DB::unprepared('DROP TRIGGER IF EXISTS treasury_movements_owner_update');
        } else {
            DB::statement('ALTER TABLE treasury_movements DROP CONSTRAINT treasury_movements_owner_check');
        }

        Schema::table('treasury_movements', function (Blueprint $table): void {
            $table->dropForeign(['management_treasury_id']);
            $table->dropColumn('management_treasury_id');
            $table->unsignedBigInteger('store_id')->nullable(false)->change();
        });

        Schema::dropIfExists('management_treasuries');
    }
};
