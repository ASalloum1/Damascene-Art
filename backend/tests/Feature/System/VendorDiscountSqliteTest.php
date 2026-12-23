<?php

namespace Tests\Feature\System;

use App\Models\Store;
use App\Models\User;
use App\Models\VendorInvoice;
use App\Services\backoffice\ExpensesVendorsService;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Database\Events\TransactionRolledBack;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\UsesSqliteFile;
use Tests\TestCase;

/**
 * Two discounts of 60 on an invoice of 100, recorded at the same moment. The service is called directly:
 * a portal request adds a transaction of its own around it, which would hide a check made outside the lock.
 */
class VendorDiscountSqliteTest extends TestCase
{
    use CreatesPortalFixtures;
    use UsesSqliteFile;

    private User $manager;

    private Store $store;

    private int $invoiceId;

    private \PDO $other;

    public function test_nobody_can_add_a_discount_between_the_check_and_the_save(): void
    {
        $this->invoiceOfOneHundred();
        $refused = null;
        Event::listen(function (QueryExecuted $query) use (&$refused): void {
            if ($refused === null && str_contains($query->sql, 'vendor_invoice_discounts') && ! str_contains($query->sql, 'request_key')) {
                $refused = false;
                $this->other->exec('BEGIN IMMEDIATE');
                $this->otherDiscount();
                try {
                    $this->other->exec('COMMIT');
                } catch (\PDOException) {
                    $refused = true;
                    $this->other->exec('ROLLBACK');
                }
            }
        });

        $this->discount();

        $this->assertSame(60.0, $this->discounted());
        $this->assertTrue($refused, 'The other discount was saved between the check and the save.');
    }

    public function test_a_discount_that_waited_for_another_one_counts_it(): void
    {
        $this->invoiceOfOneHundred();
        $this->other->exec('BEGIN IMMEDIATE');
        $this->otherDiscount();
        $committed = false;
        Event::listen(TransactionRolledBack::class, function () use (&$committed): void {
            if (! $committed) {
                $this->other->exec('COMMIT');
                $committed = true;
            }
        });

        try {
            $this->discount();
            $this->fail('Both discounts were saved.');
        } catch (HttpResponseException $refusal) {
            $this->assertSame(422, $refusal->getResponse()->getStatusCode());
            $this->assertEquals(40, $refusal->getResponse()->getData(true)['amount_due']);
        }
        $this->assertTrue($committed, 'SQLite did not refuse the first try.');
        $this->assertSame(60.0, $this->discounted());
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

    private function discount(): void
    {
        app(ExpensesVendorsService::class)->createVendorDiscount($this->store, $this->invoiceId, $this->manager, [
            'request_key' => (string) Str::uuid(), 'amount' => 60, 'reason' => 'Ours',
        ]);
    }

    private function otherDiscount(): void
    {
        $this->other->prepare('INSERT INTO vendor_invoice_discounts (vendor_invoice_id, recorded_by_user_id, request_key, request_fingerprint, amount, reason) VALUES (?, ?, ?, ?, 60, ?)')
            ->execute([$this->invoiceId, $this->manager->id, (string) Str::uuid(), str_repeat('0', 64), 'Theirs']);
    }

    private function discounted(): float
    {
        return (float) VendorInvoice::query()->findOrFail($this->invoiceId)->discounts()->sum('amount');
    }
}
