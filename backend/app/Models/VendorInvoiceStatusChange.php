<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VendorInvoiceStatusChange extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'vendor_invoice_id',
        'changed_by_user_id',
        'status_before',
        'status_after',
        'hold_reason_before',
        'hold_reason_after',
        'changed_at',
        'created_at',
    ];

    protected function casts(): array
    {
        return [
            'changed_at' => 'datetime',
            'created_at' => 'datetime',
        ];
    }

    public function invoice(): BelongsTo
    {
        return $this->belongsTo(VendorInvoice::class, 'vendor_invoice_id');
    }

    public function changedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'changed_by_user_id');
    }
}
