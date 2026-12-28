<?php

namespace App\Models;

use App\Support\ApiPresenter;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class StoreExpense extends Model
{
    protected $fillable = [
        'store_id',
        'cart_id',
        'recorded_by_user_id',
        'request_key',
        'request_fingerprint',
        'description',
        'category',
        'amount',
        'paid_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'paid_at' => 'datetime',
        ];
    }

    /** The one number of an expense, for a record that holds only its id. */
    public static function numberOf(int $id): string
    {
        return 'M-'.str_pad((string) $id, 6, '0', STR_PAD_LEFT);
    }

    public function scopeActive(Builder $query): Builder
    {
        return $query->whereNull('voided_at');
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Cart::class, 'cart_id');
    }

    public function orderNumber(): ?string
    {
        return $this->order ? ApiPresenter::orderNumber($this->order) : null;
    }

    public function recordedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by_user_id');
    }

    public function corrections(): HasMany
    {
        return $this->hasMany(StoreExpenseCorrection::class);
    }
}
