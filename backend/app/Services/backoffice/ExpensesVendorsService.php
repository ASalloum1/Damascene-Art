<?php

namespace App\Services\backoffice;

use App\Models\Store;
use App\Models\StoreExpense;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Models\Vendor;
use App\Models\VendorInvoice;
use App\Models\VendorInvoiceDiscount;
use App\Models\VendorInvoiceNote;
use App\Models\VendorInvoicePayment;
use Illuminate\Database\QueryException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class ExpensesVendorsService
{
    public function __construct(private readonly CourierExpenseOrder $courierOrder) {}

    /**
     * @return array<string, mixed>
     */
    public function storeLedger(Store $store): array
    {
        $invoices = $this->invoiceQuery($store->id)
            ->orderByDesc('received_at')
            ->orderByDesc('id')
            ->get();
        $expenses = StoreExpense::query()
            ->where('store_id', $store->id)
            ->with($this->expenseRelations())
            ->orderByDesc('paid_at')
            ->orderByDesc('id')
            ->get();
        $movements = TreasuryMovement::query()
            ->where('store_id', $store->id)
            ->whereIn('movement_type', ['store_expense', 'vendor_invoice_payment'])
            ->orderByDesc('posted_at')
            ->orderByDesc('id')
            ->get();
        $outstandingCents = $invoices->sum(fn (VendorInvoice $invoice): int => $this->remainingCents($invoice));
        $paidCents = $invoices->sum(fn (VendorInvoice $invoice): int => $invoice->payments->sum(fn (VendorInvoicePayment $payment): int => $this->toCents($payment->amount)));
        $expensesCents = $expenses->sum(fn (StoreExpense $expense): int => $this->toCents($expense->amount));

        return [
            'stores' => [['id' => $store->id, 'name' => $store->name]],
            'expenses' => $expenses->map(fn (StoreExpense $expense): array => $this->mapExpense($expense))->all(),
            'invoices' => $invoices->map(fn (VendorInvoice $invoice): array => $this->mapInvoice($invoice))->all(),
            'vendors' => $this->mapVendorLedgers($invoices),
            'treasury_movements' => $movements->map(fn (TreasuryMovement $movement): array => $this->mapMovement($movement))->all(),
            'totals' => [
                'vendor_outstanding' => $this->fromCents($outstandingCents),
                'vendor_paid' => $this->fromCents($paidCents),
                'expenses_paid' => $this->fromCents($expensesCents),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function adminLedger(?int $storeId = null): array
    {
        $stores = Store::query()->orderBy('name')->get(['id', 'name']);
        $invoices = VendorInvoice::query()
            ->when($storeId, fn ($query) => $query->where('store_id', $storeId))
            ->with($this->invoiceRelations())
            ->orderByDesc('received_at')
            ->orderByDesc('id')
            ->get();
        $expenses = StoreExpense::query()
            ->when($storeId, fn ($query) => $query->where('store_id', $storeId))
            ->with($this->expenseRelations())
            ->orderByDesc('paid_at')
            ->orderByDesc('id')
            ->get();
        $movements = TreasuryMovement::query()
            ->whereIn('movement_type', ['store_expense', 'vendor_invoice_payment'])
            ->when($storeId, fn ($query) => $query->where('store_id', $storeId))
            ->orderByDesc('posted_at')
            ->orderByDesc('id')
            ->get();
        $outstandingCents = $invoices->sum(fn (VendorInvoice $invoice): int => $this->remainingCents($invoice));
        $paidCents = $invoices->sum(fn (VendorInvoice $invoice): int => $invoice->payments->sum(fn (VendorInvoicePayment $payment): int => $this->toCents($payment->amount)));
        $expensesCents = $expenses->sum(fn (StoreExpense $expense): int => $this->toCents($expense->amount));

        return [
            'stores' => $stores->map(fn (Store $store): array => ['id' => $store->id, 'name' => $store->name])->all(),
            'expenses' => $expenses->map(fn (StoreExpense $expense): array => $this->mapExpense($expense))->all(),
            'invoices' => $invoices->map(fn (VendorInvoice $invoice): array => $this->mapInvoice($invoice))->all(),
            'vendors' => $this->mapVendorLedgers($invoices),
            'treasury_movements' => $movements->map(fn (TreasuryMovement $movement): array => $this->mapMovement($movement))->all(),
            'totals' => [
                'vendor_outstanding' => $this->fromCents($outstandingCents),
                'vendor_paid' => $this->fromCents($paidCents),
                'expenses_paid' => $this->fromCents($expensesCents),
            ],
        ];
    }

    /**
     * @param  array{request_key: string, description: string, category: string, amount: int|float|string, order_number?: ?string}  $data
     * @return array{expense: array<string, mixed>, created: bool}
     */
    public function createExpense(Store $store, User $actor, array $data): array
    {
        $description = trim($data['description']);
        $number = trim($data['order_number'] ?? '');
        $fingerprint = $this->fingerprint([
            'description' => $description,
            'category' => $data['category'],
            'amount' => $this->money($data['amount']),
            ...($number === '' ? [] : ['order_number' => $number]),
        ]);
        $existing = StoreExpense::query()
            ->where('store_id', $store->id)
            ->where('request_key', $data['request_key'])
            ->first();

        if ($existing) {
            $this->assertSameRequest($existing->request_fingerprint, $fingerprint);

            return ['expense' => $this->mapExpense($this->loadExpense($store, $existing->id)), 'created' => false];
        }

        try {
            $expenseId = DB::transaction(function () use ($store, $actor, $data, $description, $fingerprint, $number): int {
                $this->lockStoreForTreasury($store->id);
                $order = $number === '' ? null : $this->courierOrder->resolve($store, $data['category'], $number);
                $paidAt = now();
                $expense = StoreExpense::query()->create([
                    'store_id' => $store->id,
                    'cart_id' => $order?->id,
                    'recorded_by_user_id' => $actor->id,
                    'request_key' => $data['request_key'],
                    'request_fingerprint' => $fingerprint,
                    'description' => $description,
                    'category' => $data['category'],
                    'amount' => $this->money($data['amount']),
                    'paid_at' => $paidAt,
                ]);

                TreasuryMovement::query()->create([
                    'store_id' => $store->id,
                    'movement_type' => 'store_expense',
                    'source_type' => 'store_expense',
                    'source_id' => $expense->id,
                    'signed_amount' => '-'.$this->money($expense->amount),
                    'recorded_by_user_id' => $actor->id,
                    'posted_at' => $paidAt,
                ]);

                return $expense->id;
            }, attempts: 3);
        } catch (QueryException $exception) {
            $existing = StoreExpense::query()
                ->where('store_id', $store->id)
                ->where('request_key', $data['request_key'])
                ->first();

            if (! $existing) {
                throw $exception;
            }

            $this->assertSameRequest($existing->request_fingerprint, $fingerprint);
            $expenseId = $existing->id;

            return ['expense' => $this->mapExpense($this->loadExpense($store, $expenseId)), 'created' => false];
        }

        return ['expense' => $this->mapExpense($this->loadExpense($store, $expenseId)), 'created' => true];
    }

    /**
     * @param  array{request_key: string, vendor_name: string, total_amount: int|float|string, received_note?: ?string}  $data
     * @return array{invoice: array<string, mixed>, created: bool}
     */
    public function createVendorInvoice(Store $store, User $actor, array $data): array
    {
        $vendorName = $this->normalizeVendorName($data['vendor_name']);
        $receivedNote = trim($data['received_note'] ?? '');
        $requestFingerprint = $this->fingerprint([
            'vendor_name' => $vendorName,
            'total_amount' => $this->money($data['total_amount']),
            'received_note' => $receivedNote,
        ]);
        $existing = VendorInvoice::query()
            ->where('store_id', $store->id)
            ->where('request_key', $data['request_key'])
            ->first();

        if ($existing) {
            $this->assertSameRequest($existing->request_fingerprint, $requestFingerprint);

            return ['invoice' => $this->mapInvoice($this->loadInvoice($store, $existing->id)), 'created' => false];
        }

        try {
            $invoiceId = DB::transaction(function () use ($store, $actor, $data, $vendorName, $receivedNote, $requestFingerprint): int {
                $vendor = Vendor::query()->firstOrCreate(
                    ['normalized_name' => $vendorName],
                    ['name' => trim($data['vendor_name'])],
                );
                $invoice = VendorInvoice::query()->create([
                    'store_id' => $store->id,
                    'vendor_id' => $vendor->id,
                    'recorded_by_user_id' => $actor->id,
                    'request_key' => $data['request_key'],
                    'request_fingerprint' => $requestFingerprint,
                    'total_amount' => $this->money($data['total_amount']),
                    'status' => 'open',
                    'received_at' => now(),
                ]);

                if ($receivedNote !== '') {
                    $invoice->notes()->create([
                        'recorded_by_user_id' => $actor->id,
                        'request_key' => $data['request_key'],
                        'request_fingerprint' => $this->fingerprint(['body' => $receivedNote]),
                        'body' => $receivedNote,
                    ]);
                }

                return $invoice->id;
            }, attempts: 3);
        } catch (QueryException $exception) {
            $existing = VendorInvoice::query()
                ->where('store_id', $store->id)
                ->where('request_key', $data['request_key'])
                ->first();

            if (! $existing) {
                throw $exception;
            }

            $this->assertSameRequest($existing->request_fingerprint, $requestFingerprint);
            $invoiceId = $existing->id;

            return ['invoice' => $this->mapInvoice($this->loadInvoice($store, $invoiceId)), 'created' => false];
        }

        return ['invoice' => $this->mapInvoice($this->loadInvoice($store, $invoiceId)), 'created' => true];
    }

    /**
     * @param  array{request_key: string, amount: int|float|string, note?: ?string}  $data
     * @return array{payment: array<string, mixed>, created: bool}
     */
    public function createVendorPayment(Store $store, int $invoiceId, User $actor, array $data): array
    {
        $note = trim($data['note'] ?? '');
        $requestFingerprint = $this->fingerprint([
            'amount' => $this->money($data['amount']),
            'note' => $note,
        ]);

        try {
            $result = DB::transaction(function () use ($store, $invoiceId, $actor, $data, $note, $requestFingerprint): array {
                $this->lockStoreForTreasury($store->id);
                $invoice = VendorInvoice::query()
                    ->where('store_id', $store->id)
                    ->whereKey($invoiceId)
                    ->lockForUpdate()
                    ->firstOrFail();
                $existing = $invoice->payments()->where('request_key', $data['request_key'])->first();

                if ($existing) {
                    $this->assertSameRequest($existing->request_fingerprint, $requestFingerprint);

                    return ['payment_id' => $existing->id, 'created' => false];
                }

                if ($invoice->status === 'closed') {
                    throw new HttpException(409, 'Reopen the invoice before adding a payment.');
                }

                $paidAt = now();
                $payment = $invoice->payments()->create([
                    'recorded_by_user_id' => $actor->id,
                    'request_key' => $data['request_key'],
                    'request_fingerprint' => $requestFingerprint,
                    'amount' => $this->money($data['amount']),
                    'note' => $note === '' ? null : $note,
                    'paid_at' => $paidAt,
                ]);

                TreasuryMovement::query()->create([
                    'store_id' => $store->id,
                    'movement_type' => 'vendor_invoice_payment',
                    'source_type' => 'vendor_invoice_payment',
                    'source_id' => $payment->id,
                    'signed_amount' => '-'.$this->money($payment->amount),
                    'recorded_by_user_id' => $actor->id,
                    'posted_at' => $paidAt,
                ]);

                return ['payment_id' => $payment->id, 'created' => true];
            }, attempts: 3);
        } catch (QueryException $exception) {
            $existing = VendorInvoicePayment::query()
                ->where('vendor_invoice_id', $invoiceId)
                ->where('request_key', $data['request_key'])
                ->first();

            if (! $existing) {
                throw $exception;
            }

            $this->assertSameRequest($existing->request_fingerprint, $requestFingerprint);
            $result = ['payment_id' => $existing->id, 'created' => false];
        }

        $payment = VendorInvoicePayment::query()->with('invoice')->findOrFail($result['payment_id']);

        return [
            'payment' => $this->mapPayment($payment),
            'created' => $result['created'],
        ];
    }

    /**
     * @param  array{request_key: string, body: string}  $data
     * @return array{note: array<string, mixed>, created: bool}
     */
    public function createVendorNote(Store $store, int $invoiceId, User $actor, array $data): array
    {
        $body = trim($data['body']);
        $fingerprint = $this->fingerprint(['body' => $body]);

        try {
            $result = DB::transaction(function () use ($store, $invoiceId, $actor, $data, $body, $fingerprint): array {
                $invoice = VendorInvoice::query()
                    ->where('store_id', $store->id)
                    ->whereKey($invoiceId)
                    ->lockForUpdate()
                    ->firstOrFail();
                $existing = $invoice->notes()->where('request_key', $data['request_key'])->first();

                if ($existing) {
                    $this->assertSameRequest($existing->request_fingerprint, $fingerprint);

                    return ['note_id' => $existing->id, 'created' => false];
                }

                if ($invoice->status === 'closed') {
                    throw new HttpException(409, 'Reopen the invoice before adding a note.');
                }

                $note = $invoice->notes()->create([
                    'recorded_by_user_id' => $actor->id,
                    'request_key' => $data['request_key'],
                    'request_fingerprint' => $fingerprint,
                    'body' => $body,
                ]);

                return ['note_id' => $note->id, 'created' => true];
            }, attempts: 3);
        } catch (QueryException $exception) {
            $existing = VendorInvoiceNote::query()
                ->where('vendor_invoice_id', $invoiceId)
                ->where('request_key', $data['request_key'])
                ->first();

            if (! $existing) {
                throw $exception;
            }

            $this->assertSameRequest($existing->request_fingerprint, $fingerprint);
            $result = ['note_id' => $existing->id, 'created' => false];
        }

        $note = VendorInvoiceNote::query()->findOrFail($result['note_id']);

        return ['note' => $this->mapNote($note), 'created' => $result['created']];
    }

    /**
     * @param  array{request_key: string, amount: int|float|string, reason: string}  $data
     * @return array{discount: array<string, mixed>, created: bool}
     */
    public function createVendorDiscount(Store $store, int $invoiceId, User $actor, array $data): array
    {
        $reason = trim($data['reason']);
        $fingerprint = $this->fingerprint([
            'amount' => $this->money($data['amount']),
            'reason' => $reason,
        ]);

        try {
            $result = DB::transaction(function () use ($store, $invoiceId, $actor, $data, $reason, $fingerprint): array {
                $invoice = VendorInvoice::query()
                    ->where('store_id', $store->id)
                    ->whereKey($invoiceId)
                    ->lockForUpdate()
                    ->firstOrFail();
                $existing = $invoice->discounts()->where('request_key', $data['request_key'])->first();

                if ($existing) {
                    $this->assertSameRequest($existing->request_fingerprint, $fingerprint);

                    return ['discount_id' => $existing->id, 'created' => false];
                }

                if ($invoice->status === 'closed') {
                    throw new HttpException(409, 'Reopen the invoice before adding a discount.');
                }

                $discount = $invoice->discounts()->create([
                    'recorded_by_user_id' => $actor->id,
                    'request_key' => $data['request_key'],
                    'request_fingerprint' => $fingerprint,
                    'amount' => $this->money($data['amount']),
                    'reason' => $reason,
                ]);

                return ['discount_id' => $discount->id, 'created' => true];
            }, attempts: 3);
        } catch (QueryException $exception) {
            $existing = VendorInvoiceDiscount::query()
                ->where('vendor_invoice_id', $invoiceId)
                ->where('request_key', $data['request_key'])
                ->first();

            if (! $existing) {
                throw $exception;
            }

            $this->assertSameRequest($existing->request_fingerprint, $fingerprint);
            $result = ['discount_id' => $existing->id, 'created' => false];
        }

        $discount = VendorInvoiceDiscount::query()->findOrFail($result['discount_id']);

        return ['discount' => $this->mapDiscount($discount), 'created' => $result['created']];
    }

    /**
     * @param  array{status: string, hold_reason?: ?string}  $data
     * @return array<string, mixed>
     */
    public function updateInvoiceStatus(Store $store, int $invoiceId, User $actor, array $data): array
    {
        return DB::transaction(function () use ($store, $invoiceId, $actor, $data): array {
            $invoice = VendorInvoice::query()
                ->where('store_id', $store->id)
                ->whereKey($invoiceId)
                ->lockForUpdate()
                ->firstOrFail();
            $holdReason = $data['status'] === 'on_hold' ? trim($data['hold_reason'] ?? '') : null;
            $statusChanged = $invoice->status !== $data['status'] || $invoice->hold_reason !== $holdReason;

            if ($statusChanged) {
                $changedAt = now();
                $statusBefore = $invoice->status;
                $holdReasonBefore = $invoice->hold_reason;
                $invoice->update([
                    'status' => $data['status'],
                    'hold_reason' => $holdReason,
                ]);
                $invoice->statusChanges()->create([
                    'changed_by_user_id' => $actor->id,
                    'status_before' => $statusBefore,
                    'status_after' => $data['status'],
                    'hold_reason_before' => $holdReasonBefore,
                    'hold_reason_after' => $holdReason,
                    'changed_at' => $changedAt,
                    'created_at' => $changedAt,
                ]);
            }

            return $this->mapInvoice($this->loadInvoice($store, $invoice->id));
        }, attempts: 3);
    }

    /**
     * @param  array{amount: int|float|string, description: string, category: string, reason: string}  $data
     * @return array<string, mixed>
     */
    public function correctExpense(int $expenseId, User $actor, array $data): array
    {
        $reason = trim($data['reason']);

        if ($reason === '') {
            throw new HttpException(422, 'A correction reason is required.');
        }

        $storeId = StoreExpense::query()->whereKey($expenseId)->value('store_id');

        if ($storeId === null) {
            throw new HttpException(404, 'Store expense not found.');
        }

        $storeId = (int) $storeId;
        DB::transaction(function () use ($storeId, $expenseId, $actor, $data, $reason): void {
            $this->lockStoreForTreasury($storeId);
            $expense = StoreExpense::query()
                ->where('store_id', $storeId)
                ->whereKey($expenseId)
                ->lockForUpdate()
                ->firstOrFail();
            if ($expense->cart_id !== null && $data['category'] !== 'transport') {
                throw ValidationException::withMessages([
                    'category' => request()->getPreferredLanguage(['ar', 'en']) === 'en'
                        ? 'A courier fee linked to a refused order must stay in Transport.'
                        : 'يجب أن تبقى أجرة المندوب المرتبطة بطلب مرفوض ضمن تصنيف النقل.',
                ]);
            }
            $beforeAmount = $this->money($expense->amount);
            $beforeDescription = $expense->description;
            $beforeCategory = $expense->category;
            $afterAmount = $this->money($data['amount']);
            $correctedAt = now();

            $expense->update([
                'description' => trim($data['description']),
                'category' => $data['category'],
                'amount' => $afterAmount,
            ]);
            $expense->corrections()->create([
                'corrected_by_user_id' => $actor->id,
                'reason' => $reason,
                'description_before' => $beforeDescription,
                'description_after' => trim($data['description']),
                'category_before' => $beforeCategory,
                'category_after' => $data['category'],
                'amount_before' => $beforeAmount,
                'amount_after' => $afterAmount,
                'corrected_at' => $correctedAt,
                'created_at' => $correctedAt,
            ]);

            $movement = TreasuryMovement::query()
                ->where('store_id', $expense->store_id)
                ->where('source_type', 'store_expense')
                ->where('source_id', $expense->id)
                ->lockForUpdate()
                ->firstOrFail();
            $movement->update(['signed_amount' => '-'.$afterAmount]);
        }, attempts: 3);

        $expense = StoreExpense::query()
            ->with($this->expenseRelations())
            ->findOrFail($expenseId);

        return $this->mapExpense($expense);
    }

    /**
     * @param  array{amount: int|float|string, note?: ?string, reason: string}  $data
     * @return array<string, mixed>
     */
    public function correctVendorPayment(int $paymentId, User $actor, array $data): array
    {
        $reason = trim($data['reason']);
        $note = trim($data['note'] ?? '');

        if ($reason === '') {
            throw new HttpException(422, 'A correction reason is required.');
        }

        $invoiceId = VendorInvoicePayment::query()->whereKey($paymentId)->value('vendor_invoice_id');
        $storeId = $invoiceId === null ? null : VendorInvoice::query()->whereKey($invoiceId)->value('store_id');

        if ($invoiceId === null || $storeId === null) {
            throw new HttpException(404, 'Vendor payment not found.');
        }

        $invoiceId = (int) $invoiceId;
        $storeId = (int) $storeId;
        DB::transaction(function () use ($storeId, $invoiceId, $paymentId, $actor, $data, $reason, $note): void {
            $this->lockStoreForTreasury($storeId);
            $invoice = VendorInvoice::query()
                ->where('store_id', $storeId)
                ->whereKey($invoiceId)
                ->lockForUpdate()
                ->firstOrFail();
            $payment = $invoice->payments()->whereKey($paymentId)->lockForUpdate()->firstOrFail();
            $beforeAmount = $this->money($payment->amount);
            $beforeNote = $payment->note;
            $afterAmount = $this->money($data['amount']);
            $afterNote = $note === '' ? null : $note;
            $correctedAt = now();

            $payment->update(['amount' => $afterAmount, 'note' => $afterNote]);
            $payment->corrections()->create([
                'corrected_by_user_id' => $actor->id,
                'reason' => $reason,
                'amount_before' => $beforeAmount,
                'amount_after' => $afterAmount,
                'note_before' => $beforeNote,
                'note_after' => $afterNote,
                'corrected_at' => $correctedAt,
                'created_at' => $correctedAt,
            ]);

            $movement = TreasuryMovement::query()
                ->where('store_id', $invoice->store_id)
                ->where('source_type', 'vendor_invoice_payment')
                ->where('source_id', $payment->id)
                ->lockForUpdate()
                ->firstOrFail();
            $movement->update(['signed_amount' => '-'.$afterAmount]);
        }, attempts: 3);

        $payment = VendorInvoicePayment::query()
            ->with(['corrections' => fn ($query) => $query->with('correctedBy:id,first_name,last_name,email')->orderBy('id')])
            ->findOrFail($paymentId);

        return $this->mapPayment($payment);
    }

    /**
     * @param  array{body: string, reason: string}  $data
     * @return array<string, mixed>
     */
    public function correctVendorNote(int $noteId, User $actor, array $data): array
    {
        $reason = trim($data['reason']);
        $body = trim($data['body']);

        if ($reason === '') {
            throw new HttpException(422, 'A correction reason is required.');
        }

        DB::transaction(function () use ($noteId, $actor, $reason, $body): void {
            $note = VendorInvoiceNote::query()->lockForUpdate()->findOrFail($noteId);
            $beforeBody = $note->body;
            $correctedAt = now();

            $note->update(['body' => $body]);
            $note->corrections()->create([
                'corrected_by_user_id' => $actor->id,
                'reason' => $reason,
                'body_before' => $beforeBody,
                'body_after' => $body,
                'corrected_at' => $correctedAt,
                'created_at' => $correctedAt,
            ]);
        }, attempts: 3);

        $note = VendorInvoiceNote::query()
            ->with(['corrections' => fn ($query) => $query->with('correctedBy:id,first_name,last_name,email')->orderBy('id')])
            ->findOrFail($noteId);

        return $this->mapNote($note);
    }

    private function invoiceQuery(int $storeId)
    {
        return VendorInvoice::query()
            ->where('store_id', $storeId)
            ->with($this->invoiceRelations());
    }

    /** @return array<string, mixed> */
    private function invoiceRelations(): array
    {
        return [
            'store:id,name',
            'vendor:id,name',
            'payments' => fn ($query) => $query->with(['corrections' => fn ($corrections) => $corrections->with('correctedBy:id,first_name,last_name,email')->orderBy('id')])->orderByDesc('paid_at')->orderByDesc('id'),
            'notes' => fn ($query) => $query->with(['corrections' => fn ($corrections) => $corrections->with('correctedBy:id,first_name,last_name,email')->orderBy('id')])->orderBy('id'),
            'discounts' => fn ($query) => $query->orderBy('id'),
            'statusChanges' => fn ($query) => $query->orderBy('id'),
        ];
    }

    private function lockStoreForTreasury(int $storeId): Store
    {
        return Store::query()->whereKey($storeId)->lockForUpdate()->firstOrFail();
    }

    /** @param Collection<int, VendorInvoice> $invoices
     * @return array<int, array<string, mixed>>
     */
    private function mapVendorLedgers(Collection $invoices): array
    {
        return $invoices
            ->groupBy('vendor_id')
            ->map(function (Collection $vendorInvoices): array {
                /** @var VendorInvoice $firstInvoice */
                $firstInvoice = $vendorInvoices->first();

                return [
                    'id' => $firstInvoice->vendor->id,
                    'name' => $firstInvoice->vendor->name,
                    'invoice_count' => $vendorInvoices->count(),
                    'outstanding_amount' => $this->fromCents($vendorInvoices->sum(fn (VendorInvoice $invoice): int => $this->remainingCents($invoice))),
                    'paid_amount' => $this->fromCents($vendorInvoices->sum(fn (VendorInvoice $invoice): int => $invoice->payments->sum(fn (VendorInvoicePayment $payment): int => $this->toCents($payment->amount)))),
                    'store_ids' => $vendorInvoices->pluck('store_id')->unique()->values()->all(),
                ];
            })
            ->values()
            ->all();
    }

    private function loadInvoice(Store $store, int $invoiceId): VendorInvoice
    {
        return $this->invoiceQuery($store->id)->findOrFail($invoiceId);
    }

    private function loadExpense(Store $store, int $expenseId): StoreExpense
    {
        return StoreExpense::query()->where('store_id', $store->id)->with($this->expenseRelations())->findOrFail($expenseId);
    }

    private function expenseRelations(): array
    {
        return [
            'store:id,name', 'order:id,order_number,placed_at,created_at',
            'corrections' => fn ($query) => $query->with('correctedBy:id,first_name,last_name,email')->orderBy('id'),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function mapInvoice(VendorInvoice $invoice): array
    {
        $paidCents = $invoice->payments->sum(fn (VendorInvoicePayment $payment): int => $this->toCents($payment->amount));
        $discountCents = $invoice->discounts->sum(fn ($discount): int => $this->toCents($discount->amount));

        return [
            'id' => $invoice->id,
            'invoice_number' => 'F-'.str_pad((string) $invoice->id, 6, '0', STR_PAD_LEFT),
            'store' => ['id' => $invoice->store->id, 'name' => $invoice->store->name],
            'vendor' => ['id' => $invoice->vendor->id, 'name' => $invoice->vendor->name],
            'total_amount' => (float) $invoice->total_amount,
            'paid_amount' => $this->fromCents($paidCents),
            'discount_amount' => $this->fromCents($discountCents),
            'remaining_amount' => $this->fromCents(max(0, $this->toCents($invoice->total_amount) - $paidCents - $discountCents)),
            'status' => $invoice->status,
            'hold_reason' => $invoice->hold_reason,
            'status_changes' => $invoice->statusChanges->map(fn ($change): array => [
                'id' => $change->id,
                'changed_by_user_id' => $change->changed_by_user_id,
                'status_before' => $change->status_before,
                'status_after' => $change->status_after,
                'hold_reason_before' => $change->hold_reason_before,
                'hold_reason_after' => $change->hold_reason_after,
                'changed_at' => $change->changed_at?->toIso8601String(),
            ])->all(),
            'received_at' => $invoice->received_at?->toIso8601String(),
            'created_at' => $invoice->created_at?->toIso8601String(),
            'payments' => $invoice->payments->map(fn (VendorInvoicePayment $payment): array => $this->mapPayment($payment))->all(),
            'notes' => $invoice->notes->map(fn (VendorInvoiceNote $note): array => $this->mapNote($note))->all(),
            'discounts' => $invoice->discounts->map(fn ($discount): array => [
                'id' => $discount->id,
                'amount' => (float) $discount->amount,
                'reason' => $discount->reason,
                'created_at' => $discount->created_at?->toIso8601String(),
            ])->all(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function mapPayment(VendorInvoicePayment $payment): array
    {
        return [
            'id' => $payment->id,
            'invoice_id' => $payment->vendor_invoice_id,
            'amount' => (float) $payment->amount,
            'note' => $payment->note,
            'paid_at' => $payment->paid_at?->toIso8601String(),
            'created_at' => $payment->created_at?->toIso8601String(),
            'corrections' => $payment->corrections->map(fn ($correction): array => [
                'id' => $correction->id,
                'corrected_by_user_id' => $correction->corrected_by_user_id,
                'corrected_by_name' => $this->correctedByName($correction->correctedBy),
                'reason' => $correction->reason,
                'amount_before' => (float) $correction->amount_before,
                'amount_after' => (float) $correction->amount_after,
                'note_before' => $correction->note_before,
                'note_after' => $correction->note_after,
                'corrected_at' => $correction->corrected_at?->toIso8601String(),
            ])->all(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function mapExpense(StoreExpense $expense): array
    {
        return [
            'id' => $expense->id,
            'expense_number' => 'M-'.str_pad((string) $expense->id, 6, '0', STR_PAD_LEFT),
            'order_number' => $expense->orderNumber(),
            'store' => ['id' => $expense->store->id, 'name' => $expense->store->name],
            'description' => $expense->description,
            'category' => $expense->category,
            'amount' => (float) $expense->amount,
            'paid_at' => $expense->paid_at?->toIso8601String(),
            'created_at' => $expense->created_at?->toIso8601String(),
            'corrections' => $expense->corrections->map(fn ($correction): array => [
                'id' => $correction->id,
                'corrected_by_user_id' => $correction->corrected_by_user_id,
                'corrected_by_name' => $this->correctedByName($correction->correctedBy),
                'reason' => $correction->reason,
                'description_before' => $correction->description_before,
                'description_after' => $correction->description_after,
                'category_before' => $correction->category_before,
                'category_after' => $correction->category_after,
                'amount_before' => (float) $correction->amount_before,
                'amount_after' => (float) $correction->amount_after,
                'corrected_at' => $correction->corrected_at?->toIso8601String(),
            ])->all(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function mapNote(VendorInvoiceNote $note): array
    {
        return [
            'id' => $note->id,
            'body' => $note->body,
            'created_at' => $note->created_at?->toIso8601String(),
            'corrections' => $note->corrections->map(fn ($correction): array => [
                'id' => $correction->id,
                'corrected_by_user_id' => $correction->corrected_by_user_id,
                'corrected_by_name' => $this->correctedByName($correction->correctedBy),
                'reason' => $correction->reason,
                'body_before' => $correction->body_before,
                'body_after' => $correction->body_after,
                'corrected_at' => $correction->corrected_at?->toIso8601String(),
            ])->all(),
        ];
    }

    private function correctedByName(?User $user): ?string
    {
        if (! $user) {
            return null;
        }

        $name = trim($user->first_name.' '.$user->last_name);

        return $name !== '' ? $name : $user->email;
    }

    /** @return array<string, mixed> */
    private function mapDiscount(VendorInvoiceDiscount $discount): array
    {
        return [
            'id' => $discount->id,
            'amount' => (float) $discount->amount,
            'reason' => $discount->reason,
            'created_at' => $discount->created_at?->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function mapMovement(TreasuryMovement $movement): array
    {
        return [
            'id' => $movement->id,
            'store_id' => $movement->store_id,
            'movement_type' => $movement->movement_type,
            'source_type' => $movement->source_type,
            'source_id' => $movement->source_id,
            'signed_amount' => (float) $movement->signed_amount,
            'recorded_by_user_id' => $movement->recorded_by_user_id,
            'posted_at' => $movement->posted_at?->toIso8601String(),
        ];
    }

    private function remainingCents(VendorInvoice $invoice): int
    {
        $paidCents = $invoice->payments->sum(fn (VendorInvoicePayment $payment): int => $this->toCents($payment->amount));
        $discountCents = $invoice->discounts->sum(fn ($discount): int => $this->toCents($discount->amount));

        return max(0, $this->toCents($invoice->total_amount) - $paidCents - $discountCents);
    }

    private function normalizeVendorName(string $name): string
    {
        $normalized = preg_replace('/\s+/u', ' ', trim($name));

        return mb_strtolower($normalized ?? trim($name), 'UTF-8');
    }

    /** @param array<string, int|float|string|null> $payload */
    private function fingerprint(array $payload): string
    {
        return hash('sha256', json_encode($payload, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE));
    }

    private function assertSameRequest(string $storedFingerprint, string $requestFingerprint): void
    {
        if (! hash_equals($storedFingerprint, $requestFingerprint)) {
            throw new HttpException(409, 'The request key was already used for different data.');
        }
    }

    private function money(mixed $amount): string
    {
        return number_format(round((float) $amount, 2), 2, '.', '');
    }

    private function toCents(mixed $amount): int
    {
        return (int) round((float) $amount * 100);
    }

    private function fromCents(int $amount): float
    {
        return round($amount / 100, 2);
    }
}
