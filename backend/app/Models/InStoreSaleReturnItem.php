<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class InStoreSaleReturnItem extends Model
{
    protected $fillable = ['sale_item_id', 'unit_ordinal', 'outcome', 'rejected_condition', 'share', 'amount'];

    protected function casts(): array
    {
        return ['unit_ordinal' => 'integer', 'share' => 'decimal:2', 'amount' => 'decimal:2'];
    }

    public function saleItem(): BelongsTo
    {
        return $this->belongsTo(InStoreSaleItem::class, 'sale_item_id');
    }
}
