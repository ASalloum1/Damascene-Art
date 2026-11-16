<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StoreExpenseCorrection extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'store_expense_id',
        'corrected_by_user_id',
        'reason',
        'description_before',
        'description_after',
        'category_before',
        'category_after',
        'amount_before',
        'amount_after',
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

    public function expense(): BelongsTo
    {
        return $this->belongsTo(StoreExpense::class, 'store_expense_id');
    }

    public function correctedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'corrected_by_user_id');
    }
}
