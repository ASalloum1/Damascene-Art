<?php

namespace Tests\Feature\System;

use App\Models\Store;
use App\Models\User;
use App\Services\backoffice\ExpensesVendorsService;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Database\Events\TransactionRolledBack;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\UsesSqliteFile;
use Tests\TestCase;

/**
 * Two entries of 60 on an invoice of 100, recorded at the same moment. A correction is one of them when it
 * raises a discount of 10 to 60 while someone else records a payment. The service is called directly:
 * a portal request adds a transaction of its own around it, which would hide a check made outside the lock.
 */
class VendorEntriesSqliteTest extends TestCase
{
    use CreatesPortalFixtures;
    use UsesSqliteFile;

    private User $manager;

    private Store $store;

    private int $invoiceId;

    private int $discountId;

    private \PDO $other;

    #[TestWith(['discount'])]
    #[TestWith(['payment'])]
    #[TestWith(['correction'])]
    public function test_nobody_can_add_an_entry_between_the_check_and_the_save(string $kind): void
    {
        $this->invoiceOfOneHundred($kind);
        $refused = null;
        $checked = $kind === 'payment' ? 'vendor_invoice_payments' : 'vendor_invoice_discounts';
        Event::listen(function (QueryExecuted $query) use ($kind, $checked, &$refused): void {
            if ($refused === null && str_contains($query->sql, "\"{$checked}\".\"vendor_invoice_id\" =") && ! str_contains($query->sql, 'request_key')) {
                $refused = false;
                $this->other->exec('BEGIN IMMEDIATE');
                $this->otherEntry($kind);
                try {
                    $this->other->exec('COMMIT');
                } catch (\PDOException) {
                    $refused = true;
                    $this->other->exec('ROLLBACK');
                }
            }
        });

        $this->entry($kind);

        $this->assertSame(60.0, $this->recorded());
        $this->assertTrue($refused, 'The other entry was saved between the check and the save.');
    }

    /** A payment has a reason to give, so without one the second is refused only because of the first. */
    #[TestWith(['discount', 'amount', 0])]
    #[TestWith(['payment', 'note', 0])]
    #[TestWith(['correction', 'amount', 10])]
    public function test_an_entry_that_waited_for_another_one_counts_it(string $kind, string $field, int $before): void
    {
        $this->invoiceOfOneHundred($kind);
        $this->other->exec('BEGIN IMMEDIATE');
        $this->otherEntry($kind);
        $committed = false;
        Event::listen(TransactionRolledBack::class, function () use (&$committed): void {
            if (! $committed) {
                $this->other->exec('COMMIT');
                $committed = true;
            }
        });

        try {
            $this->entry($kind);
            $this->fail('Both entries were saved.');
        } catch (HttpResponseException $refusal) {
            $this->assertSame(422, $refusal->getResponse()->getStatusCode());
            $this->assertSame([$field], array_keys($refusal->getResponse()->getData(true)['errors']));
            $this->assertEquals(40, $refusal->getResponse()->getData(true)['amount_due']);
        }
        $this->assertTrue($committed, 'SQLite did not refuse the first try.');
        $this->assertSame(60.0 + $before, $this->recorded());
    }

    private function invoiceOfOneHundred(string $kind): void
    {
        [$this->manager, , $this->store] = $this->createStoreManagerWithStore();
        $this->invoiceId = app(ExpensesVendorsService::class)->createVendorInvoice($this->store, $this->manager, [
            'request_key' => (string) Str::uuid(), 'vendor_name' => 'Cedar', 'total_amount' => 100,
        ])['invoice']['id'];
        if ($kind === 'correction') {
            $this->discountId = app(ExpensesVendorsService::class)->createVendorDiscount($this->store, $this->invoiceId, $this->manager, [
                'request_key' => (string) Str::uuid(), 'amount' => 10, 'reason' => 'Ours',
            ])['discount']['id'];
        }
        $this->other = new \PDO('sqlite:'.$this->folder.'/store.sqlite');
        $this->other->exec('PRAGMA busy_timeout = 0');
    }

    private function entry(string $kind): void
    {
        $service = app(ExpensesVendorsService::class);
        $entry = ['request_key' => (string) Str::uuid(), 'amount' => 60];
        match ($kind) {
            'payment' => $service->createVendorPayment($this->store, $this->invoiceId, $this->manager, $entry),
            'discount' => $service->createVendorDiscount($this->store, $this->invoiceId, $this->manager, $entry + ['reason' => 'Ours']),
            'correction' => $service->correctVendorDiscount($this->discountId, $this->manager, ['amount' => 60, 'discount_reason' => 'Ours', 'reason' => 'Recount']),
        };
    }

    private function otherEntry(string $kind): void
    {
        [$table, $column, $value] = $kind === 'discount'
            ? ['vendor_invoice_discounts', 'reason', 'Theirs']
            : ['vendor_invoice_payments', 'paid_at', now()->toDateTimeString()];
        $this->other->prepare("INSERT INTO {$table} (vendor_invoice_id, recorded_by_user_id, request_key, request_fingerprint, amount, {$column}) VALUES (?, ?, ?, ?, 60, ?)")
            ->execute([$this->invoiceId, $this->manager->id, (string) Str::uuid(), str_repeat('0', 64), $value]);
    }

    /** Everything the invoice counts against its total. */
    private function recorded(): float
    {
        return (float) DB::table('vendor_invoice_payments')->sum('amount') + (float) DB::table('vendor_invoice_discounts')->sum('amount');
    }
}
