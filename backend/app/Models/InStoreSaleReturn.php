<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class InStoreSaleReturn extends Model
{
    protected $fillable = ['in_store_sale_id', 'store_id', 'created_by_user_id', 'revision', 'status', 'confirmed_by_user_id', 'confirmed_at', 'actual_paid'];

    protected function casts(): array
    {
        return ['revision' => 'integer', 'confirmed_at' => 'datetime', 'actual_paid' => 'decimal:2'];
    }

    public function sale(): BelongsTo
    {
        return $this->belongsTo(InStoreSale::class, 'in_store_sale_id');
    }

    public function items(): HasMany
    {
        return $this->hasMany(InStoreSaleReturnItem::class);
    }
}
