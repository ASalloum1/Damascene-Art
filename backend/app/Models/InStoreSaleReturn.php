<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Collection;

class InStoreSaleReturn extends Model
{
    protected $fillable = ['in_store_sale_id', 'store_id', 'created_by_user_id', 'revision', 'status', 'confirmed_by_user_id', 'confirmed_at', 'actual_paid'];

    protected function casts(): array
    {
        return ['revision' => 'integer', 'confirmed_at' => 'datetime', 'actual_paid' => 'decimal:2'];
    }

    /** @return Collection<int, string|null> Invoice numbers keyed by treasury movement ID. */
    public static function invoicesForRefunds(Collection $movements): Collection
    {
        $refunds = $movements->where('movement_type', 'pos_return_refund')->where('source_type', 'in_store_sale_return');
        $sources = self::with('sale:id,store_id')->where('status', 'confirmed')
            ->whereIn('id', $refunds->pluck('source_id'))->get()->keyBy('id');

        return $refunds->mapWithKeys(function (TreasuryMovement $movement) use ($sources) {
            $source = $sources->get($movement->source_id);
            $invoice = $source && $source->store_id === $movement->store_id && $source->sale->store_id === $movement->store_id
                ? $source->sale->invoiceNumber() : null;

            return [$movement->id => $invoice];
        });
    }

    public function sale(): BelongsTo
    {
        return $this->belongsTo(InStoreSale::class, 'in_store_sale_id');
    }

    public function confirmedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'confirmed_by_user_id');
    }

    public function items(): HasMany
    {
        return $this->hasMany(InStoreSaleReturnItem::class);
    }
}
