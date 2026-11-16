<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VendorInvoiceNoteCorrection extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'vendor_invoice_note_id',
        'corrected_by_user_id',
        'reason',
        'body_before',
        'body_after',
        'corrected_at',
        'created_at',
    ];

    protected function casts(): array
    {
        return [
            'corrected_at' => 'datetime',
            'created_at' => 'datetime',
        ];
    }

    public function note(): BelongsTo
    {
        return $this->belongsTo(VendorInvoiceNote::class, 'vendor_invoice_note_id');
    }

    public function correctedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'corrected_by_user_id');
    }
}
