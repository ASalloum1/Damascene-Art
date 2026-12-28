<?php

namespace Tests\Feature\System;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Arr;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ExpensesVendorsSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_branch_manager_can_record_an_invoice_payment_once_in_the_store_treasury(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);

        $invoice = $this->postJson('/api/store-manager/vendor-invoices', [
            'request_key' => (string) Str::uuid(),
            'vendor_name' => 'ورشة الياسمين',
            'total_amount' => 1_000_000,
            'received_note' => 'استلمت 20 صندوقاً من أصل 40',
        ])
            ->assertCreated()
            ->assertJsonPath('data.invoice.vendor.name', 'ورشة الياسمين')
            ->assertJsonPath('data.invoice.status', 'open')
            ->assertJsonPath('data.invoice.remaining_amount', 1_000_000);

        $invoiceId = $invoice->json('data.invoice.id');

        $this->getJson('/api/store-manager/expenses-vendors')
            ->assertOk()
            ->assertJsonPath('data.invoices.0.id', $invoiceId)
            ->assertJsonCount(0, 'data.treasury_movements');

        $paymentPayload = [
            'request_key' => (string) Str::uuid(),
            'amount' => 300_000,
            'note' => 'دفعة أولى',
        ];

        $payment = $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/payments", $paymentPayload)
            ->assertCreated()
            ->assertJsonPath('data.payment.amount', 300_000)
            ->assertJsonPath('data.payment.invoice_id', $invoiceId);

        $paymentId = $payment->json('data.payment.id');

        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/payments", $paymentPayload)
            ->assertOk()
            ->assertJsonPath('data.payment.id', $paymentId);

        $this->getJson('/api/store-manager/expenses-vendors')
            ->assertOk()
            ->assertJsonPath('data.invoices.0.id', $invoiceId)
            ->assertJsonPath('data.invoices.0.remaining_amount', 700_000)
            ->assertJsonPath('data.invoices.0.payments.0.id', $paymentId)
            ->assertJsonCount(1, 'data.invoices.0.payments')
            ->assertJsonCount(1, 'data.treasury_movements')
            ->assertJsonPath('data.treasury_movements.0.store_id', $store->id)
            ->assertJsonPath('data.treasury_movements.0.source_type', 'vendor_invoice_payment')
            ->assertJsonPath('data.treasury_movements.0.movement_type', 'vendor_invoice_payment')
            ->assertJsonPath('data.treasury_movements.0.signed_amount', -300_000);
    }

    public function test_branch_manager_can_record_an_expense_as_one_negative_treasury_movement(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);

        $payload = [
            'request_key' => (string) Str::uuid(),
            'description' => 'مواد تغليف وورق حريري',
            'category' => 'supplies',
            'amount' => 85_000,
        ];

        $expense = $this->postJson('/api/store-manager/expenses', $payload)
            ->assertCreated()
            ->assertJsonPath('data.expense.description', 'مواد تغليف وورق حريري')
            ->assertJsonPath('data.expense.amount', 85_000)
            ->assertJsonPath('data.expense.store.id', $store->id);

        $expenseId = $expense->json('data.expense.id');

        $this->postJson('/api/store-manager/expenses', $payload)
            ->assertOk()
            ->assertJsonPath('data.expense.id', $expenseId);

        $this->getJson('/api/store-manager/expenses-vendors')
            ->assertOk()
            ->assertJsonPath('data.expenses.0.id', $expenseId)
            ->assertJsonPath('data.totals.expenses_paid', 85_000)
            ->assertJsonPath('data.totals.cash_out', 85_000)
            ->assertJsonCount(1, 'data.treasury_movements')
            ->assertJsonPath('data.treasury_movements.0.source_type', 'store_expense')
            ->assertJsonPath('data.treasury_movements.0.movement_type', 'store_expense')
            ->assertJsonPath('data.treasury_movements.0.signed_amount', -85_000);
    }

    public function test_the_till_names_an_expense_and_a_vendor_payment_as_the_expenses_page_does(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $invoices = collect(['ورشة الصدف', 'ورشة الياسمين'])->map(fn (string $vendor): array => $this->postJson('/api/store-manager/vendor-invoices', [
            'request_key' => (string) Str::uuid(), 'vendor_name' => $vendor, 'total_amount' => 90,
        ])->assertCreated()->json('data.invoice'));
        // The second invoice gets the first payment, so the two numbers differ.
        $this->postJson("/api/store-manager/vendor-invoices/{$invoices[1]['id']}/payments", ['request_key' => (string) Str::uuid(), 'amount' => 40])->assertCreated();
        $expense = $this->postJson('/api/store-manager/expenses', [
            'request_key' => (string) Str::uuid(), 'description' => 'أكياس تغليف', 'category' => 'supplies', 'amount' => 15,
        ])->assertCreated()->json('data.expense');

        $movements = collect($this->getJson('/api/store-manager/dashboard')->assertOk()->json('data.workbench.site.movements'));

        $this->assertSame([$invoices[1]['invoice_number'], $expense['expense_number']], $movements->pluck('reference')->all());
        $this->assertSame(['ورشة الياسمين', 'أكياس تغليف'], $movements->pluck('detail')->all());
    }

    public function test_invoice_balance_status_and_later_payment_remain_separate_from_manual_close(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);

        $invoice = $this->postJson('/api/store-manager/vendor-invoices', [
            'request_key' => (string) Str::uuid(),
            'vendor_name' => 'خشب الأرز',
            'total_amount' => 1_000_000,
        ])->assertCreated();
        $invoiceId = $invoice->json('data.invoice.id');

        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/payments", [
            'request_key' => (string) Str::uuid(),
            'amount' => 900_000,
        ])->assertCreated();

        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/discounts", [
            'request_key' => (string) Str::uuid(),
            'amount' => 100_000,
            'reason' => 'خصم قطع معيبة',
        ])
            ->assertCreated()
            ->assertJsonPath('data.discount.amount', 100_000);

        $this->getJson('/api/store-manager/expenses-vendors')
            ->assertOk()
            ->assertJsonPath('data.invoices.0.id', $invoiceId)
            ->assertJsonPath('data.invoices.0.status', 'open')
            ->assertJsonPath('data.invoices.0.paid_amount', 900_000)
            ->assertJsonPath('data.invoices.0.discount_amount', 100_000)
            ->assertJsonPath('data.invoices.0.remaining_amount', 0)
            // The discount lowers what is owed and takes no cash.
            ->assertJsonPath('data.totals.cash_out', 900_000)
            ->assertJsonCount(1, 'data.treasury_movements')
            ->assertJsonPath('data.treasury_movements.0.signed_amount', -900_000);

        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/payments", [
            'request_key' => (string) Str::uuid(),
            'amount' => 25_000,
            'note' => 'إكرامية للتاجر',
        ])->assertCreated();

        $this->getJson('/api/store-manager/expenses-vendors')
            ->assertOk()
            ->assertJsonPath('data.invoices.0.paid_amount', 925_000)
            ->assertJsonPath('data.invoices.0.remaining_amount', 0)
            ->assertJsonPath('data.invoices.0.status', 'open')
            ->assertJsonCount(2, 'data.treasury_movements');

        $this->patchJson("/api/store-manager/vendor-invoices/{$invoiceId}/status", [
            'status' => 'closed',
        ])->assertOk()->assertJsonPath('data.invoice.status', 'closed');

        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/payments", [
            'request_key' => (string) Str::uuid(),
            'amount' => 10_000,
        ])->assertStatus(409);

        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/notes", [
            'request_key' => (string) Str::uuid(),
            'body' => 'وصلت بقية القطع',
        ])->assertStatus(409);

        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/discounts", [
            'request_key' => (string) Str::uuid(),
            'amount' => 10_000,
            'reason' => 'خصم إضافي',
        ])->assertStatus(409);

        $this->patchJson("/api/store-manager/vendor-invoices/{$invoiceId}/status", [
            'status' => 'open',
        ])->assertOk()->assertJsonPath('data.invoice.status', 'open');

        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/notes", [
            'request_key' => (string) Str::uuid(),
            'body' => 'وصلت بقية القطع',
        ])->assertCreated();

        $this->patchJson("/api/store-manager/vendor-invoices/{$invoiceId}/status", [
            'status' => 'on_hold',
        ])->assertStatus(422);

        $this->patchJson("/api/store-manager/vendor-invoices/{$invoiceId}/status", [
            'status' => 'on_hold',
            'hold_reason' => 'بانتظار استكمال الكمية',
        ])->assertOk()->assertJsonPath('data.invoice.hold_reason', 'بانتظار استكمال الكمية');

        $this->getJson('/api/store-manager/expenses-vendors')
            ->assertOk()
            ->assertJsonCount(3, 'data.invoices.0.status_changes')
            ->assertJsonPath('data.invoices.0.status_changes.0.status_before', 'open')
            ->assertJsonPath('data.invoices.0.status_changes.0.status_after', 'closed')
            ->assertJsonPath('data.invoices.0.status_changes.1.status_before', 'closed')
            ->assertJsonPath('data.invoices.0.status_changes.1.status_after', 'open')
            ->assertJsonPath('data.invoices.0.status_changes.1.changed_by_user_id', $manager->id);
    }

    /** A discount lowers what is owed, so it stops there (ADR 0058). */
    public function test_a_discount_stops_at_what_the_invoice_still_owes(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $invoiceId = $this->postJson('/api/store-manager/vendor-invoices', [
            'request_key' => (string) Str::uuid(), 'vendor_name' => 'ورشة الياسمين', 'total_amount' => 1_000,
        ])->assertCreated()->json('data.invoice.id');
        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/payments", [
            'request_key' => (string) Str::uuid(), 'amount' => 899.5,
        ])->assertCreated();
        $discount = fn (float $amount, string $language = 'ar') => $this->postJson(
            "/api/store-manager/vendor-invoices/{$invoiceId}/discounts",
            ['request_key' => (string) Str::uuid(), 'amount' => $amount, 'reason' => 'قطع معيبة'],
            ['Accept-Language' => $language],
        );

        $discount(100.51)->assertUnprocessable()
            ->assertJsonPath('errors.amount.0', 'المتبقي للتاجر $100.50 فقط. أدخل حسماً لا يتجاوزه.')
            ->assertJsonPath('amount_due', 100.5);
        $discount(100.51, 'en')->assertUnprocessable()
            ->assertJsonPath('errors.amount.0', 'Only $100.50 is still due. Enter a discount up to that amount.');
        $this->assertDatabaseCount('vendor_invoice_discounts', 0);

        $settling = ['request_key' => (string) Str::uuid(), 'amount' => 100.5, 'reason' => 'قطع معيبة'];
        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/discounts", $settling)->assertCreated();
        // The same request again is the one already recorded, not a second discount on a settled invoice.
        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/discounts", $settling)->assertOk();
        $this->assertDatabaseCount('vendor_invoice_discounts', 1);

        $discount(0.01)->assertUnprocessable()
            ->assertJsonPath('errors.amount.0', 'لم يبقَ على الفاتورة مبلغ لحسمه. يمكنك تسجيل السبب في ملاحظة.')
            ->assertJsonPath('amount_due', 0);
        $discount(0.01, 'en')->assertUnprocessable()
            ->assertJsonPath('errors.amount.0', 'Nothing is left to discount on this invoice. You can record the reason in a note.');
        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/payments", [
            'request_key' => (string) Str::uuid(), 'amount' => 25, 'note' => 'إكرامية للتاجر',
        ])->assertCreated();
        // Paid above its total: still nothing to discount, and never a negative amount due.
        $discount(0.01)->assertUnprocessable()->assertJsonPath('amount_due', 0);
    }

    /** The extra may be a tip or a typing mistake, so the store writes which one (ADR 0058). */
    public function test_a_payment_above_the_amount_due_needs_a_reason(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $invoiceId = $this->postJson('/api/store-manager/vendor-invoices', [
            'request_key' => (string) Str::uuid(), 'vendor_name' => 'ورشة الياسمين', 'total_amount' => 1_000,
        ])->assertCreated()->json('data.invoice.id');
        $pay = fn (float $amount, ?string $note = null, string $language = 'ar') => $this->postJson(
            "/api/store-manager/vendor-invoices/{$invoiceId}/payments",
            ['request_key' => (string) Str::uuid(), 'amount' => $amount, 'note' => $note],
            ['Accept-Language' => $language],
        );

        $pay(899.5)->assertCreated();
        $pay(100.51)->assertUnprocessable()
            ->assertJsonPath('errors.note.0', 'المبلغ أكبر من المتبقي للتاجر ($100.50). اكتب سبب الزيادة.')
            ->assertJsonPath('amount_due', 100.5);
        $pay(100.51, '   ', 'en')->assertUnprocessable()
            ->assertJsonPath('errors.note.0', 'The amount is above the $100.50 still due. Write the reason for the extra.');
        $this->assertDatabaseCount('vendor_invoice_payments', 1);
        $this->assertDatabaseCount('treasury_movements', 1);

        $pay(100.5)->assertCreated();
        $pay(0.01)->assertUnprocessable()
            ->assertJsonPath('errors.note.0', 'لم يبقَ للتاجر مبلغ مستحق على الفاتورة. اكتب سبب الدفعة.')
            ->assertJsonPath('amount_due', 0);
        $pay(0.01, null, 'en')->assertUnprocessable()
            ->assertJsonPath('errors.note.0', 'Nothing is still due on this invoice. Write the reason for the payment.');

        $tip = ['request_key' => (string) Str::uuid(), 'amount' => 25, 'note' => 'إكرامية للتاجر'];
        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/payments", $tip)->assertCreated();
        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/payments", $tip)->assertOk();
        $this->getJson('/api/store-manager/expenses-vendors')->assertOk()
            ->assertJsonPath('data.invoices.0.paid_amount', 1_025)
            ->assertJsonPath('data.invoices.0.remaining_amount', 0);
        $this->assertDatabaseHas('treasury_movements', ['signed_amount' => '-25.00']);
    }

    public function test_a_payment_corrected_above_the_amount_due_keeps_to_the_reason_of_the_correction(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $invoiceId = $this->postJson('/api/store-manager/vendor-invoices', [
            'request_key' => (string) Str::uuid(), 'vendor_name' => 'ورشة الياسمين', 'total_amount' => 100,
        ])->assertCreated()->json('data.invoice.id');
        $paymentId = $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/payments", [
            'request_key' => (string) Str::uuid(), 'amount' => 100,
        ])->assertCreated()->json('data.payment.id');

        $this->signInPortal($this->createAdmin());
        $this->patchJson("/api/admin/expenses-vendors/vendor-payments/{$paymentId}/correction", [
            'amount' => 130, 'reason' => 'إيصال التاجر',
        ])->assertOk();
        $this->assertDatabaseHas('vendor_invoice_payments', ['id' => $paymentId, 'amount' => 130, 'note' => null]);
    }

    public function test_the_online_manager_is_held_to_what_the_invoice_owes(): void
    {
        $this->signInOnlineManager();
        $invoiceId = $this->postJson('/api/online-manager/vendor-invoices', [
            'request_key' => (string) Str::uuid(), 'vendor_name' => 'ورشة الياسمين', 'total_amount' => 40,
        ])->assertCreated()->json('data.invoice.id');

        $this->postJson("/api/online-manager/vendor-invoices/{$invoiceId}/discounts", [
            'request_key' => (string) Str::uuid(), 'amount' => 41, 'reason' => 'قطع معيبة',
        ])->assertUnprocessable()->assertJsonValidationErrors('amount')->assertJsonPath('amount_due', 40);
        $this->postJson("/api/online-manager/vendor-invoices/{$invoiceId}/payments", [
            'request_key' => (string) Str::uuid(), 'amount' => 41,
        ])->assertUnprocessable()->assertJsonValidationErrors('note')->assertJsonPath('amount_due', 40);
    }

    /** The owner, 2026-12-24: a wrong discount is corrected like a wrong payment, by the Stores Manager only (ADR 0058). */
    public function test_the_stores_manager_corrects_a_discount_and_the_balance_follows(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        [$invoiceId, $discountId] = $this->discountedInvoice(total: 1_000, discount: 300);
        $payment = ['request_key' => (string) Str::uuid(), 'amount' => 600];
        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/payments", $payment)->assertCreated();
        // A payment's correction works on a closed invoice too.
        $this->patchJson("/api/store-manager/vendor-invoices/{$invoiceId}/status", ['status' => 'closed'])->assertOk();
        $recorded = $this->getJson('/api/store-manager/expenses-vendors')->json('data.invoices.0.discounts.0');
        $url = "/api/admin/expenses-vendors/vendor-discounts/{$discountId}/correction";
        $correction = ['amount' => 250.5, 'discount_reason' => 'قطعتان معيبتان', 'reason' => 'سُجّل الحسم على ثلاث قطع'];

        $this->patchJson($url, $correction)->assertForbidden();
        $this->signInOnlineManager();
        $this->patchJson($url, $correction)->assertForbidden();
        $this->assertDatabaseHas('vendor_invoice_discounts', ['id' => $discountId, 'amount' => 300]);

        $this->travelTo(now()->addDays(2));
        $admin = $this->createAdmin();
        $this->signInPortal($admin);
        $this->patchJson($url, $correction)->assertOk()
            ->assertJsonPath('data.discount.amount', 250.5)
            ->assertJsonPath('data.discount.reason', 'قطعتان معيبتان');
        $this->getJson('/api/admin/expenses-vendors')->assertOk()
            ->assertJsonPath('data.invoices.0.discount_amount', 250.5)
            ->assertJsonPath('data.invoices.0.remaining_amount', 149.5)
            ->assertJsonPath('data.vendors.0.outstanding_amount', 149.5)
            ->assertJsonPath('data.totals.vendor_outstanding', 149.5)
            ->assertJsonPath('data.invoices.0.status', 'closed');

        // The branch sees the corrected value, the day the discount was recorded, and who corrected it and why.
        $this->signInPortal($manager);
        $corrected = $this->getJson('/api/store-manager/expenses-vendors')->assertOk()->json('data.invoices.0.discounts.0');
        $this->assertSame($recorded['created_at'], $corrected['created_at']);
        $this->assertEquals(250.5, $corrected['amount']);
        $this->assertEquals([[
            'corrected_by_user_id' => $admin->id,
            'corrected_by_name' => 'Admin User',
            'reason' => 'سُجّل الحسم على ثلاث قطع',
            'amount_before' => 300,
            'amount_after' => 250.5,
            'discount_reason_before' => 'قطع معيبة',
            'discount_reason_after' => 'قطعتان معيبتان',
            'corrected_at' => now()->toIso8601String(),
        ]], array_map(fn (array $entry): array => Arr::except($entry, 'id'), $corrected['corrections']));
        // A discount is not cash: the treasury holds the payment alone.
        $this->assertDatabaseCount('treasury_movements', 1);
    }

    public function test_a_discount_correction_needs_what_a_payment_correction_needs(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        [, $discountId] = $this->discountedInvoice(total: 100, discount: 30);
        $this->signInPortal($this->createAdmin());
        $url = "/api/admin/expenses-vendors/vendor-discounts/{$discountId}/correction";
        $correction = ['amount' => 20, 'discount_reason' => 'قطع معيبة', 'reason' => 'خطأ في الكتابة'];

        foreach (['amount' => 0, 'discount_reason' => '  ', 'reason' => '  '] as $field => $wrong) {
            $this->patchJson($url, [$field => $wrong] + $correction)->assertUnprocessable()->assertJsonValidationErrors($field);
        }
        $this->patchJson('/api/admin/expenses-vendors/vendor-discounts/999999/correction', $correction)->assertNotFound();
        $this->assertDatabaseHas('vendor_invoice_discounts', ['id' => $discountId, 'amount' => 30]);
        $this->assertDatabaseCount('vendor_invoice_discount_corrections', 0);
    }

    public function test_a_corrected_discount_stops_at_what_the_invoice_owes_without_it(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        [$invoiceId, $discountId] = $this->discountedInvoice(total: 1_000, discount: 50);
        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/discounts", [
            'request_key' => (string) Str::uuid(), 'amount' => 100, 'reason' => 'تأخير',
        ])->assertCreated();
        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/payments", [
            'request_key' => (string) Str::uuid(), 'amount' => 699.5,
        ])->assertCreated();
        $admin = $this->createAdmin();
        $correct = fn (float $amount, string $language = 'ar') => $this->patchJson(
            "/api/admin/expenses-vendors/vendor-discounts/{$discountId}/correction",
            ['amount' => $amount, 'discount_reason' => 'قطع معيبة', 'reason' => 'إيصال التاجر'],
            ['Accept-Language' => $language],
        );

        $this->signInPortal($admin);
        $correct(200.51)->assertUnprocessable()
            ->assertJsonPath('errors.amount.0', 'المتبقي للتاجر من دون هذا الحسم $200.50 فقط. أدخل حسماً لا يتجاوزه.')
            ->assertJsonPath('amount_due', 200.5)->assertJsonPath('amount_max', 200.5);
        $correct(200.51, 'en')->assertUnprocessable()
            ->assertJsonPath('errors.amount.0', 'Only $200.50 is due without this discount. Enter a discount up to that amount.');
        $correct(200.5)->assertOk();

        // A tip leaves nothing due without the discount: it can still go down, and never up.
        $this->signInPortal($manager);
        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/payments", [
            'request_key' => (string) Str::uuid(), 'amount' => 500, 'note' => 'إكرامية للتاجر',
        ])->assertCreated();
        $this->signInPortal($admin);
        $correct(200.51)->assertUnprocessable()
            ->assertJsonPath('errors.amount.0', 'لا يمكن رفع هذا الحسم فوق قيمته الحالية ($200.50).')
            ->assertJsonPath('amount_due', 0)->assertJsonPath('amount_max', 200.5);
        $correct(200.51, 'en')->assertUnprocessable()
            ->assertJsonPath('errors.amount.0', 'This discount cannot go above its present $200.50.');
        $correct(200.5)->assertOk();
        $correct(20)->assertOk();
        $correct(20.01)->assertUnprocessable()->assertJsonPath('amount_max', 20);
    }

    /** @return array{int, int} the ids of the invoice and its discount */
    private function discountedInvoice(float $total, float $discount): array
    {
        $invoiceId = $this->postJson('/api/store-manager/vendor-invoices', [
            'request_key' => (string) Str::uuid(), 'vendor_name' => 'ورشة الياسمين', 'total_amount' => $total,
        ])->assertCreated()->json('data.invoice.id');
        $discountId = $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/discounts", [
            'request_key' => (string) Str::uuid(), 'amount' => $discount, 'reason' => 'قطع معيبة',
        ])->assertCreated()->json('data.discount.id');

        return [$invoiceId, $discountId];
    }

    private function signInOnlineManager(): void
    {
        $user = User::query()->create([
            'first_name' => 'Online', 'last_name' => 'Manager', 'email' => 'vendor-online@example.com',
            'password' => 'password123', 'type' => 'online-manager', 'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->firstOrFail()->update(['store_manager_id' => $profile->id]);
        $this->signInPortal($user);
    }

    public function test_admin_reviews_cross_store_ledgers_and_corrects_original_entries_with_audit(): void
    {
        [$firstManager, , $firstStore] = $this->createStoreManagerWithStore('first@example.com', 'باب توما');
        [$secondManager, , $secondStore] = $this->createStoreManagerWithStore('second@example.com', 'الميدان');
        $admin = $this->createAdmin();
        $this->travelTo(now()->setDate(2026, 11, 12)->setTime(9, 30));

        $this->signInPortal($firstManager);
        $invoice = $this->postJson('/api/store-manager/vendor-invoices', [
            'request_key' => (string) Str::uuid(),
            'vendor_name' => 'Oak Timber',
            'total_amount' => 1_000_000,
            'received_note' => 'استلمت نصف البضاعة',
        ])->assertCreated();
        $invoiceId = $invoice->json('data.invoice.id');
        $vendorId = $invoice->json('data.invoice.vendor.id');
        $payment = $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/payments", [
            'request_key' => (string) Str::uuid(),
            'amount' => 300_000,
            'note' => 'دفعة أولى',
        ])->assertCreated();
        $paymentId = $payment->json('data.payment.id');
        $note = $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/notes", [
            'request_key' => (string) Str::uuid(),
            'body' => 'بقي نصف الطلب عند التاجر',
        ])->assertCreated();
        $noteId = $note->json('data.note.id');
        $expense = $this->postJson('/api/store-manager/expenses', [
            'request_key' => (string) Str::uuid(),
            'description' => 'مواد تغليف',
            'category' => 'supplies',
            'amount' => 85_000,
        ])->assertCreated();
        $expenseId = $expense->json('data.expense.id');
        $this->getJson('/api/admin/expenses-vendors')->assertForbidden();
        $firstStoreData = $this->getJson('/api/store-manager/expenses-vendors')->assertOk();

        $this->signInPortal($secondManager);
        $otherInvoice = $this->postJson('/api/store-manager/vendor-invoices', [
            'request_key' => (string) Str::uuid(),
            'vendor_name' => '  OAK   TIMBER  ',
            'total_amount' => 500_000,
        ])->assertCreated();

        $this->assertSame($vendorId, $otherInvoice->json('data.invoice.vendor.id'));
        $this->postJson("/api/store-manager/vendor-invoices/{$invoiceId}/payments", [
            'request_key' => (string) Str::uuid(),
            'amount' => 10_000,
        ])->assertNotFound();
        $this->getJson('/api/store-manager/expenses-vendors')
            ->assertOk()
            ->assertJsonCount(1, 'data.invoices')
            ->assertJsonPath('data.invoices.0.store.id', $secondStore->id);

        $this->signInPortal($firstManager);
        $this->getJson('/api/store-manager/expenses-vendors')
            ->assertOk()
            ->assertJsonCount(1, 'data.invoices')
            ->assertJsonCount(1, 'data.expenses')
            ->assertJsonPath('data.invoices.0.store.id', $firstStore->id)
            ->assertJsonPath('data.invoices.0.store.kind', 'physical')
            ->assertJsonPath('data.expenses.0.store.kind', 'physical')
            ->assertJsonPath('data.stores.0.kind', 'physical');

        $paymentMovement = collect($firstStoreData->json('data.treasury_movements'))
            ->first(fn (array $movement): bool => $movement['source_type'] === 'vendor_invoice_payment' && $movement['source_id'] === $paymentId);
        $expenseMovement = collect($firstStoreData->json('data.treasury_movements'))
            ->first(fn (array $movement): bool => $movement['source_type'] === 'store_expense' && $movement['source_id'] === $expenseId);
        $originalPaymentDate = $paymentMovement['posted_at'];
        $originalExpenseDate = $expenseMovement['posted_at'];
        $originalPaymentCreatedAt = $firstStoreData->json('data.invoices.0.payments.0.created_at');
        $originalPaymentPaidAt = $firstStoreData->json('data.invoices.0.payments.0.paid_at');
        $originalExpenseCreatedAt = $firstStoreData->json('data.expenses.0.created_at');
        $originalExpensePaidAt = $firstStoreData->json('data.expenses.0.paid_at');
        $originalNoteCreatedAt = collect($firstStoreData->json('data.invoices.0.notes'))
            ->firstWhere('id', $noteId)['created_at'];

        $this->travelTo(now()->addDays(2));
        $this->signInPortal($admin);

        $this->getJson('/api/store-manager/expenses-vendors')->assertForbidden();

        $this->getJson('/api/admin/expenses-vendors')
            ->assertOk()
            ->assertJsonCount(2, 'data.invoices')
            ->assertJsonCount(1, 'data.vendors')
            ->assertJsonPath('data.totals.vendor_outstanding', 1_200_000)
            ->assertJsonPath('data.totals.cash_out', 385_000);

        $this->patchJson("/api/admin/expenses-vendors/vendor-payments/{$paymentId}/correction", [
            'amount' => 250_000,
            'note' => 'دفعة مصححة',
            'reason' => 'المبلغ السابق سُجّل بالخطأ',
        ])->assertOk()->assertJsonPath('data.payment.amount', 250_000);

        $this->patchJson("/api/admin/expenses-vendors/vendor-notes/{$noteId}/correction", [
            'body' => 'بقي ربع الطلب عند التاجر',
            'reason' => 'تحديث الكمية بعد العدّ',
        ])->assertOk();

        $this->patchJson("/api/admin/expenses-vendors/expenses/{$expenseId}/correction", [
            'amount' => 80_000,
            'description' => 'مواد تغليف مصححة',
            'category' => 'misc',
            'reason' => 'قُدّر المبلغ الأول بزيادة',
        ])->assertOk();

        $corrected = $this->getJson('/api/admin/expenses-vendors')
            ->assertOk()
            ->assertJsonCount(2, 'data.invoices')
            ->assertJsonCount(1, 'data.expenses')
            ->assertJsonCount(2, 'data.treasury_movements');
        $correctedInvoice = collect($corrected->json('data.invoices'))->firstWhere('id', $invoiceId);
        $correctedPayment = $correctedInvoice['payments'][0];
        $corrected
            ->assertJsonPath('data.expenses.0.amount', 80_000)
            ->assertJsonPath('data.expenses.0.created_at', $originalExpenseCreatedAt)
            ->assertJsonPath('data.expenses.0.paid_at', $originalExpensePaidAt)
            ->assertJsonPath('data.expenses.0.corrections.0.amount_before', 85_000)
            ->assertJsonPath('data.expenses.0.corrections.0.amount_after', 80_000)
            ->assertJsonPath('data.expenses.0.corrections.0.reason', 'قُدّر المبلغ الأول بزيادة')
            ->assertJsonPath('data.expenses.0.corrections.0.corrected_by_user_id', $admin->id)
            ->assertJsonPath('data.expenses.0.corrections.0.corrected_by_name', 'Admin User')
            ->assertJsonPath('data.expenses.0.corrections.0.category_before', 'supplies')
            ->assertJsonPath('data.expenses.0.corrections.0.category_after', 'misc');

        $this->assertEquals(250_000, $correctedInvoice['paid_amount']);
        $this->assertEquals(750_000, $correctedInvoice['remaining_amount']);
        $this->assertSame('دفعة مصححة', $correctedPayment['note']);
        $this->assertSame($originalPaymentCreatedAt, $correctedPayment['created_at']);
        $this->assertSame($originalPaymentPaidAt, $correctedPayment['paid_at']);
        $this->assertEquals(300_000, $correctedPayment['corrections'][0]['amount_before']);
        $this->assertEquals(250_000, $correctedPayment['corrections'][0]['amount_after']);
        $this->assertSame('المبلغ السابق سُجّل بالخطأ', $correctedPayment['corrections'][0]['reason']);
        $this->assertSame($admin->id, $correctedPayment['corrections'][0]['corrected_by_user_id']);
        $this->assertSame('Admin User', $correctedPayment['corrections'][0]['corrected_by_name']);
        $this->assertSame('دفعة أولى', $correctedPayment['corrections'][0]['note_before']);
        $this->assertSame('دفعة مصححة', $correctedPayment['corrections'][0]['note_after']);

        $correctedNotes = $correctedInvoice['notes'];
        $correctedNote = collect($correctedNotes)->firstWhere('id', $noteId);
        $this->assertSame('بقي ربع الطلب عند التاجر', $correctedNote['body']);
        $this->assertSame($originalNoteCreatedAt, $correctedNote['created_at']);
        $this->assertSame('تحديث الكمية بعد العدّ', $correctedNote['corrections'][0]['reason']);
        $this->assertSame($admin->id, $correctedNote['corrections'][0]['corrected_by_user_id']);
        $this->assertSame('Admin User', $correctedNote['corrections'][0]['corrected_by_name']);
        $this->assertSame('بقي نصف الطلب عند التاجر', $correctedNote['corrections'][0]['body_before']);
        $this->assertSame('بقي ربع الطلب عند التاجر', $correctedNote['corrections'][0]['body_after']);

        $correctedMovements = $corrected->json('data.treasury_movements');
        $correctedPaymentMovement = collect($correctedMovements)->firstWhere('id', $paymentMovement['id']);
        $correctedExpenseMovement = collect($correctedMovements)->firstWhere('id', $expenseMovement['id']);
        $this->assertEquals(-250_000, $correctedPaymentMovement['signed_amount']);
        $this->assertSame($originalPaymentDate, $correctedPaymentMovement['posted_at']);
        $this->assertEquals(-80_000, $correctedExpenseMovement['signed_amount']);
        $this->assertSame($originalExpenseDate, $correctedExpenseMovement['posted_at']);

        $this->getJson('/api/admin/expenses-vendors?store_id='.$secondStore->id)
            ->assertOk()
            ->assertJsonCount(1, 'data.invoices')
            ->assertJsonPath('data.invoices.0.store.id', $secondStore->id)
            ->assertJsonPath('data.totals.vendor_outstanding', 500_000);
    }
}
