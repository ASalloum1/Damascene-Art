<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VendorInvoiceDiscountCorrection extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'vendor_invoice_discount_id',
        'corrected_by_user_id',
        'reason',
        'amount_before',
        'amount_after',
        'discount_reason_before',
        'discount_reason_after',
        'corrected_at',
        'created_at',
    ];

    protected function casts(): array
    {
        return [
            'amount_before' => 'decimal:2',
            'amount_after' => 'decimal:2',
            'corrected_at' => 'datetime',
            'created_at' => 'datetime',
        ];
    }

    public function discount(): BelongsTo
    {
        return $this->belongsTo(VendorInvoiceDiscount::class, 'vendor_invoice_discount_id');
    }

    public function correctedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'corrected_by_user_id');
    }
}
