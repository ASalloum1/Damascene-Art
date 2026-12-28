<?php

namespace App\Models;

use App\Support\Money;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class VendorInvoice extends Model
{
    protected $fillable = [
        'store_id',
        'vendor_id',
        'recorded_by_user_id',
        'request_key',
        'request_fingerprint',
        'total_amount',
        'status',
        'hold_reason',
        'received_at',
    ];

    protected function casts(): array
    {
        return [
            'total_amount' => 'decimal:2',
            'received_at' => 'datetime',
        ];
    }

    /** The one number of an invoice, for a record that holds only its id. */
    public static function numberOf(int $id): string
    {
        return 'F-'.str_pad((string) $id, 6, '0', STR_PAD_LEFT);
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }

    public function recordedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by_user_id');
    }

    public function payments(): HasMany
    {
        return $this->hasMany(VendorInvoicePayment::class);
    }

    public function notes(): HasMany
    {
        return $this->hasMany(VendorInvoiceNote::class);
    }

    public function discounts(): HasMany
    {
        return $this->hasMany(VendorInvoiceDiscount::class);
    }

    public function statusChanges(): HasMany
    {
        return $this->hasMany(VendorInvoiceStatusChange::class);
    }

    public function paidCents(): int
    {
        return $this->payments->sum(fn (VendorInvoicePayment $payment): int => Money::nearestCents($payment->amount));
    }

    /**
     * What the store still owes on the invoice, never below zero. To check a new entry against it, read
     * the invoice under its lock first, in the transaction that saves the entry (ADR 0058).
     *
     * @param  ?VendorInvoiceDiscount  $except  a discount to leave out, because it is being corrected
     */
    public function remainingCents(?VendorInvoiceDiscount $except = null): int
    {
        $paidCents = $this->paidCents();
        $discountCents = $this->discounts->except($except?->id)->sum(fn ($discount): int => Money::nearestCents($discount->amount));

        return max(0, Money::nearestCents($this->total_amount) - $paidCents - $discountCents);
    }
}
