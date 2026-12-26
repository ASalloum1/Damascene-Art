<?php

namespace App\Models;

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
}
