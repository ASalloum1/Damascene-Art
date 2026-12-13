<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Spec #245 (#258): a custom order («طلب مخصص») or wholesale request («طلب جملة»)
 * is one special_orders row with a type and product lines. Legacy single-field rows
 * keep category/variants/description and get no lines; the presenter shows them as
 * one «أخرى» line (App\Support\SpecialOrderPresenter).
 *
 * The decision columns stay empty until #260 fills them (accept with the agreed
 * price, or reject).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('special_orders', function (Blueprint $table) {
            $table->string('type', 20)->default('custom')->after('customer_id')->index();
            $table->decimal('agreed_price', 12, 2)->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->foreignId('decided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->text('decision_reason')->nullable();
        });

        Schema::create('special_order_lines', function (Blueprint $table) {
            $table->id();
            $table->foreignId('special_order_id')->constrained('special_orders')->cascadeOnDelete();
            $table->unsignedSmallInteger('position');
            // Null is «أخرى»: a product the store does not list, described by the customer.
            // A deleted product also leaves null here, so product_name keeps what was asked for.
            $table->foreignId('product_id')->nullable()->constrained('products')->nullOnDelete();
            $table->string('product_name')->nullable();
            $table->unsignedInteger('quantity');
            $table->text('description')->nullable();
            $table->timestamps();

            $table->unique(['special_order_id', 'position']);
        });

        // «مغلق» stays its own end, apart from «مرفوض»; a row without a status is new.
        DB::table('special_orders')->where('status', 'مغلق')->update(['status' => 'closed']);
        DB::table('special_orders')->whereNull('status')->update(['status' => 'new']);
    }

    /**
     * The status rewrites (`مغلق` to `closed`, NULL to `new`) stay: the rewritten rows cannot be
     * told apart from rows that already held `closed` or `new`, which the code before this
     * migration also wrote (BackofficeService through ApiPresenter::normalizeMessageStatus, and
     * the column's `new` default). That code reads `closed` as `مغلق` and `new` as no status,
     * so the rolled-back app shows the same stages.
     */
    public function down(): void
    {
        Schema::dropIfExists('special_order_lines');

        Schema::table('special_orders', function (Blueprint $table) {
            $table->dropConstrainedForeignId('decided_by');
            $table->dropIndex(['type']);
            $table->dropColumn(['type', 'agreed_price', 'decided_at', 'decision_reason']);
        });
    }
};
