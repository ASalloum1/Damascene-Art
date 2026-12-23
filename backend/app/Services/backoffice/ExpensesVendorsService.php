<?php

namespace App\Services\backoffice;

use App\Models\Cart;
use App\Models\OrderRefusal;
use App\Models\Store;
use App\Models\StoreExpense;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Models\Vendor;
use App\Models\VendorInvoice;
use App\Models\VendorInvoiceDiscount;
use App\Models\VendorInvoiceNote;
use App\Models\VendorInvoicePayment;
use App\Support\ApiPresenter;
use App\Support\StaffText;
use DateTimeInterface;
use Illuminate\Database\QueryException;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class ExpensesVendorsService
{
    /**
     * @return array<string, mixed>
     */
    public function storeLedger(Store $store): array
    {
        $invoices = $this->invoiceQuery($store->id)
            ->orderByDesc('received_at')
            ->orderByDesc('id')
            ->get();
        $expenses = StoreExpense::active()
            ->where('store_id', $store->id)
            ->with($this->expenseRelations())
            ->orderByDesc('paid_at')
            ->orderByDesc('id')
            ->get();
        $movements = $this->ledgerMovements($expenses, $store->id);
        $outstandingCents = $invoices->sum(fn (VendorInvoice $invoice): int => $this->remainingCents($invoice));
        $paidCents = $invoices->sum(fn (VendorInvoice $invoice): int => $invoice->payments->sum(fn (VendorInvoicePayment $payment): int => $this->toCents($payment->amount)));
        $expensesCents = $expenses->sum(fn (StoreExpense $expense): int => $this->toCents($expense->amount));

        return [
            'stores' => [ApiPresenter::storeRef($store)],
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
        $stores = Store::query()->orderBy('name')->get(['id', 'name', 'kind']);
        $invoices = VendorInvoice::query()
            ->when($storeId, fn ($query) => $query->where('store_id', $storeId))
            ->with($this->invoiceRelations())
            ->orderByDesc('received_at')
            ->orderByDesc('id')
            ->get();
        $expenses = StoreExpense::active()
            ->when($storeId, fn ($query) => $query->where('store_id', $storeId))
            ->with($this->expenseRelations())
            ->orderByDesc('paid_at')
            ->orderByDesc('id')
            ->get();
        $movements = $this->ledgerMovements($expenses, $storeId);
        $outstandingCents = $invoices->sum(fn (VendorInvoice $invoice): int => $this->remainingCents($invoice));
        $paidCents = $invoices->sum(fn (VendorInvoice $invoice): int => $invoice->payments->sum(fn (VendorInvoicePayment $payment): int => $this->toCents($payment->amount)));
        $expensesCents = $expenses->sum(fn (StoreExpense $expense): int => $this->toCents($expense->amount));

        return [
            'stores' => $stores->map(fn (Store $store): array => ApiPresenter::storeRef($store))->all(),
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
     * @param  array{request_key: string, description: string, category: string, amount: int|float|string}  $data
     * @return array{expense: array<string, mixed>, created: bool}
     */
    public function createExpense(Store $store, User $actor, array $data): array
    {
        $fingerprint = $this->expenseFingerprint($data);
        $existing = StoreExpense::query()
            ->where('store_id', $store->id)
            ->where('request_key', $data['request_key'])
            ->first();

        if ($existing) {
            $this->assertSameRequest($existing->request_fingerprint, $fingerprint);

            return ['expense' => $this->mapExpense($this->loadExpense($store, $existing->id)), 'created' => false];
        }

        try {
            $expenseId = DB::transaction(function () use ($store, $actor, $data): int {
                $this->lockStoreForTreasury($store->id);

                return $this->postExpense($store, $actor, $data, now())->id;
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
     * @param  string  $language  of the sentence that asks for the reason of a payment above the amount due
     * @return array{payment: array<string, mixed>, created: bool}
     */
    public function createVendorPayment(Store $store, int $invoiceId, User $actor, array $data, string $language = 'ar'): array
    {
        $note = trim($data['note'] ?? '');
        $requestFingerprint = $this->fingerprint([
            'amount' => $this->money($data['amount']),
            'note' => $note,
        ]);

        try {
            $result = DB::transaction(function () use ($store, $invoiceId, $actor, $data, $note, $requestFingerprint, $language): array {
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

                $dueCents = $this->remainingCents($invoice);
                if ($note === '' && $this->toCents($data['amount']) > $dueCents) {
                    $due = StaffText::money($this->fromCents($dueCents));
                    $this->refuseAboveDue('note', $dueCents, match (true) {
                        $dueCents === 0 => $language === 'en'
                            ? 'Nothing is still due on this invoice. Write the reason for the payment.'
                            : 'لم يبقَ للتاجر مبلغ مستحق على الفاتورة. اكتب سبب الدفعة.',
                        default => $language === 'en'
                            ? "The amount is above the {$due} still due. Write the reason for the extra."
                            : "المبلغ أكبر من المتبقي للتاجر ({$due}). اكتب سبب الزيادة.",
                    });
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
     * @param  string  $language  of the sentence that refuses a discount above the amount due
     * @return array{discount: array<string, mixed>, created: bool}
     */
    public function createVendorDiscount(Store $store, int $invoiceId, User $actor, array $data, string $language = 'ar'): array
    {
        $reason = trim($data['reason']);
        $fingerprint = $this->fingerprint([
            'amount' => $this->money($data['amount']),
            'reason' => $reason,
        ]);

        try {
            $result = DB::transaction(function () use ($store, $invoiceId, $actor, $data, $reason, $fingerprint, $language): array {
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

                $dueCents = $this->remainingCents($invoice);
                if ($this->toCents($data['amount']) > $dueCents) {
                    $due = StaffText::money($this->fromCents($dueCents));
                    $this->refuseAboveDue('amount', $dueCents, match (true) {
                        $dueCents === 0 => $language === 'en'
                            ? 'Nothing is left to discount on this invoice. You can record the reason in a note.'
                            : 'لم يبقَ على الفاتورة مبلغ لحسمه. يمكنك تسجيل السبب في ملاحظة.',
                        default => $language === 'en'
                            ? "Only {$due} is still due. Enter a discount up to that amount."
                            : "المتبقي للتاجر {$due} فقط. أدخل حسماً لا يتجاوزه.",
                    });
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
    public function correctExpense(StoreExpense $record, User $actor, array $data): array
    {
        if ($record->cart_id !== null) {
            $refusal = OrderRefusal::where('cart_id', $record->cart_id)->firstOrFail();

            return $this->correctCourierPayment($refusal, $actor, $data, $record->id);
        }

        return DB::transaction(function () use ($record, $actor, $data): array {
            $this->lockStoreForTreasury($record->store_id);
            $expense = StoreExpense::active()->lockForUpdate()->findOrFail($record->id);

            return $this->applyExpenseCorrection($expense, $actor, $data);
        }, attempts: 3);
    }

    public function recordCourierExpense(Store $store, Cart $order, User $actor, string $amount, DateTimeInterface $paidAt): StoreExpense
    {
        return $this->postExpense($store, $actor, [
            'request_key' => (string) Str::uuid(),
            'description' => ApiPresenter::orderNumber($order),
            'category' => 'transport',
            'amount' => $amount,
        ], $paidAt, $order->id);
    }

    /** Caller holds the store lock inside the receipt, correction or manual expense transaction. */
    private function postExpense(Store $store, User $actor, array $data, DateTimeInterface $paidAt, ?int $cartId = null): StoreExpense
    {
        $expense = StoreExpense::query()->create([
            'store_id' => $store->id,
            'cart_id' => $cartId,
            'recorded_by_user_id' => $actor->id,
            'request_key' => $data['request_key'],
            'request_fingerprint' => $this->expenseFingerprint($data),
            'description' => trim($data['description']),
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

        return $expense;
    }

    private function expenseFingerprint(array $data): string
    {
        return $this->fingerprint([
            'description' => trim($data['description']),
            'category' => $data['category'],
            'amount' => $this->money($data['amount']),
        ]);
    }

    /** These ledgers show current cash outflows. The full treasury retains voids and their reversals. */
    private function ledgerMovements(Collection $expenses, ?int $storeId): Collection
    {
        return TreasuryMovement::query()
            ->where(function ($query) use ($expenses): void {
                $query->where('movement_type', 'vendor_invoice_payment')
                    ->orWhere(fn ($query) => $query->where('movement_type', 'store_expense')->whereIntegerInRaw('source_id', $expenses->modelKeys()));
            })
            ->when($storeId, fn ($query) => $query->where('store_id', $storeId))
            ->orderByDesc('posted_at')
            ->orderByDesc('id')
            ->get();
    }

    public function correctCourierPayment(OrderRefusal $parcel, User $actor, array $data, ?int $expenseId = null): ?array
    {
        return DB::transaction(function () use ($parcel, $actor, $data, $expenseId): ?array {
            // Same lock order as receipt. A stale expense URL must never change its replacement.
            $store = $this->lockStoreForTreasury($parcel->destination_store_id);
            $order = Cart::query()->lockForUpdate()->findOrFail($parcel->cart_id);
            $refusal = OrderRefusal::where('destination_store_id', $parcel->destination_store_id)
                ->whereNotNull('received_at')->where('courier_payment_recorded', true)
                ->lockForUpdate()->findOrFail($parcel->id);
            $expense = $refusal->courierExpense()->where('store_id', $refusal->destination_store_id)
                ->lockForUpdate()->first();
            abort_if($expenseId !== null && $expenseId !== $expense?->id, 404);
            if (! $expense) {
                if ($this->money($data['amount']) === '0.00') {
                    return null;
                }
                $now = now();
                $expense = $this->recordCourierExpense($store, $order, $actor, (string) $data['amount'], $now);
                $this->auditExpenseCorrection($expense, $actor, $data, '0.00', $now);

                return $this->mapExpense($expense->load($this->expenseRelations()));
            }
            $data += ['description' => $expense->description, 'category' => 'transport'];
            if ($data['category'] !== 'transport') {
                throw ValidationException::withMessages([
                    'category' => 'A courier fee linked to a refused order must stay in Transport.',
                ]);
            }

            if ($expense->amount === $this->money($data['amount']) && $expense->description === trim($data['description'])) {
                return $this->mapExpense($expense->load($this->expenseRelations()));
            }

            return $this->applyExpenseCorrection($expense, $actor, $data);
        }, attempts: 3);
    }

    private function auditExpenseCorrection(StoreExpense $expense, User $actor, array $data, string $beforeAmount, DateTimeInterface $correctedAt): void
    {
        $expense->corrections()->create([
            'corrected_by_user_id' => $actor->id,
            'reason' => trim($data['reason']),
            'description_before' => $expense->description,
            'description_after' => trim($data['description'] ?? $expense->description),
            'category_before' => $expense->category,
            'category_after' => $data['category'] ?? $expense->category,
            'amount_before' => $beforeAmount,
            'amount_after' => $this->money($data['amount']),
            'corrected_at' => $correctedAt,
            'created_at' => $correctedAt,
        ]);
    }

    private function applyExpenseCorrection(StoreExpense $expense, User $actor, array $data): array
    {
        $afterAmount = $this->money($data['amount']);
        $correctedAt = now();
        $this->auditExpenseCorrection($expense, $actor, $data, $expense->amount, $correctedAt);

        $movement = TreasuryMovement::query()
            ->where('store_id', $expense->store_id)
            ->where('source_type', 'store_expense')
            ->where('movement_type', 'store_expense')
            ->where('source_id', $expense->id)
            ->lockForUpdate()->firstOrFail();
        if ($afterAmount === '0.00') {
            $expense->voided_at = $correctedAt;
            TreasuryMovement::query()->create([
                'store_id' => $expense->store_id,
                'movement_type' => 'store_expense_reversal',
                'source_type' => 'store_expense',
                'source_id' => $expense->id,
                'signed_amount' => $this->fromCents(-$this->toCents($movement->signed_amount)),
                'recorded_by_user_id' => $actor->id,
                'posted_at' => $correctedAt,
            ]);
        } else {
            $movement->update(['signed_amount' => '-'.$afterAmount]);
        }
        $expense->update([
            'description' => trim($data['description']),
            'category' => $data['category'],
            'amount' => $afterAmount,
        ]);

        return $this->mapExpense($expense->load($this->expenseRelations()));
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
     * Up to what the invoice owes without this discount. A tip recorded since may put that below the
     * discount itself, so the present amount is allowed too: it may always go down (ADR 0058).
     *
     * @param  array{amount: int|float|string, discount_reason: string, reason: string}  $data
     * @param  string  $language  of the sentence that refuses an amount above that
     * @return array<string, mixed>
     */
    public function correctVendorDiscount(int $discountId, User $actor, array $data, string $language = 'ar'): array
    {
        $invoiceId = VendorInvoiceDiscount::query()->findOrFail($discountId)->vendor_invoice_id;

        $discount = DB::transaction(function () use ($invoiceId, $discountId, $actor, $data, $language): VendorInvoiceDiscount {
            $invoice = VendorInvoice::query()->lockForUpdate()->findOrFail($invoiceId);
            $discount = $invoice->discounts->findOrFail($discountId);
            $dueCents = $this->remainingCents($invoice, except: $discount);
            $presentCents = $this->toCents($discount->amount);
            $maxCents = max($dueCents, $presentCents);
            if ($this->toCents($data['amount']) > $maxCents) {
                $max = StaffText::money($this->fromCents($maxCents));
                $this->refuseAboveDue('amount', $dueCents, match (true) {
                    $maxCents > $dueCents => $language === 'en'
                        ? "This discount cannot go above its present {$max}."
                        : "لا يمكن رفع هذا الحسم فوق قيمته الحالية ({$max}).",
                    default => $language === 'en'
                        ? "Only {$max} is due without this discount. Enter a discount up to that amount."
                        : "المتبقي للتاجر من دون هذا الحسم {$max} فقط. أدخل حسماً لا يتجاوزه.",
                }, $maxCents);
            }

            $before = ['amount_before' => $this->money($discount->amount), 'discount_reason_before' => $discount->reason];
            $discount->update(['amount' => $this->money($data['amount']), 'reason' => trim($data['discount_reason'])]);
            $correctedAt = now();
            $discount->corrections()->create([
                ...$before,
                'corrected_by_user_id' => $actor->id,
                'reason' => trim($data['reason']),
                'amount_after' => $this->money($discount->amount),
                'discount_reason_after' => $discount->reason,
                'corrected_at' => $correctedAt,
                'created_at' => $correctedAt,
            ]);

            return $discount;
        }, attempts: 3);

        return $this->mapDiscount($discount->load(['corrections' => fn ($query) => $query->with('correctedBy:id,first_name,last_name,email')->orderBy('id')]));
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
            'store:id,name,kind',
            'vendor:id,name',
            'payments' => fn ($query) => $query->with(['corrections' => fn ($corrections) => $corrections->with('correctedBy:id,first_name,last_name,email')->orderBy('id')])->orderByDesc('paid_at')->orderByDesc('id'),
            'notes' => fn ($query) => $query->with(['corrections' => fn ($corrections) => $corrections->with('correctedBy:id,first_name,last_name,email')->orderBy('id')])->orderBy('id'),
            'discounts' => fn ($query) => $query->with(['corrections' => fn ($corrections) => $corrections->with('correctedBy:id,first_name,last_name,email')->orderBy('id')])->orderBy('id'),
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
            'store:id,name,kind', 'order:id,order_number,placed_at,created_at',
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
            'store' => ApiPresenter::storeRef($invoice->store),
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
            'discounts' => $invoice->discounts->map(fn (VendorInvoiceDiscount $discount): array => $this->mapDiscount($discount))->all(),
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
            'courier_paid_max' => $expense->cart_id === null ? null : OrderRefusal::COURIER_PAID_MAX,
            'store' => ApiPresenter::storeRef($expense->store),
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
            'corrections' => $discount->corrections->map(fn ($correction): array => [
                'id' => $correction->id,
                'corrected_by_user_id' => $correction->corrected_by_user_id,
                'corrected_by_name' => $this->correctedByName($correction->correctedBy),
                'reason' => $correction->reason,
                'amount_before' => (float) $correction->amount_before,
                'amount_after' => (float) $correction->amount_after,
                'discount_reason_before' => $correction->discount_reason_before,
                'discount_reason_after' => $correction->discount_reason_after,
                'corrected_at' => $correction->corrected_at?->toIso8601String(),
            ])->all(),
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

    /**
     * What the store still owes on the invoice, never below zero. To check a new entry against it, read
     * the invoice under its lock first, in the transaction that saves the entry (ADR 0058).
     *
     * @param  ?VendorInvoiceDiscount  $except  a discount to leave out, because it is being corrected
     */
    private function remainingCents(VendorInvoice $invoice, ?VendorInvoiceDiscount $except = null): int
    {
        $paidCents = $invoice->payments->sum(fn (VendorInvoicePayment $payment): int => $this->toCents($payment->amount));
        $discountCents = $invoice->discounts->except($except?->id)->sum(fn ($discount): int => $this->toCents($discount->amount));

        return max(0, $this->toCents($invoice->total_amount) - $paidCents - $discountCents);
    }

    /** The forms write these sentences themselves (vendorInvoiceDue.mjs), from the `amount_due` sent beside them. */
    private function refuseAboveDue(string $field, int $dueCents, string $message, ?int $maxCents = null): never
    {
        throw new HttpResponseException(response()->json([
            'message' => 'Validation failed.',
            'errors' => [$field => [$message]],
            'amount_due' => $this->fromCents($dueCents),
            ...($maxCents === null ? [] : ['amount_max' => $this->fromCents($maxCents)]),
        ], 422));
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
