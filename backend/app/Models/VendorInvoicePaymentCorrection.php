<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VendorInvoicePaymentCorrection extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'vendor_invoice_payment_id',
        'corrected_by_user_id',
        'reason',
        'amount_before',
        'amount_after',
        'note_before',
        'note_after',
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

    public function payment(): BelongsTo
    {
        return $this->belongsTo(VendorInvoicePayment::class, 'vendor_invoice_payment_id');
    }

    public function correctedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'corrected_by_user_id');
    }
}
