<?php

namespace Database\Seeders;

use App\Models\Store;
use App\Models\User;
use App\Services\backoffice\ExpensesVendorsService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/**
 * Creates cross-store ledger rows only for the isolated Admin-panel E2E stack.
 */
class E2EExpensesVendorsSeeder extends Seeder
{
    public function run(ExpensesVendorsService $service): void
    {
        $firstManager = User::query()->where('email', 'manager1@example.com')->firstOrFail();
        $secondManager = User::query()->where('email', 'manager2@example.com')->firstOrFail();
        $firstStore = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        $secondStore = Store::query()->where('name', 'Damascene Art Coast')->firstOrFail();

        $firstInvoice = $service->createVendorInvoice($firstStore, $firstManager, [
            'request_key' => (string) Str::uuid(),
            'vendor_name' => 'E2E Cedar Supplier',
            'total_amount' => '1000000.00',
            'received_note' => 'E2E delivery note before correction',
        ])['invoice'];

        $service->createVendorPayment($firstStore, $firstInvoice['id'], $firstManager, [
            'request_key' => (string) Str::uuid(),
            'amount' => '300000.00',
            'note' => 'E2E payment before correction',
        ]);
        $service->createVendorNote($firstStore, $firstInvoice['id'], $firstManager, [
            'request_key' => (string) Str::uuid(),
            'body' => 'E2E note before correction',
        ]);
        $service->createExpense($firstStore, $firstManager, [
            'request_key' => (string) Str::uuid(),
            'description' => 'E2E packing before correction',
            'category' => 'supplies',
            'amount' => '85000.00',
        ]);

        $secondInvoice = $service->createVendorInvoice($secondStore, $secondManager, [
            'request_key' => (string) Str::uuid(),
            'vendor_name' => ' E2E   CEDAR SUPPLIER ',
            'total_amount' => '500000.00',
        ])['invoice'];
        $service->createVendorDiscount($secondStore, $secondInvoice['id'], $secondManager, [
            'request_key' => (string) Str::uuid(),
            'amount' => '50000.00',
            'reason' => 'E2E discount before correction',
        ]);
    }
}
