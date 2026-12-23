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
 * Two entries of 60 on an invoice of 100, recorded at the same moment. The service is called directly:
 * a portal request adds a transaction of its own around it, which would hide a check made outside the lock.
 */
class VendorEntriesSqliteTest extends TestCase
{
    use CreatesPortalFixtures;
    use UsesSqliteFile;

    private User $manager;

    private Store $store;

    private int $invoiceId;

    private \PDO $other;

    #[TestWith(['discount'])]
    #[TestWith(['payment'])]
    public function test_nobody_can_add_an_entry_between_the_check_and_the_save(string $kind): void
    {
        $this->invoiceOfOneHundred();
        $refused = null;
        Event::listen(function (QueryExecuted $query) use ($kind, &$refused): void {
            if ($refused === null && str_contains($query->sql, "vendor_invoice_{$kind}s") && ! str_contains($query->sql, 'request_key')) {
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

        $this->assertSame(60.0, $this->recorded($kind));
        $this->assertTrue($refused, 'The other entry was saved between the check and the save.');
    }

    /** A payment has a reason to give, so without one the second is refused only because of the first. */
    #[TestWith(['discount', 'amount'])]
    #[TestWith(['payment', 'note'])]
    public function test_an_entry_that_waited_for_another_one_counts_it(string $kind, string $field): void
    {
        $this->invoiceOfOneHundred();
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
        $this->assertSame(60.0, $this->recorded($kind));
    }

    private function invoiceOfOneHundred(): void
    {
        [$this->manager, , $this->store] = $this->createStoreManagerWithStore();
        $this->invoiceId = app(ExpensesVendorsService::class)->createVendorInvoice($this->store, $this->manager, [
            'request_key' => (string) Str::uuid(), 'vendor_name' => 'Cedar', 'total_amount' => 100,
        ])['invoice']['id'];
        $this->other = new \PDO('sqlite:'.$this->folder.'/store.sqlite');
        $this->other->exec('PRAGMA busy_timeout = 0');
    }

    private function entry(string $kind): void
    {
        $service = app(ExpensesVendorsService::class);
        $entry = ['request_key' => (string) Str::uuid(), 'amount' => 60];
        $kind === 'payment'
            ? $service->createVendorPayment($this->store, $this->invoiceId, $this->manager, $entry)
            : $service->createVendorDiscount($this->store, $this->invoiceId, $this->manager, $entry + ['reason' => 'Ours']);
    }

    private function otherEntry(string $kind): void
    {
        [$column, $value] = $kind === 'payment' ? ['paid_at', now()->toDateTimeString()] : ['reason', 'Theirs'];
        $this->other->prepare("INSERT INTO vendor_invoice_{$kind}s (vendor_invoice_id, recorded_by_user_id, request_key, request_fingerprint, amount, {$column}) VALUES (?, ?, ?, ?, 60, ?)")
            ->execute([$this->invoiceId, $this->manager->id, (string) Str::uuid(), str_repeat('0', 64), $value]);
    }

    private function recorded(string $kind): float
    {
        return (float) DB::table("vendor_invoice_{$kind}s")->where('vendor_invoice_id', $this->invoiceId)->sum('amount');
    }
}
